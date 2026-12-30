//! In-order, single-issue pipeline. Every frame describes work performed
//! between two clock edges. Only the old latches feed a cycle.
use crate::{
    Access, Cpu, Event,
    isa::{Decoded, Format, Op},
};
use serde::Serialize;
use std::collections::VecDeque;

#[derive(Clone, Copy, Debug)]
pub struct Config {
    pub forwarding: bool,
    pub detection: bool,
    pub prediction: bool,
}
impl Default for Config {
    fn default() -> Self {
        Self {
            forwarding: true,
            detection: true,
            prediction: true,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, Serialize, PartialEq)]
pub struct Stats {
    pub retired: u64,
    pub stalls: u64,
    pub load_stalls: u64,
    pub forwards: u64,
    pub flushes: u64,
    pub squashed: u64,
    pub branches: u64,
    pub misses: u64,
    pub busy: u64,
}

#[derive(Clone, Copy, Debug, Serialize, PartialEq)]
pub struct Slot {
    pub id: u64,
    pub pc: u32,
    pub predicted: bool,
}

#[derive(Clone, Copy, Debug, Serialize, PartialEq)]
pub struct Hazard {
    pub reg: u8,
    pub load: bool,
}

#[derive(Clone, Copy, Debug, Serialize, PartialEq)]
pub enum Bypass {
    ExMem,
    MemWb,
}

#[derive(Clone, Copy, Debug, Serialize, PartialEq)]
pub struct Branch {
    pub predicted: bool,
    pub taken: bool,
    pub index: usize,
    pub before: u8,
    pub after: u8,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct Frame {
    pub cycle: u64,
    pub slots: [Option<Slot>; 5],
    pub ex: Option<Event>,
    pub mem: Option<Event>,
    pub wb: Option<Event>,
    pub hazard: Option<Hazard>,
    pub stalled: bool,
    pub forwarded: [Option<Bypass>; 2],
    pub branch: Option<Branch>,
    pub redirect: Option<u32>,
    pub stats: Stats,
    pub pc: u32,
    pub next_ex: Option<u32>,
    pub fault: Option<String>,
}

#[derive(Clone, Copy)]
struct Operands {
    slot: Slot,
    a: u32,
    b: u32,
}
#[derive(Clone, Copy)]
struct Computed {
    slot: Slot,
    event: Event,
}

const ENTRIES: usize = 64;
const HISTORY: usize = 256;
#[derive(Clone)]
struct State {
    if_id: Option<Slot>,
    id_ex: Option<Operands>,
    ex_mem: Option<Computed>,
    mem_wb: Option<Computed>,
    fetch: Option<u32>,
    serial: u64,
    predictor: [u8; ENTRIES],
    stats: Stats,
    fault: Option<String>,
}
struct Undo {
    state: State,
    pc: u32,
    regs: [u32; 32],
    memory: Option<Access>,
}

pub struct Pipeline {
    cpu: Cpu,
    config: Config,
    state: State,
    history: VecDeque<Undo>,
}

fn index(pc: u32) -> usize {
    (pc as usize / 4) % ENTRIES
}
fn is_load(d: Decoded) -> bool {
    matches!(d.op, Op::Lb | Op::Lbu | Op::Lh | Op::Lhu | Op::Lw)
}
fn writes(d: Decoded, r: u8) -> bool {
    r != 0 && d.rd == Some(r)
}

// The youngest producer dominates, even if it is a load that cannot
// forward yet. An older WB value for that register would be stale.
fn bypass(r: Option<u8>, value: &mut u32, mem: Option<Event>, wb: Option<Event>) -> Option<Bypass> {
    let r = r?;
    for (source, event) in [(Bypass::ExMem, mem), (Bypass::MemWb, wb)] {
        if let Some(e) = event
            && writes(e.decoded, r)
        {
            *value = e.result?;
            return Some(source);
        }
    }
    None
}
fn hazard(
    d: Decoded,
    ex: Option<Decoded>,
    mem: Option<Decoded>,
    forwarding: bool,
) -> Option<Hazard> {
    for r in [d.rs1, d.rs2].into_iter().flatten() {
        if let Some(p) = ex
            && writes(p, r)
        {
            if is_load(p) || !forwarding {
                return Some(Hazard {
                    reg: r,
                    load: is_load(p),
                });
            }
        } else if !forwarding && mem.is_some_and(|p| writes(p, r)) {
            return Some(Hazard {
                reg: r,
                load: false,
            });
        }
    }
    None
}

impl Pipeline {
    pub fn new(cpu: Cpu, config: Config) -> Self {
        let fetch = Some(cpu.pc);
        Self {
            cpu,
            config,
            history: VecDeque::new(),
            state: State {
                if_id: None,
                id_ex: None,
                ex_mem: None,
                mem_wb: None,
                fetch,
                serial: 1,
                predictor: [1; ENTRIES],
                stats: Stats::default(),
                fault: None,
            },
        }
    }
    pub fn cpu(&self) -> &Cpu {
        &self.cpu
    }
    pub fn stats(&self) -> Stats {
        self.state.stats
    }
    pub fn back(&mut self) -> Result<(), String> {
        let undo = self
            .history
            .pop_back()
            .ok_or("No earlier cycle available")?;
        self.state = undo.state;
        self.cpu.pc = undo.pc;
        self.cpu.regs = undo.regs;
        self.cpu.store(undo.memory);
        self.cpu.halted = false;
        self.cpu.cycle -= 1;
        Ok(())
    }

