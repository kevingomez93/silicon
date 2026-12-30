use cpu_core::{
    Cpu,
    pipeline::{Bypass, Config, Frame, Pipeline},
};
use std::{fs, path::Path};

fn pipe(source: &str, config: Config) -> Pipeline {
    Pipeline::new(Cpu::new(source, 4096).unwrap(), config)
}
fn run(p: &mut Pipeline) -> Vec<Frame> {
    let mut frames = vec![];
    while !p.cpu().halted() {
        assert!(frames.len() < 3000);
        let f = p.tick().unwrap();
        assert_eq!(f.fault, None);
        frames.push(f);
    }
    frames
}

#[test]
fn catalog_retirement_equivalence() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../examples");
    let lessons: Vec<serde_json::Value> =
        serde_json::from_str(include_str!("../../../examples/catalog.json")).unwrap();
    for lesson in lessons {
        let name = lesson["file"].as_str().unwrap();
        let source = fs::read_to_string(root.join(format!("{name}.s"))).unwrap();
        for forwarding in [true, false] {
            for prediction in [true, false] {
                let config = Config {
                    forwarding,
                    prediction,
                    detection: true,
                };
                let mut reference = Cpu::new(&source, 4096).unwrap();
                let mut p = pipe(&source, config);
                while !p.cpu().halted() {
                    assert!(p.cpu().cycle() < 1000, "{name} {config:?}");
                    let frame = p.tick().unwrap();
                    assert_eq!(frame.fault, None, "{name} {config:?}");
                    if let Some(wb) = frame.wb {
                        let mut event = reference.step().unwrap();
                        event.cycle = frame.cycle;
                        assert_eq!(event, wb, "{name} {config:?}");
                        assert_eq!(reference.regs(), p.cpu().regs());
                        assert_eq!(reference.pc(), p.cpu().pc());
                    }
                }
                assert!(reference.halted());
                assert_eq!(reference.memory(), p.cpu().memory(), "{name} {config:?}");
                assert_eq!(reference.cycle(), p.stats().retired);
                assert_eq!(
                    p.cpu().cycle(),
                    p.stats().retired + 4 + p.stats().stalls + 2 * p.stats().flushes
                );
            }
        }
    }
}

