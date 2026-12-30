use crate::isa::{Decoded, Format::*, Op, decode};
mod data;
use serde::Serialize;
use std::collections::HashMap;
#[derive(Debug, Clone, Serialize)]
pub struct Instruction {
    pub line: usize,
    pub pc: u32,
    pub word: u32,
    pub text: String,
    pub decoded: Decoded,
}
#[derive(Clone, Copy, PartialEq, Default)]
enum Section {
    #[default]
    Text,
    Data,
}
type Labels = HashMap<String, (Section, u32)>;

pub(crate) struct Image {
    pub code: Vec<Instruction>,
    pub data: Vec<u8>,
}

fn reg(s: &str) -> Result<u32, String> {
    const ABI: [&str; 32] = [
        "zero", "ra", "sp", "gp", "tp", "t0", "t1", "t2", "s0", "s1", "a0", "a1", "a2", "a3", "a4",
        "a5", "a6", "a7", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9", "s10", "s11", "t3", "t4",
        "t5", "t6",
    ];
    let n = s.to_ascii_lowercase();
    if n == "fp" {
        return Ok(8);
    }
    ABI.iter()
        .position(|&r| r == n)
        .map(|x| x as u32)
        .or_else(|| {
            let n = n.strip_prefix('x')?;
            if !n.bytes().all(|b| b.is_ascii_digit()) {
                return None;
            }
            n.parse().ok().filter(|&v| v < 32)
        })
        .ok_or_else(|| format!("Unknown register '{s}' (expected x0–x31 or ABI name)"))
}
fn number(s: &str) -> Result<i64, String> {
    if s.starts_with('\'') && s.ends_with('\'') && s.len() >= 3 {
        let bytes = data::unescape(&s[1..s.len() - 1], b'\'')?;
        return match bytes.as_slice() {
            [v] => Ok(*v as i64),
            _ => Err("Expected one byte in character literal".into()),
        };
    }
    let t = s.trim_start_matches(['-', '+']).to_ascii_lowercase();
    let (digits, base) = if let Some(d) = t.strip_prefix("0x") {
        (d, 16)
    } else if let Some(d) = t.strip_prefix("0b") {
        (d, 2)
    } else {
        (t.as_str(), 10)
    };
    if s.len() - t.len() > 1 || digits.starts_with(['-', '+']) {
        return Err(format!("Invalid number '{s}'"));
    }
    i64::from_str_radix(digits, base)
        .map(|v| if s.starts_with('-') { -v } else { v })
        .map_err(|_| format!("Invalid number or undefined label '{s}'"))
}
fn bounded(n: i64, min: i64, max: i64) -> Result<u32, String> {
    if n < min || n > max {
        return Err(format!("Immediate {n} outside {min}…{max}"));
    }
    Ok(n as u32)
}

