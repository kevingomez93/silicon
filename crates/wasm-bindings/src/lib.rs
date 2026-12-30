use cpu_core::Cpu;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct Machine(Cpu);

#[wasm_bindgen]
impl Machine {
    #[wasm_bindgen(constructor)]
    pub fn new(source: &str, ram_size: usize) -> Result<Machine, String> {
        Cpu::new(source, ram_size).map(Self)
    }
    pub fn listing(&self) -> String {
        serde_json::to_string(self.0.program()).unwrap()
    }
    pub fn preview(&self) -> Result<String, String> {
        Ok(serde_json::to_string(&self.0.preview()?).unwrap())
    }
    pub fn step(&mut self) -> Result<String, String> {
        Ok(serde_json::to_string(&self.0.step()?).unwrap())
    }
    pub fn registers(&self) -> Vec<u32> {
        self.0.regs().to_vec()
    }
    pub fn memory(&self) -> Vec<u8> {
        self.0.memory().to_vec()
    }
}

use cpu_core::pipeline::{Config, Pipeline};

#[wasm_bindgen]
pub struct FiveStage(Pipeline);

#[wasm_bindgen]
impl Machine {
    pub fn pipeline(self, forwarding: bool, detection: bool, prediction: bool) -> FiveStage {
        FiveStage(Pipeline::new(
            self.0,
            Config {
                forwarding,
                detection,
                prediction,
            },
        ))
    }
}
#[wasm_bindgen]
impl FiveStage {
    pub fn tick(&mut self) -> Result<String, String> {
        Ok(serde_json::to_string(&self.0.tick()?).unwrap())
    }
    pub fn back(&mut self) -> Result<(), String> {
        self.0.back()
    }
    pub fn memory(&self) -> Vec<u8> {
        self.0.cpu().memory().to_vec()
    }
    pub fn registers(&self) -> Vec<u32> {
        self.0.cpu().regs().to_vec()
    }
}
