use super::{Labels, bounded, constant, number, operands};

pub(super) fn unescape(s: &str, quote: u8) -> Result<Vec<u8>, String> {
    let mut bytes = Vec::new();
    let mut chars = s.bytes();
    while let Some(c) = chars.next() {
        if c == quote {
            return Err("Separate quoted strings with a comma".into());
        }
        if c != b'\\' {
            bytes.push(c);
            continue;
        }
        bytes.push(match chars.next().ok_or("Missing escaped character")? {
            b'n' => b'\n',
            b't' => b'\t',
            b'r' => b'\r',
            b'0' => 0,
            c @ (b'\\' | b'"' | b'\'') => c,
            b'x' => {
                let mut digit = || {
                    chars
                        .next()
                        .and_then(|v| (v as char).to_digit(16))
                        .ok_or("Expected two hex digits after \\x")
                };
                (digit()? * 16 + digit()?) as u8
            }
            _ => return Err("Unknown escape sequence".into()),
        })
    }
    Ok(bytes)
}
#[derive(Default)]
pub(super) struct Data<'a> {
    pub bytes: Vec<u8>,
    // Resolve symbolic values after both text and data addresses are known.
    values: Vec<(usize, usize, usize, &'a str)>,
}
impl<'a> Data<'a> {
    pub fn emit(
        &mut self,
        name: &str,
        rest: &'a str,
        line: usize,
        size: usize,
    ) -> Result<(), String> {
        let args = operands(rest)?;
        if args.is_empty() {
            return Err(format!("{name} needs an operand"));
        }
        let overflow = "Data exceeds configured RAM";
        for arg in &args {
            let start = self.bytes.len();
            let len = match name {
                ".BYTE" | ".HALF" | ".2BYTE" | ".WORD" | ".4BYTE" => {
                    let width = match name {
                        ".BYTE" => 1,
                        ".HALF" | ".2BYTE" => 2,
                        _ => 4,
                    };
                    self.values.push((line, start, width, arg));
                    width
                }
                ".ASCII" | ".ASCIZ" | ".ASCIIZ" | ".STRING" => {
                    let s = arg
                        .strip_prefix('"')
                        .and_then(|v| v.strip_suffix('"'))
                        .ok_or("Expected a double-quoted string")?;
                    let mut bytes = unescape(s, b'"')?;
                    if name != ".ASCII" {
                        bytes.push(0)
                    }
                    if bytes.len() > size - start {
                        return Err(overflow.into());
                    }
                    self.bytes.extend(bytes);
                    continue;
                }
                ".SPACE" | ".ZERO" | ".ALIGN" | ".BALIGN" if args.len() == 1 => {
                    let n = number(arg)?;
                    match name {
                        ".ALIGN" => start.next_multiple_of(1 << bounded(n, 0, 24)?) - start,
                        ".BALIGN" => {
                            start.next_multiple_of(bounded(n, 1, 1 << 24)? as usize) - start
                        }
                        _ => bounded(n, 0, size as i64)? as usize,
                    }
                }
                _ => return Err(format!("Unknown directive or invalid operands for {name}")),
            };
            if len > size - start {
                return Err(overflow.into());
            }
            self.bytes.resize(start + len, 0);
        }
        Ok(())
    }
    pub fn finish(mut self, labels: &Labels) -> Result<Vec<u8>, String> {
        for (line, start, width, expr) in self.values {
            let sign = 1_i64 << (width * 8 - 1);
            let value = constant(expr, labels)
                .and_then(|v| bounded(v, -sign, 2 * sign - 1))
                .map_err(|e| format!("Line {line}: {e}"))?;
            self.bytes[start..start + width].copy_from_slice(&value.to_le_bytes()[..width]);
        }
        Ok(self.bytes)
    }
}
