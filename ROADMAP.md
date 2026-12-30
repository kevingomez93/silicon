# SILICON milestones

Work in order. Release gate for the first slice is the six-instruction acceptance program in both the CLI and an interactive browser.

- [x] 0 · Foundation — Rust workspace, pnpm, Vite, TypeScript, wasm-pack. Verify native and WASM builds.
- [x] 1 · CPU — single-cycle subset, assembler, events, CLI, correctness tests.
- [x] 2 · Interactive simulator — worker, Monaco, clock and inspectors, procedural WebGPU scene with WebGL fallback. Test against the native trace.
- [x] 3 · Blender — reproducible bpy and GLB assets with shared component IDs and exploded layers.
- [x] 4 · RV32I — 40 base instructions, two-pass assembly with data, machine-code inspection, 18 guided programs and independent reference checks.
- 5 · Pipeline — latches, interlocks, forwarding, branch prediction, reversible history.
- 6 · Cache — deterministic hierarchy and simulated latency.
- 7 · GPU — compute effects, camera modes, measured profiling and adaptive quality.
- 8 · Logic — bit-level adders, gates and simplified switching.
- 9 · ATLAS — optional bilingual local assistant with validated tools.
- 10 · Release — performance, accessibility, expanded testing and cross-browser validation.

## Phase 2 verification

The native CLI and Chrome both halt at cycle 6 with x0–x4 equal to 0, 10, 20, 30, 30 and data word 0 equal to 30. The production build passed six browser tests, including a WebGL 2 fallback test, plus ten native Rust tests and two WASM integration tests. The [screenshot](docs/simulator.png) captures cycle 3. No frame-rate benchmark was taken.

Blender and Spike were not installed during this milestone. The procedural die was the default in Phase 2.

## Phase 3 verification

The default viewer now loads the Blender GLB. The procedural model remains available as a fallback. Rebuilt the model with Blender 4.5.18 LTS, reopened its native project, checked seven packed textures, and rendered the scene with Cycles. Compared the browser views of the assembled and separated layers. The final production suite passed 10 Rust tests, three Vitest checks and eight Playwright tests in Chrome, including WebGL 2, a missing GLB, picking, cinematic execution and the original acceptance program. No FPS target has been verified.

## Phase 4 verification

The production build passed 17 native Rust tests, five Vitest tests and ten Playwright tests in Chrome. All 18 catalog programs reached their expected results in the native simulator and browser. Tests covered source breakpoints, preloaded RAM, the [instruction inspector](docs/instruction-inspector.png), cinematic execution, picking, camera controls and the WebGL fallback.

Spike was unavailable. The optional [reference test](tests/reference.py) compared 192 executed words across all 40 base instructions with LLVM. Unicorn matched PC, register state and accessed memory for the 190 steps outside ECALL and EBREAK. The two halt instructions follow the documented local convention. These checks do not certify formal ISA conformance.

Phase 5 will introduce pipeline timing, interlocks, forwarding and branch prediction. The current lessons show dependencies and control flow using the single-cycle machine. Cache timing belongs to Phase 6.
