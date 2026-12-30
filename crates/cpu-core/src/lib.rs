mod assembler;
pub mod isa;
mod memory;
pub mod pipeline;
pub use assembler::{Instruction, assemble};
use isa::{Decoded, Op::*, decode};
use memory::Ram;
use serde::Serialize;

#[derive(Clone, Copy, Debug, Serialize, PartialEq)]
pub struct Access {
    pub address: u32,
    pub width: u8,
    pub write: bool,
    pub value: u32,
}

#[derive(Clone, Copy, Debug, Serialize, PartialEq)]
pub struct Event {
    pub cycle: u64,
    pub pc: u32,
    pub next: u32,
    pub word: u32,
    pub decoded: Decoded,
    pub a: u32,
    pub b: u32,
    pub alu: Option<u32>,
    pub memory: Option<Access>,
    pub result: Option<u32>,
    pub halt: bool,
}
pub struct Cpu {
    program: Vec<Instruction>,
    regs: [u32; 32],
    pc: u32,
    cycle: u64,
    ram: Ram,
    halted: bool,
}
impl Cpu {
    pub fn new(source: &str, size: usize) -> Result<Self, String> {
        let mut ram = Ram::new(size)?;
        let image = assembler::build(source, size)?;
        ram.initialize(&image.data);
        Ok(Self {
            program: image.code,
            regs: [0; 32],
            pc: 0,
            cycle: 0,
            ram,
            halted: false,
        })
    }
    pub fn program(&self) -> &[Instruction] {
        &self.program
    }
    pub fn regs(&self) -> &[u32; 32] {
        &self.regs
    }
    pub fn memory(&self) -> &[u8] {
        self.ram.bytes()
    }
    pub fn halted(&self) -> bool {
        self.halted
    }
    pub fn cycle(&self) -> u64 {
        self.cycle
    }
    pub fn pc(&self) -> u32 {
        self.pc
    }

    // Resolve all reads and faults before making any architectural changes.
    pub fn preview(&self) -> Result<Event, String> {
        if self.halted {
            return Err("CPU halted".into());
        }
        let pc = self.pc;
        let word = self
            .program
            .get((pc / 4) as usize)
            .ok_or_else(|| format!("No instruction at 0x{pc:08X}. End with EBREAK."))?
            .word;
        let decoded = decode(word)?;
        let (a, b) = self.operands(pc, decoded);
        let mut e = Self::execute(self.cycle + 1, pc, word, decoded, a, b)?;
        self.access(&mut e)?;
        Ok(e)
    }
    fn operands(&self, pc: u32, decoded: Decoded) -> (u32, u32) {
        let read = |r: Option<u8>| self.regs[r.unwrap_or(0) as usize];
        let a = if decoded.op == Auipc {
            pc
        } else {
            read(decoded.rs1)
        };
        let b = decoded
            .rs2
            .map_or(decoded.imm.unwrap_or(0) as u32, |_| read(decoded.rs2));
        (a, b)
    }
    // EX only computes addresses. Loads cannot supply a result until MEM.
    fn execute(
        cycle: u64,
        pc: u32,
        word: u32,
        decoded: Decoded,
        a: u32,
        b: u32,
    ) -> Result<Event, String> {
        let op = decoded.op;
        let n = decoded.imm.unwrap_or(0) as u32;
        let seq = pc.wrapping_add(4);
        let mut next = seq;
        let mut memory = None;
        let mut halt = false;
        let alu = match op {
            Add | Addi | Auipc => Some(a.wrapping_add(b)),
            Sub => Some(a.wrapping_sub(b)),
            Lui => Some(n),
            And | Andi => Some(a & b),
            Or | Ori => Some(a | b),
            Xor | Xori => Some(a ^ b),
            Sll | Slli => Some(a.wrapping_shl(b)),
            Srl | Srli => Some(a.wrapping_shr(b)),
            Sra | Srai => Some((a as i32).wrapping_shr(b) as u32),
            Slt | Slti => Some(((a as i32) < (b as i32)) as u32),
            Sltu | Sltiu => Some((a < b) as u32),
            Lb | Lbu | Lh | Lhu | Lw | Sb | Sh | Sw => {
                let address = a.wrapping_add(n);
                let width = match op {
                    Lb | Lbu | Sb => 1,
                    Lh | Lhu | Sh => 2,
                    _ => 4,
                };
                let write = matches!(op, Sb | Sh | Sw);
                let value = match op {
                    Sb => b & 255,
                    Sh => b & 65535,
                    Sw => b,
                    _ => 0,
                };
                memory = Some(Access {
                    address,
                    width,
                    write,
                    value,
                });
                Some(address)
            }
            Beq | Bne | Blt | Bge | Bltu | Bgeu => {
                let taken = match op {
                    Beq => a == b,
                    Bne => a != b,
                    Blt => (a as i32) < (b as i32),
                    Bge => (a as i32) >= (b as i32),
                    Bltu => a < b,
                    _ => a >= b,
                };
                if taken {
                    next = pc.wrapping_add(n)
                }
                Some(taken as u32)
            }
            Jal | Jalr => {
                next = if op == Jal {
                    pc.wrapping_add(n)
                } else {
                    a.wrapping_add(n) & !1
                };
                Some(next)
            }
            Ecall | Ebreak => {
                halt = true;
                next = pc;
                None
            }
            Fence => None,
        };
        if !next.is_multiple_of(4) {
            return Err(format!("Misaligned instruction target 0x{next:08X}"));
        }
        let result = match op {
            // Discard every write to x0, including J and RET link addresses.
            _ if decoded.rd.is_none() || decoded.rd == Some(0) => None,
            Jal | Jalr => Some(seq),
            _ if memory.is_some() => None,
            _ => alu,
        };
        Ok(Event {
            cycle,
            pc,
            next,
            word,
            decoded,
            a,
            b,
            alu,
            memory,
            result,
            halt,
        })
    }
    // Validate the address before any side effect. Return old bytes for undo.
    fn access(&self, e: &mut Event) -> Result<Option<Access>, String> {
        let Some(ref mut m) = e.memory else {
            return Ok(None);
        };
        let value = self.ram.read(m.address, m.width)?;
        if m.write {
            return Ok(Some(Access { value, ..*m }));
        }
        m.value = value;
        if e.decoded.rd != Some(0) {
            e.result = Some(match e.decoded.op {
                Lb => value as i8 as u32,
                Lh => value as i16 as u32,
                _ => value,
            });
        }
        Ok(None)
    }
    fn store(&mut self, access: Option<Access>) {
        if let Some(m) = access.filter(|m| m.write) {
            self.ram.write_checked(m.address, m.width, m.value)
        }
    }
    fn retire(&mut self, e: &Event) {
        if let (Some(r), Some(v)) = (e.decoded.rd, e.result) {
            self.regs[r as usize] = v
        }
        self.pc = e.next;
        self.halted = e.halt;
    }
    pub fn step(&mut self) -> Result<Event, String> {
        let e = self.preview()?;
        self.store(e.memory);
        self.retire(&e);
        self.cycle = e.cycle;
        Ok(e)
    }
}