    pub fn tick(&mut self) -> Result<Frame, String> {
        if self.cpu.halted {
            return Err("CPU halted".into());
        }
        let old = &self.state;
        if old.mem_wb.is_none()
            && let Some(f) = &old.fault
        {
            return Err(f.clone());
        }
        let mut undo = Undo {
            state: old.clone(),
            pc: self.cpu.pc,
            regs: self.cpu.regs,
            memory: None,
        };
        let mut next = old.clone();
        next.ex_mem = None;
        next.mem_wb = None;
        next.id_ex = None;
        next.if_id = None;
        self.cpu.cycle += 1;
        let cycle = self.cpu.cycle;
        let mut stats = old.stats;
        let fetch = old.fetch.and_then(|pc| {
            let d = self.cpu.program.get(pc as usize / 4)?.decoded;
            Some(Slot {
                id: old.serial,
                pc,
                predicted: self.config.prediction
                    && d.op.spec().0 == Format::Branch
                    && old.predictor[index(pc)] >= 2,
            })
        });
        let slots = [
            fetch,
            old.if_id,
            old.id_ex.map(|v| v.slot),
            old.ex_mem.map(|v| v.slot),
            old.mem_wb.map(|v| v.slot),
        ];
        stats.busy += slots.iter().flatten().count() as u64;
        // WB writes before ID reads the register file in the same cycle.
        let wb = old.mem_wb.map(|mut v| {
            v.event.cycle = cycle;
            self.cpu.retire(&v.event);
            stats.retired += 1;
            v.event
        });
        // MEM is the only data port. Instruction fetch has a separate port.
        if let Some(mut v) = old.ex_mem {
            v.event.cycle = cycle;
            match self.cpu.access(&mut v.event) {
                Ok(previous) => {
                    undo.memory = previous;
                    self.cpu.store(v.event.memory);
                    next.mem_wb = Some(v);
                }
                Err(e) => next.fault = Some(e),
            }
        }
        let mut branch = None;
        let mut redirect = None;
        let mut forwarded = [None; 2];
        if next.fault.is_none()
            && let Some(Operands { slot, mut a, mut b }) = old.id_ex
        {
            let row = &self.cpu.program[slot.pc as usize / 4];
            let d = row.decoded;
            if self.config.forwarding {
                let mem = old.ex_mem.map(|v| v.event);
                forwarded = [
                    bypass(d.rs1, &mut a, mem, wb),
                    bypass(d.rs2, &mut b, mem, wb),
                ];
                stats.forwards += forwarded.iter().flatten().count() as u64;
            }
            match Cpu::execute(cycle, slot.pc, row.word, d, a, b) {
                Err(e) => next.fault = Some(e),
                Ok(event) => {
                    let mut expected = slot.pc.wrapping_add(4);
                    if d.op.spec().0 == Format::Branch {
                        let taken = event.alu == Some(1);
                        let i = index(slot.pc);
                        let before = old.predictor[i];
                        let after = if !self.config.prediction {
                            before
                        } else if taken {
                            (before + 1).min(3)
                        } else {
                            before.saturating_sub(1)
                        };
                        next.predictor[i] = after;
                        branch = Some(Branch {
                            predicted: slot.predicted,
                            taken,
                            index: i,
                            before,
                            after,
                        });
                        stats.branches += 1;
                        stats.misses += u64::from(taken != slot.predicted);
                        if slot.predicted {
                            expected = slot.pc.wrapping_add(d.imm.unwrap() as u32)
                        }
                    }
                    if !event.halt && event.next != expected {
                        redirect = Some(event.next);
                        stats.flushes += 1;
                        stats.squashed += slots[..2].iter().flatten().count() as u64;
                    }
                    next.ex_mem = Some(Computed { slot, event });
                }
            }
        }
        // A fault or EX redirect has priority over any younger data hazard.
        let mut dependency = None;
        let mut stalled = false;
        if next.fault.is_some() {
            next.fetch = None;
        } else if let Some(pc) = redirect {
            next.fetch = Some(pc);
            if fetch.is_some() {
                next.serial += 1
            }
        } else {
            if let Some(slot) = old.if_id {
                let d = self.cpu.program[slot.pc as usize / 4].decoded;
                dependency = hazard(
                    d,
                    next.ex_mem.map(|v| v.event.decoded),
                    old.ex_mem.map(|v| v.event.decoded),
                    self.config.forwarding,
                );
                stalled = self.config.detection && dependency.is_some();
                if stalled {
                    stats.stalls += 1;
                    stats.load_stalls += u64::from(dependency.is_some_and(|h| h.load));
                    next.if_id = Some(slot);
                } else {
                    let (a, b) = self.cpu.operands(slot.pc, d);
                    next.id_ex = Some(Operands { slot, a, b });
                }
            }
            if !stalled && let Some(slot) = fetch {
                next.if_id = Some(slot);
                next.serial += 1;
                let d = self.cpu.program[slot.pc as usize / 4].decoded;
                next.fetch = match d.op {
                    Op::Ecall | Op::Ebreak => None,
                    _ if slot.predicted => Some(slot.pc.wrapping_add(d.imm.unwrap() as u32)),
                    _ => Some(slot.pc.wrapping_add(4)),
                };
            }
        }
        // A speculative fetch outside the listing can be cancelled by an
        // older jump. Report it only after every older instruction drains.
        if next.if_id.is_none()
            && next.id_ex.is_none()
            && next.ex_mem.is_none()
            && next.mem_wb.is_none()
            && let Some(pc) = next.fetch
            && self.cpu.program.get(pc as usize / 4).is_none()
        {
            next.fault = Some(format!("No instruction at 0x{pc:08X}. End with EBREAK."));
        }
        next.stats = stats;
        let frame = Frame {
            cycle,
            slots,
            ex: next.ex_mem.map(|v| v.event),
            mem: next.mem_wb.map(|v| v.event),
            wb,
            hazard: dependency,
            stalled,
            forwarded,
            branch,
            redirect,
            stats,
            pc: self.cpu.pc,
            next_ex: next.id_ex.map(|v| v.slot.pc),
            fault: if next.mem_wb.is_none() {
                next.fault.clone()
            } else {
                None
            },
        };
        if self.history.len() == HISTORY {
            self.history.pop_front();
        }
        self.history.push_back(undo);
        self.state = next;
        Ok(frame)
    }
}