fn encode(text: &str, pc: u32, labels: &Labels) -> Result<u32, String> {
    let (mn, rest) = split(text);
    let args = operands(rest)?;
    if mn == "FENCE.TSO" {
        return if args.is_empty() {
            Ok(0x8330_000f)
        } else {
            Err("FENCE.TSO takes no operands".into())
        };
    }
    let op =
        Op::parse(mn).ok_or_else(|| format!("Unknown instruction or invalid pseudo-op '{mn}'"))?;
    let (fmt, base) = op.spec();
    let offset = |s: &str, limit: i64| -> Result<u32, String> {
        let n = if let Some(&(section, t)) = labels.get(s) {
            if section != Section::Text {
                return Err(format!("Cannot branch to data label '{s}'"));
            }
            t as i64 - pc as i64
        } else {
            number(s)?
        };
        if n % 2 != 0 {
            return Err("Jump/branch offset must be even".into());
        }
        bounded(n, -limit, limit - 2)
    };
    let imm = |s: &str| bounded(immediate(s, labels)?, -2048, 2047);
    let fields = match (fmt, args.as_slice()) {
        (Barrier, []) => 0x0ff00000,
        (Barrier, [pred, succ]) => fence_set(pred)? << 24 | fence_set(succ)? << 20,
        (System, []) => 0,
        (R, [d, a, b]) => reg(d)? << 7 | reg(a)? << 15 | reg(b)? << 20,
        (I | Shift, [d, a, n]) => {
            reg(d)? << 7
                | reg(a)? << 15
                | if fmt == Shift {
                    bounded(number(n)?, 0, 31)? << 20
                } else {
                    imm(n)? << 20
                }
        }
        (Load | Store, [r, addr]) => {
            let (n, a) = addr
                .strip_suffix(')')
                .and_then(|v| v.rsplit_once('('))
                .ok_or("Expected offset(base), e.g. 0(x1)")?;
            let v = if n.trim().is_empty() {
                0
            } else {
                imm(n.trim())?
            };
            let ra = reg(a.trim())? << 15;
            if fmt == Load {
                ra | reg(r)? << 7 | v << 20
            } else {
                ra | reg(r)? << 20 | (v & 31) << 7 | (v & 0xfe0) << 20
            }
        }
        (Branch, [a, b, t]) => {
            let v = offset(t, 4096)?;
            reg(a)? << 15
                | reg(b)? << 20
                | (v & 0x1000) << 19
                | (v & 0x800) >> 4
                | (v & 0x7e0) << 20
                | (v & 30) << 7
        }
        (Jump, [d, t]) => {
            let v = offset(t, 1 << 20)?;
            reg(d)? << 7 | (v & 0x100000) << 11 | (v & 0x7fe) << 20 | (v & 0x800) << 9 | v & 0xff000
        }
        (Upper, [d, n]) => reg(d)? << 7 | bounded(immediate(n, labels)?, -524288, 1048575)? << 12,
        _ => {
            return Err(format!(
                "Invalid operands for {mn}. Expected {}",
                match fmt {
                    R => "rd, rs1, rs2",
                    I | Shift => "rd, rs1, immediate",
                    Load | Store => "register, offset(base)",
                    Branch => "rs1, rs2, target",
                    Jump => "rd, target",
                    Upper => "rd, immediate",
                    System => "no operands",
                    Barrier => "no operands or predecessor, successor",
                }
            ));
        }
    };
    Ok(base | fields)
}

fn split(s: &str) -> (&str, &str) {
    s.split_once(char::is_whitespace)
        .map(|(a, b)| (a, b.trim()))
        .unwrap_or((s, ""))
}

// Only count punctuation outside quoted character/string literals.
fn scan(s: &str, delimiter: char) -> Result<Option<usize>, String> {
    let mut quote = None;
    let mut chars = s.char_indices();
    while let Some((i, c)) = chars.next() {
        if let Some(q) = quote {
            if c == '\\' {
                chars.next();
            } else if c == q {
                quote = None;
            }
        } else if matches!(c, '"' | '\'') {
            quote = Some(c);
        } else if c == delimiter || (delimiter == '#' && (c == ';' || s[i..].starts_with("//"))) {
            return Ok(Some(i));
        }
    }
    if quote.is_some() {
        return Err("Unterminated quoted literal".into());
    }
    Ok(None)
}

fn operands(mut s: &str) -> Result<Vec<&str>, String> {
    let mut args = vec![];
    if s.is_empty() {
        return Ok(args);
    }
    while let Some(i) = scan(s, ',')? {
        args.push(s[..i].trim());
        s = &s[i + 1..];
    }
    args.push(s.trim());
    if args.contains(&"") {
        return Err("Missing operand near comma".into());
    }
    Ok(args)
}
fn fence_set(s: &str) -> Result<u32, String> {
    if s == "0" {
        return Ok(0);
    }
    let mut bits = 0;
    for c in s.to_ascii_lowercase().chars() {
        let flag = match c {
            'i' => 8,
            'o' => 4,
            'r' => 2,
            'w' => 1,
            _ => return Err(format!("Invalid FENCE set '{s}'. Use i, o, r, w or 0")),
        };
        if bits & flag != 0 {
            return Err(format!("Repeated FENCE flag '{c}'"));
        }
        bits |= flag;
    }
    Ok(bits)
}

