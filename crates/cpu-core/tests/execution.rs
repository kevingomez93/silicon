use cpu_core::{
    Cpu, assemble,
    isa::{Op, decode},
};
const MVP: &str = include_str!("../../../examples/addition.s");
fn run(s: &str) -> Cpu {
    let mut c = Cpu::new(s, 4096).unwrap();
    for _ in 0..1000 {
        let event = c.preview().unwrap();
        assert_eq!(event, c.step().unwrap());
        if c.halted() {
            return c;
        }
    }
    panic!("did not halt")
}
#[test]
fn acceptance() {
    let c = run(MVP);
    assert_eq!(
        c.program().iter().map(|i| i.word).collect::<Vec<_>>(),
        [
            0x00a00093, 0x01400113, 0x002081b3, 0x00302023, 0x00002203, 0x00100073
        ]
    );
    assert_eq!(&c.regs()[..5], &[0, 10, 20, 30, 30]);
    assert_eq!(c.cycle(), 6);
    assert_eq!(&c.memory()[..4], &[30, 0, 0, 0]);
    assert_eq!(c.pc(), 20)
}
#[test]
fn other_programs() {
    for (s, r, v) in [
        (include_str!("../../../examples/call.s"), 10, 42),
        (include_str!("../../../examples/multiply.s"), 3, 24),
        (include_str!("../../../examples/fibonacci.s"), 10, 55),
    ] {
        assert_eq!(run(s).regs()[r], v)
    }
}
#[test]
fn wrap_sign_shift_zero() {
    let c = run(
        "li zero,1\nli x1,-1\naddi x2,x1,1\nslt x3,x1,x0\nsltu x4,x1,x0\nsrai x5,x1,31\nsrli x6,x1,31\nsll x7,x6,x1\nsub x8,x7,x6\nebreak",
    );
    assert_eq!(
        &c.regs()[..9],
        &[0, u32::MAX, 0, 1, 0, u32::MAX, 1, 1 << 31, i32::MAX as u32]
    )
}
#[test]
fn memory_widths() {
    let c = run(
        "li x1,-128\nsh x1,2(x0)\nlbu x2,2(zero)\nlb x3,2(zero)\nlhu x4,2(zero)\nlh x5,2(zero)\nsb x1,0(zero)\necall",
    );
    assert_eq!(&c.memory()[..4], &[128, 0, 128, 255]);
    assert_eq!(&c.regs()[2..6], &[128, 0xffffff80, 65408, 0xffffff80])
}
#[test]
fn faults_are_atomic() {
    for s in [
        "lw x0,2(x0)",
        "sh x2,1(x0)",
        "sw x1,4(x0)",
        "lh x0,-2(x0)",
        "jal x1,2",
    ] {
        let mut c = Cpu::new(s, 4).unwrap();
        assert!(c.step().is_err());
        assert_eq!(c.cycle(), 0);
        assert_eq!(c.pc(), 0);
        assert_eq!(c.regs(), &[0; 32]);
        assert_eq!(c.memory(), &[0; 4])
    }
}
#[test]
fn labels_and_source() {
    let p = assemble("# comment\nstart: li ra,0b10 ; a\naddi ra,ra,-0x1\nbnez ra,start").unwrap();
    assert_eq!(p[0].line, 2);
    assert_eq!(p[2].word, 0xfe009ce3);
    for s in [
        "addi x32,x0,1",
        "nop 1",
        "add x1 x2",
        "li x1,0x100000000",
        "j missing",
        "slli a0,a1,32",
        "a: nop\na: ret",
    ] {
        assert!(assemble(s).is_err(), "{s}")
    }
}
#[test]
fn decode_binary() {
    assert!(decode(0xffffffff).is_err());
    assert!(decode(0x02001013).is_err());
    let d = decode(0xffdff0ef).unwrap();
    assert_eq!(d.op, Op::Jal);
    assert_eq!(d.imm, Some(-4));
    assert_eq!(d.rd, Some(1));
    let c = run("lui x1,0x12345\nauipc x2,1\njal x3,8\nli x1,0\nfence\nebreak");
    assert_eq!(&c.regs()[1..4], &[0x12345000, 4100, 12])
}
#[test]
fn deterministic_replay() {
    let mut a = Cpu::new(MVP, 16).unwrap();
    let mut b = Cpu::new(MVP, 16).unwrap();
    while !a.halted() {
        assert_eq!(a.step().unwrap(), b.step().unwrap())
    }
    assert!(a.step().is_err());
    assert_eq!(a.memory(), b.memory())
}

#[test]
fn logical_and_comparison_families() {
    let c = run(
        "li x1,-16\nli x2,7\nand x3,x1,x2\nor x4,x1,x2\nxor x5,x1,x2\nandi x6,x1,255\nori x7,x2,8\nxori x8,x2,-1\nslti x9,x1,0\nsltiu x10,x1,1\nslli x11,x2,2\nsrl x12,x1,x2\nsra x13,x1,x2\nneg x14,x2\nebreak",
    );
    assert_eq!(
        &c.regs()[3..15],
        &[
            0, 0xfffffff7, 0xfffffff7, 240, 15, 0xfffffff8, 1, 0, 28, 0x1ffffff, 0xffffffff,
            0xfffffff9
        ]
    );
}
#[test]
fn branch_conditions_and_jalr_target() {
    for (op, taken) in [
        ("beq", false),
        ("bne", true),
        ("blt", true),
        ("bge", false),
        ("bltu", false),
        ("bgeu", true),
    ] {
        let c = run(&format!(
            "li t0,-1\n{op} t0,zero,skip\nli t1,1\nskip: ebreak"
        ));
        assert_eq!(c.regs()[6], (!taken) as u32, "{op}");
    }
    let c = run("li x1,13\njalr x1,0(x1)\nli x1,0\nebreak");
    assert_eq!(c.regs()[1], 8)
}
