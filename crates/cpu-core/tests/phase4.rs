use cpu_core::{
    Cpu, assemble,
    isa::{Op, decode},
};
use std::{fs, path::Path};

#[test]
fn catalog_results_and_reachable_breakpoints() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../examples");
    let lessons: Vec<serde_json::Value> =
        serde_json::from_str(include_str!("../../../examples/catalog.json")).unwrap();
    assert_eq!(lessons.len(), 18);
    for lesson in lessons {
        let name = lesson["file"].as_str().unwrap();
        let src = fs::read_to_string(root.join(format!("{name}.s"))).unwrap();
        let mut cpu = Cpu::new(&src, 1024).unwrap();
        let mut hit = false;
        while !cpu.halted() {
            assert!(cpu.cycle() < 500, "{name} failed to halt");
            let row = &cpu.program()[cpu.pc() as usize / 4];
            hit |= row.line as u64 == lesson["line"].as_u64().unwrap();
            let expected = row.decoded;
            assert_eq!(cpu.step().unwrap().decoded, expected);
            assert_eq!(cpu.regs()[0], 0, "{name}");
        }
        assert!(hit, "{name} never reached its suggested breakpoint");
        for (r, v) in lesson["registers"].as_object().unwrap() {
            assert_eq!(
                cpu.regs()[r.parse::<usize>().unwrap()] as i32,
                v.as_i64().unwrap() as i32,
                "{name}: x{r}"
            );
        }
        for (i, v) in lesson["words"].as_array().unwrap().iter().enumerate() {
            assert_eq!(
                &cpu.memory()[4 * i..4 * i + 4],
                &(v.as_i64().unwrap() as i32).to_le_bytes(),
                "{name}"
            );
        }
    }
}
#[test]
fn wide_constants_round_and_keep_source_map() {
    for value in [
        i32::MIN as i64,
        -2049,
        -2048,
        -1,
        0,
        2047,
        2048,
        0x7fff_ffff,
        0x8000_0800,
        0xffff_f7ff,
        0xffff_f800,
        0xffff_ffff,
    ] {
        let mut cpu = Cpu::new(
            &format!("j start\nli a1,0x12345678\nstart: li a0,{value}\nebreak"),
            16,
        )
        .unwrap();
        assert_eq!(cpu.step().unwrap().next, 12);
        assert_eq!(cpu.regs()[0], 0);
        while !cpu.halted() {
            let e = cpu.step().unwrap();
            assert_eq!(
                cpu.program()[e.pc as usize / 4].line,
                if e.halt { 4 } else { 3 }
            );
        }
        assert_eq!(cpu.regs()[10], value as u32);
        assert_eq!(cpu.regs()[11], 0);
    }
}
#[test]
fn return_and_jump_never_write_zero() {
    let mut c = Cpu::new(
        "call double\nj end\ndouble: li a0,21\nadd a0,a0,a0\nret\nend: ebreak",
        4,
    )
    .unwrap();
    for expected in [8, 12, 16, 4, 20, 20] {
        let e = c.step().unwrap();
        assert_eq!(e.next, expected);
        if e.decoded.rd == Some(0) {
            assert_eq!(e.result, None)
        }
        assert_eq!(c.regs()[0], 0)
    }
    assert_eq!(c.regs()[10], 42);
}
#[test]
fn data_image_and_symbol_resolution() {
    let src = r#".section .rodata
msg: .asciz "a,//:#;\n\x21"
.align 2
ptr: .word payload, done
.byte '#', 255
.half -1
.zero 2024
payload: .word 0x89abcdef
.text
.globl start
start: la t0, payload
lw a0, 0(t0)
lw a1, ptr(zero)
done: ebreak"#;
    let mut c = Cpu::new(src, 4096).unwrap();
    assert_eq!(&c.memory()[..10], b"a,//:#;\n!\0");
    assert_eq!(
        &c.memory()[12..24],
        &[0, 8, 0, 0, 16, 0, 0, 0, 35, 255, 255, 255]
    );
    while !c.halted() {
        c.step().unwrap();
    }
    assert_eq!(&c.regs()[10..12], &[0x89abcdef, 2048]);
}
#[test]
fn masks_hints_and_environment() {
    let mut c = Cpu::new("fence\nfence rw,w\nfence 0,iorw\necall", 4).unwrap();
    for word in [0x0ff0000f, 0x0310000f, 0x00f0000f] {
        let e = c.step().unwrap();
        assert_eq!(e.word, word);
        assert_eq!(e.decoded.op, Op::Fence);
        assert_eq!(e.result, None);
        assert_eq!(e.next, e.pc + 4);
    }
    let end = c.step().unwrap();
    assert!(end.halt);
    assert_eq!(end.pc, end.next);
    assert_eq!(c.cycle(), 4);
    for word in [0x8330000f, 0x0100000f, 0xffff8f8f] {
        assert_eq!(decode(word).unwrap().op, Op::Fence)
    }
    for word in [0x100f, 0x02000033, 0x30200073, 0x00101073] {
        assert!(decode(word).is_err())
    }
}
#[test]
fn diagnostics_pinpoint_bad_operands_and_sections() {
    for (line, src) in [
        (2, ".data\n.byte 256\n.text\nnop"),
        (2, ".data\n.word absent\n.text\nnop"),
        (2, ".data\n.asciz \"open"),
        (2, ".data\n.align 32"),
        (2, ".data\n.space -1"),
        (2, ".data\nnop"),
        (4, ".data\nd: .word 0\n.text\nj d"),
        (1, "addi x1,,0"),
        (1, "li x1,-2147483649"),
        (1, "add x+1,x2,x3"),
        (1, "fence rw,xyz"),
        (1, "slli a0,a0,-1"),
        (1, "beq t0,t1,4096"),
        (1, "jal ra,-1048578"),
        (1, "lw t0,4"),
        (1, ".word 1"),
        (1, "mul a0,a1,a2"),
    ] {
        let issue = assemble(src).unwrap_err();
        assert!(issue.starts_with(&format!("Line {line}:")), "{issue}");
    }
    assert!(
        Cpu::new(".data\n.space 4\n.byte 1\n.text\nnop", 4)
            .err()
            .unwrap()
            .contains("Line 3")
    );
}
#[test]
fn branch_alignment_checked_only_for_taken_targets() {
    let mut cpu = Cpu::new("bne zero,zero,2\nbeq zero,zero,2", 4).unwrap();
    assert_eq!(cpu.step().unwrap().next, 4);
    assert!(cpu.step().is_err());
    assert_eq!(cpu.cycle(), 1);
    assert_eq!(cpu.pc(), 4);
}
