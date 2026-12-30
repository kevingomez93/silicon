# Changes

## 0.3.0 · RV32I and guided programs

- Corrected discarded jump links and added FENCE masks and FENCE.TSO.
- Added full-width constants, address materialization, data directives, source-aware diagnostics and breakpoints across pseudo-instruction expansions.
- Added the machine-code field inspector and 14 programs, bringing the guided catalog to 18.
- Added native, WASM and browser regression checks plus optional LLVM and Unicorn comparisons.

## 0.2.0 · Blender integration

- Added a reproducible Blender model, packed textures, a Cycles camera and lighting rig, and a self-contained browser GLB.
- Added perspective and top-down views, three stacked layers with a spacing slider, and cinematic depth of field and bloom.
- Retained procedural fallback geometry, live execution and the six component IDs. Added model validation and browser tests for layer separation, picking and missing assets.

## 0.1.0 · First local simulator

- Added the shared Rust RV32I teaching core, two-pass assembler, little-endian RAM, native CLI, structured events and WASM bindings.
- Added the browser workspace, four assembly programs, execution controls, source breakpoints, register and memory inspectors and a bounded event log.
- Added an interactive schematic die with a WebGL 2 fallback, projected labels, focus and orbit controls, exploded package layers and event-driven signals.
- Added native, WASM and browser regression tests and a local setup guide.
