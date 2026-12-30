// Encoding constants shared by the assembler and the binary decoder.
use serde::Serialize;
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Format {
    R,
    I,
    Shift,
    Load,
    Store,
    Branch,
    Jump,
    Upper,
    System,
    Barrier,
}
use Format::*;

macro_rules! instructions {
    ($($name:ident $fmt:ident $bits:literal),+ $(,)?) => {
        #[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
        #[serde(rename_all="UPPERCASE")]
        pub enum Op { $($name),+ }

        impl Op {
            pub fn spec(self) -> (Format, u32) {
                match self { $(Self::$name => ($fmt, $bits)),+ }
            }

            pub fn parse(s: &str) -> Option<Self> {
                $(if s.eq_ignore_ascii_case(stringify!($name)) {
                    return Some(Self::$name)
                })+
                None
            }

            pub fn decode(word: u32) -> Option<Self> {
                $(if word & mask($fmt) == $bits {
                    return Some(Self::$name)
                })+
                None
            }
        }
    };
}

fn mask(fmt: Format) -> u32 {
    match fmt {
        R | Shift => 0xfe00707f,
        System => u32::MAX,
        Jump | Upper => 0x7f,
        _ => 0x707f,
    }
}
instructions! {
 Add R 0x33, Sub R 0x40000033, Sll R 0x1033, Slt R 0x2033, Sltu R 0x3033,
 Xor R 0x4033,Srl R 0x5033,Sra R 0x40005033, Or R 0x6033, And R 0x7033,
 Addi I 0x13, Slti I 0x2013, Sltiu I 0x3013, Xori I 0x4013, Ori I 0x6013, Andi I 0x7013,
 Slli Shift 0x1013,Srli Shift 0x5013,Srai Shift 0x40005013,
 Lb Load 0x03,Lh Load 0x1003,Lw Load 0x2003,Lbu Load 0x4003,Lhu Load 0x5003,
 Sb Store 0x23,Sh Store 0x1023,Sw Store 0x2023,
 Beq Branch 0x63,Bne Branch 0x1063,Blt Branch 0x4063,Bge Branch 0x5063,Bltu Branch 0x6063,Bgeu Branch 0x7063,
 Jal Jump 0x6f,Jalr Load 0x67,Lui Upper 0x37,Auipc Upper 0x17,
 Ebreak System 0x00100073,Ecall System 0x73,Fence Barrier 0x0f
}

#[derive(Debug, Serialize, Copy, Clone, PartialEq)]
pub struct Decoded {
    pub op: Op,
    pub rd: Option<u8>,
    pub rs1: Option<u8>,
    pub rs2: Option<u8>,
    pub imm: Option<i32>,
}
fn sign(x: u32, width: u32) -> i32 {
    ((x << (32 - width)) as i32) >> (32 - width)
}
pub fn decode(w: u32) -> Result<Decoded, String> {
    let op = Op::decode(w).ok_or_else(|| format!("Illegal instruction 0x{w:08X}"))?;
    let f = op.spec().0;
    let imm = match f {
        R | System | Barrier => None,
        I | Load => Some((w as i32) >> 20),
        Shift => Some(((w >> 20) & 31) as i32),
        Store => Some(sign((w >> 25) << 5 | (w >> 7) & 31, 12)),
        Branch => Some(sign(
            (w >> 31) << 12 | ((w >> 7) & 1) << 11 | ((w >> 25) & 63) << 5 | ((w >> 8) & 15) << 1,
            13,
        )),
        Jump => Some(sign(
            (w >> 31) << 20 | w & 0xff000 | ((w >> 20) & 1) << 11 | ((w >> 21) & 1023) << 1,
            21,
        )),
        Upper => Some((w & 0xfffff000) as i32),
    };
    Ok(Decoded {
        op,
        imm,
        rd: (!matches!(f, Store | Branch | System | Barrier)).then_some(((w >> 7) & 31) as u8),
        rs1: (!matches!(f, Jump | Upper | System | Barrier)).then_some(((w >> 15) & 31) as u8),
        rs2: matches!(f, R | Store | Branch).then_some(((w >> 20) & 31) as u8),
    })
}
