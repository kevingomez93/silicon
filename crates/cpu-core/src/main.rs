use cpu_core::{
    Cpu,
    pipeline::{Config, Pipeline},
};
use std::{env, fs, process::ExitCode};
fn run() -> Result<(), String> {
    let mut args = env::args().skip(1).peekable();
    let pipeline = args.next_if(|arg| arg == "--pipeline").is_some();
    let file = args.next().unwrap_or_else(|| "examples/addition.s".into());
    let source = fs::read_to_string(file).map_err(|e| e.to_string())?;
    let mut cpu = Cpu::new(&source, 4096)?;
    if pipeline {
        let mut p = Pipeline::new(cpu, Config::default());
        while !p.cpu().halted() {
            if p.cpu().cycle() >= 1_000_000 {
                return Err("CLI cycle budget exceeded".into());
            }
            let frame = p.tick()?;
            println!("{}", serde_json::to_string(&frame).unwrap());
            if let Some(e) = frame.fault {
                return Err(e);
            }
        }
        let cpu = p.cpu();
        println!(
            "{}",
            serde_json::json!({"cycles":cpu.cycle(),"pc":cpu.pc(),"registers":cpu.regs(),"word0":u32::from_le_bytes(cpu.memory()[..4].try_into().unwrap()),"stats":p.stats()})
        );
        return Ok(());
    }
    while !cpu.halted() {
        if cpu.cycle() >= 1_000_000 {
            return Err("CLI cycle budget exceeded".into());
        }
        println!("{}", serde_json::to_string(&cpu.step()?).unwrap());
    }
    println!(
        "{}",
        serde_json::json!({"cycles":cpu.cycle(),"pc":cpu.pc(),"registers":cpu.regs(),"word0":u32::from_le_bytes(cpu.memory()[..4].try_into().unwrap())})
    );
    Ok(())
}
fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("{e}");
            ExitCode::FAILURE
        }
    }
}