fn constant(s: &str, labels: &Labels) -> Result<i64, String> {
    if let Some(&(_, addr)) = labels.get(s) {
        Ok(addr as i64)
    } else {
        number(s)
    }
}

fn word(v: i64) -> Result<u32, String> {
    bounded(v, i32::MIN as i64, u32::MAX as i64)
}
// The low ADDI immediate is signed. Carry its sign bit into the upper part.
fn parts(v: u32) -> (u32, i32) {
    (v.wrapping_add(0x800) >> 12, ((v << 20) as i32) >> 20)
}

fn immediate(s: &str, labels: &Labels) -> Result<i64, String> {
    for prefix in ["%hi(", "%lo("] {
        if let Some(name) = s.strip_prefix(prefix).and_then(|v| v.strip_suffix(')')) {
            let (hi, lo) = parts(word(constant(name.trim(), labels)?)?);
            return Ok(if prefix == "%hi(" {
                hi as i64
            } else {
                lo as i64
            });
        }
    }
    constant(s, labels)
}

fn expand(mn: &str, rest: &str) -> Result<Vec<String>, String> {
    let args = operands(rest)?;
    let inst = match (mn, args.as_slice()) {
        ("LI", [d, n]) => {
            let value = word(number(n)?)?;
            let (hi, lo) = parts(value);
            if hi == 0 {
                format!("ADDI {d}, zero, {lo}")
            } else if lo == 0 {
                format!("LUI {d}, {hi}")
            } else {
                return Ok(vec![
                    format!("LUI {d}, {hi}"),
                    format!("ADDI {d}, {d}, {lo}"),
                ]);
            }
        }
        ("LA", [d, label]) => {
            return Ok(vec![
                format!("LUI {d}, %hi({label})"),
                format!("ADDI {d}, {d}, %lo({label})"),
            ]);
        }
        ("MV", [d, a]) => format!("ADDI {d}, {a}, 0"),
        ("NOT", [d, a]) => format!("XORI {d}, {a}, -1"),
        ("NEG", [d, a]) => format!("SUB {d}, zero, {a}"),
        ("SEQZ", [d, a]) => format!("SLTIU {d}, {a}, 1"),
        ("SNEZ", [d, a]) => format!("SLTU {d}, zero, {a}"),
        ("SLTZ", [d, a]) => format!("SLT {d}, {a}, zero"),
        ("SGTZ", [d, a]) => format!("SLT {d}, zero, {a}"),
        ("NOP", []) => "ADDI zero, zero, 0".into(),
        ("RET", []) => "JALR zero, 0(ra)".into(),
        ("JR", [a]) => format!("JALR zero, 0({a})"),
        ("J" | "TAIL", [t]) => format!("JAL zero, {t}"),
        ("JAL" | "CALL", [t]) => format!("JAL ra, {t}"),
        ("JALR", [a]) => format!("JALR ra, 0({a})"),
        ("JALR", [d, a, n]) => format!("JALR {d}, {n}({a})"),
        ("BEQZ" | "BNEZ" | "BLTZ" | "BGEZ", [a, t]) => format!("{} {a}, zero, {t}", &mn[..3]),
        ("BGTZ", [a, t]) => format!("BLT zero, {a}, {t}"),
        ("BLEZ", [a, t]) => format!("BGE zero, {a}, {t}"),
        ("BGT" | "BGTU", [a, b, t]) => format!("BLT{} {b}, {a}, {t}", &mn[3..]),
        ("BLE" | "BLEU", [a, b, t]) => format!("BGE{} {b}, {a}, {t}", &mn[3..]),
        ("LI" | "LA" | "MV" | "NEG" | "NOT" | "SEQZ" | "SNEZ" | "SLTZ" | "SGTZ", _) => {
            return Err(format!("{mn} expects a destination and one operand"));
        }
        ("J" | "JR" | "CALL" | "TAIL", _) => return Err(format!("{mn} expects one target")),
        ("BEQZ" | "BNEZ" | "BLTZ" | "BGEZ" | "BLEZ" | "BGTZ", _) => {
            return Err(format!("{mn} expects a register and a target"));
        }
        ("BLE" | "BGT" | "BLEU" | "BGTU", _) => {
            return Err(format!("{mn} expects two registers and a target"));
        }
        ("RET" | "NOP", _) => return Err(format!("{mn} takes no operands")),
        _ => format!("{mn} {rest}").trim_end().to_string(),
    };
    Ok(vec![inst])
}

