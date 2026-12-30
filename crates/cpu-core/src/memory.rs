pub struct Ram(Vec<u8>);
impl Ram {
    pub fn new(size: usize) -> Result<Self, String> {
        if !(4..=16 * 1024 * 1024).contains(&size) || !size.is_multiple_of(4) {
            return Err("RAM must contain 4 bytes to 16 MiB in whole words".into());
        }
        Ok(Self(vec![0; size]))
    }
    pub fn initialize(&mut self, data: &[u8]) {
        self.0[..data.len()].copy_from_slice(data);
    }
    pub fn read(&self, addr: u32, width: u8) -> Result<u32, String> {
        if !addr.is_multiple_of(width as u32) {
            return Err(format!("Misaligned {width}-byte access at 0x{addr:08X}"));
        }
        let src = self
            .0
            .get(addr as usize..)
            .and_then(|s| s.get(..width as usize))
            .ok_or_else(|| format!("Address 0x{addr:08X} outside RAM"))?;
        let mut b = [0; 4];
        b[..src.len()].copy_from_slice(src);
        Ok(u32::from_le_bytes(b))
    }
    pub fn bytes(&self) -> &[u8] {
        &self.0
    }
    pub fn write_checked(&mut self, addr: u32, width: u8, value: u32) {
        self.0[addr as usize..][..width as usize]
            .copy_from_slice(&value.to_le_bytes()[..width as usize]);
    }
}