#[test]
fn exact_fill_forward_priority_and_drain() {
    let mut p = pipe(
        "li x1,1\naddi x1,x1,1\nadd x2,x1,x1\nsw x2,0(zero)\nebreak",
        Config::default(),
    );
    let frames = run(&mut p);
    assert_eq!(frames.len(), 9);
    assert_eq!(frames[4].slots.map(|s| s.unwrap().pc), [16, 12, 8, 4, 0]);
    assert_eq!(frames[4].forwarded, [Some(Bypass::ExMem); 2]);
    assert_eq!(frames[4].ex.unwrap().result, Some(4));
    assert_eq!(frames[6].mem.unwrap().memory.unwrap().value, 4);
    assert_eq!(p.stats().forwards, 4);
    assert_eq!(p.stats().stalls, 0);
    assert_eq!(p.cpu().memory()[0], 4);
}
#[test]
fn load_use_freezes_fetch_and_inserts_one_bubble() {
    let s = ".data\n.byte -7\n.text\nlb a0,0(zero)\nadd a1,a0,a0\nebreak";
    let mut p = pipe(s, Config::default());
    let f = run(&mut p);
    assert_eq!(f.len(), 8);
    assert!(f[2].stalled && f[2].hazard.unwrap().load);
    assert_eq!(&f[2].slots[..2], &f[3].slots[..2]);
    assert!(f[3].slots[2].is_none());
    assert_eq!(f[4].forwarded, [Some(Bypass::MemWb); 2]);
    assert_eq!(p.cpu().regs()[11] as i32, -14);
    let mut unsafe_p = pipe(
        s,
        Config {
            detection: false,
            ..Config::default()
        },
    );
    assert_eq!(run(&mut unsafe_p).len(), 7);
    assert_eq!(unsafe_p.cpu().regs()[11], 0);
}
#[test]
fn no_forwarding_waits_for_write_first_wb_and_ignores_zero() {
    let mut p = pipe(
        "li x1,9\nadd x2,x1,x1\nli zero,5\nlw zero,0(zero)\nadd x3,x2,zero\nebreak",
        Config {
            forwarding: false,
            ..Config::default()
        },
    );
    run(&mut p);
    assert_eq!(p.cpu().regs()[3], 18);
    assert_eq!(p.stats().stalls, 2);
    assert_eq!(p.stats().forwards, 0);
}
#[test]
fn prediction_trains_and_redirects_cancel_wrong_path_side_effects() {
    let loop_source = "li t0,8\nagain: addi t0,t0,-1\nbnez t0,again\nebreak";
    let mut p = pipe(loop_source, Config::default());
    let f = run(&mut p);
    let decisions = f.iter().filter_map(|f| f.branch).collect::<Vec<_>>();
    assert_eq!(decisions[0].before, 1);
    assert_eq!(decisions[1].before, 2);
    assert_eq!(decisions[7].before, 3);
    assert_eq!(decisions[7].after, 2);
    assert_eq!(p.stats().misses, 2);
    let mut off = pipe(
        loop_source,
        Config {
            prediction: false,
            ..Config::default()
        },
    );
    run(&mut off);
    assert_eq!(off.stats().misses, 7);
    assert_eq!(off.cpu().cycle() - p.cpu().cycle(), 10);
    let mut p = pipe(
        "li a0,1\nbnez a0,end\nsw a0,0(zero)\nlw a1,3(zero)\nend: ebreak",
        Config::default(),
    );
    let f = run(&mut p);
    assert_eq!(f[3].redirect, Some(16));
    assert_eq!(p.cpu().memory()[0], 0);
    assert_eq!(p.stats().squashed, 2);
    assert_eq!(p.stats().retired, 3);
}
#[test]
fn faults_drain_older_work_only() {
    for bad in ["lw x2,1(zero)", "jal x2,2", "sw x1,-4(zero)"] {
        let mut p = pipe(
            &format!("li x1,7\n{bad}\nli x3,1\nsw x1,0(zero)\nebreak"),
            Config::default(),
        );
        for _ in 0..10 {
            if p.tick().unwrap().fault.is_some() {
                break;
            }
        }
        assert!(p.tick().is_err());
        assert_eq!(p.stats().retired, 1);
        assert_eq!(p.cpu().pc(), 4);
        assert_eq!(p.cpu().regs()[1..4], [7, 0, 0]);
        assert_eq!(p.cpu().memory()[0], 0);
    }
}
#[test]
fn undo_restores_predictor_registers_latches_and_partial_stores() {
    let mut p = pipe(
        ".data\n.word 0x12345678\n.text\nli a0,5\nloop: sb a0,1(zero)\naddi a0,a0,-1\nbnez a0,loop\nebreak",
        Config::default(),
    );
    let original = run(&mut p);
    for _ in 0..original.len() {
        p.back().unwrap()
    }
    assert_eq!(p.cpu().cycle(), 0);
    assert_eq!(p.cpu().memory()[1], 0x56);
    assert_eq!(p.cpu().regs(), &[0; 32]);
    assert!(p.back().is_err());
    assert_eq!(run(&mut p), original)
}
#[test]
fn history_bound_and_forwarded_indirect_jump() {
    let mut p = pipe("li t0,13\njalr ra,0(t0)\nebreak\nj 0", Config::default());
    for _ in 0..300 {
        p.tick().unwrap();
    }
    assert_eq!(p.cpu().regs()[1], 8);
    assert_eq!(p.cpu().pc(), 12);
    for _ in 0..256 {
        p.back().unwrap()
    }
    assert!(p.back().is_err());
    assert_eq!(p.cpu().cycle(), 44)
}