fn valid_name(s: &str) -> bool {
    !s.is_empty()
        && !s.as_bytes()[0].is_ascii_digit()
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"_.$".contains(&b))
}
pub fn assemble(source: &str) -> Result<Vec<Instruction>, String> {
    Ok(build(source, 16 * 1024 * 1024)?.code)
}

// Pass one lays out both address spaces and expands pseudo-instructions.
// Expressions that reference a later label are resolved only after layout.
#[derive(Default)]
struct Layout<'a> {
    section: Section,
    labels: Labels,
    pending: Vec<(usize, String)>,
    data: data::Data<'a>,
}
impl<'a> Layout<'a> {
    fn parse(&mut self, raw: &'a str, line: usize, size: usize) -> Result<(), String> {
        let mut s = raw[..scan(raw, '#')?.unwrap_or(raw.len())].trim();
        while let Some(i) = scan(s, ':')? {
            let name = s[..i].trim();
            if !valid_name(name) {
                return Err(format!("Invalid label '{name}'"));
            }
            let addr = if self.section == Section::Text {
                self.pending.len() * 4
            } else {
                self.data.bytes.len()
            };
            if self
                .labels
                .insert(name.into(), (self.section, addr as u32))
                .is_some()
            {
                return Err(format!("Duplicate label '{name}'"));
            }
            s = s[i + 1..].trim();
        }
        if s.is_empty() {
            return Ok(());
        }
        let (name, rest) = split(s);
        let name = name.to_ascii_uppercase();
        match name.as_str() {
            ".TEXT" | ".DATA" | ".RODATA" | ".BSS" | ".SECTION" => {
                let target = if name == ".SECTION" {
                    rest.to_ascii_uppercase()
                } else if rest.is_empty() {
                    name
                } else {
                    return Err("Unexpected section operands".into());
                };
                self.section = match target.as_str() {
                    ".TEXT" => Section::Text,
                    ".DATA" | ".RODATA" | ".BSS" => Section::Data,
                    _ => return Err(format!("Unsupported section '{target}'")),
                };
            }
            ".GLOBL" | ".GLOBAL" if valid_name(rest) => (),
            directive if directive.starts_with('.') => {
                if self.section == Section::Text {
                    return Err(format!(
                        "Unexpected directive {directive} in .text. Put data in .data"
                    ));
                }
                self.data.emit(directive, rest, line, size)?;
            }
            mn => {
                if self.section != Section::Text {
                    return Err("Switch to .text before writing instructions".into());
                }
                for expanded in expand(mn, rest)? {
                    self.pending.push((line, expanded));
                }
            }
        }
        Ok(())
    }
}

pub(crate) fn build(source: &str, size: usize) -> Result<Image, String> {
    let mut layout = Layout::default();
    for (index, raw) in source.lines().enumerate() {
        let line = index + 1;
        layout
            .parse(raw, line, size)
            .map_err(|e| format!("Line {line}: {e}"))?;
    }
    let Layout {
        data,
        labels,
        pending,
        ..
    } = layout;
    let data = data.finish(&labels)?;
    if pending.is_empty() {
        return Err("No instructions. Add code in .text".into());
    }
    let mut code = Vec::with_capacity(pending.len());
    for (line, text) in pending {
        let pc = (code.len() * 4) as u32;
        let word = encode(&text, pc, &labels).map_err(|e| format!("Line {line}: {e}"))?;
        code.push(Instruction {
            line,
            pc,
            word,
            text,
            decoded: decode(word)?,
        });
    }
    Ok(Image { code, data })
}
