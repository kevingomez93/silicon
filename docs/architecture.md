# Architecture decisions

## 0. Local execution
Use one Rust core shared by a native executable and a thin wasm-bindgen adapter. Keep memory, decoding, assembly and event contracts as separate modules in the same crate while the machine is small. This lets cargo test run without a JS runtime or graphics device. The pnpm workspace builds the WASM package before Vite starts. Bundle fonts, Monaco and its worker locally. No service is needed after installation.

The first slice targets a single-cycle educational machine. A pipeline or caches would change timing semantics and need separate tests before their events can drive the renderer.

## 1. Single-cycle CPU
The assembler emits 32-bit words for all 40 base RV32I instructions. The decoder extracts fields from the word, never from the input text. Encodings and integer semantics follow the [RISC-V unprivileged RV32I chapter](https://docs.riscv.org/reference/isa/v20260120/unpriv/rv32.html). The core uses an explicit local execution environment.

The CPU checks operands, addresses and target alignment before committing a cycle. A side-effect-free preview returns the same event that step will commit. Data RAM is little endian, initialized from source directives over a zero-filled buffer and independent of instruction addresses. Faults stop the host run before any writes. ECALL and EBREAK count one final cycle and halt with PC on the stopping instruction. There is no operating system. All FENCE encodings use the existing sequential memory order. The decoder ignores reserved register fields and the assembler emits zeros for them. Execution beyond the listing faults. The CLI limits runs to one million cycles.

## 2. Browser and graphics

- The worker owns the WASM CPU and clocks it independently of rendering. Each message carries committed events, a status, and a program generation number. The UI rejects stale messages after a recompile. The full listing, decoded fields and initial RAM are transferred on compilation. Zustand applies register and byte writes and retains at most 256 recent events. The renderer samples the latest event from a queue capped at eight.
- Clock settings are requested instruction pacing. Host timers and browser throttling affect wall time. Max runs batches of up to 256 instructions with a yield between batches. Every instruction still goes through breakpoint, fault and termination checks. Fast playback can omit visual packets. No simulated hardware throughput or frame-rate claim is made.
- The five flow labels describe portions of one instruction. There are no concurrent pipeline stages. The preview uses the core's read-only evaluation. During execution the committed state updates immediately, while animations explain the same event over a short interval. A new event supersedes ongoing animation.
- The renderer uses Three.js WebGPURenderer with a WebGL 2 fallback. The die is a schematic floorplan. Rounded package layers, contact instances, patterned surfaces and the TSL edge material are decorative. Projected component labels, glowing packets, line segments and transfer values use the stable IDs in engine/flow.ts. OrbitControls handles navigation and rendering is skipped when the scene is idle.
- The local CLI and WASM adapter share one implementation. Cross-target trace equality tests detect integration bugs but cannot establish ISA compliance. The optional Python reference test compares against LLVM and Unicorn independently of the shared Rust core.

## 3. Blender and the browser

The local [Blender generator](../blender/scripts/generate_cpu.py) builds eight groups. The package carries the substrate, perimeter contacts and landing arrays. The interposer carries the etched redistribution layer, surface-mounted parts and 252 bond wires. The six functional groups use the same IDs as the event router. Their positions and dimensions come from [layout.json](../apps/web/src/scene/layout.json). The generator maps the viewer's horizontal X/Z plane to Blender X/−Y, then exports Y-up glTF. Each material batch is a single mesh per group.

The Blender file packs seven artwork maps, a camera and four area lights. A separate export omits the authoring camera and lights, embeds the same textures, and preserves groups and metadata. The GLB has 63 meshes, 69,454 triangles and a size of 4.87 MiB. The loader validates IDs, positions, surface maps and trim geometry before use. An invalid or unavailable asset triggers the original procedural geometry. Inspect the canvas data-model attribute to distinguish blender and procedural paths.

Perspective projection, ray picking, HTML labels, and signal packets share the same active camera. Top view uses orthographic projection in the standard workspace. The package descends and the six functional components rise around a stationary wiring layer. Packets remain parented to the functional group. The spacing is illustrative. Neither the generated layout nor the decorative traces replicate a commercial processor or a transistor-level netlist.

Studio illumination uses a locally generated HDR environment, area-like reflections, two directional lights and ACES tone mapping. The WebGPU path also uses a filtered shadow map. WebGL 2 uses a lower-resolution panorama and caps pixel density at 1.25 while omitting the shadow map. Cinematic mode adds a depth-based focus pass and restrained highlight bloom. Focus tracks the selected module or the camera target. Camera transitions use elapsed time, and there is no feedback to the CPU clock.

The model is an illustration of the same six components as Phase 2. It introduces no simulated caches, pipeline stages or changes to instruction semantics.

## 4. Assembly, inspection and examples

A layout pass tracks text and data byte offsets separately. Labels record both the section and the offset so direct branches to data can be diagnosed. LI uses the signed low 12 bits and adjusts the upper part for carry. LA always emits two words, keeping forward references independent of label values. A second pass resolves symbols, fills the bounded RAM image and encodes each instruction. The same decoder supplies the listing and the execution events.

The worker checks breakpoints on the first word of each source line. Stepping advances exactly one machine instruction. The inspector displays the physical bit fields and the decoded immediate separately, including split offsets for S, B and J formats. A jump through x0 still redirects the PC but produces no register write or write-back animation.

The source files in examples/ and the shared catalog supply all 18 guides. Native tests check every suggested breakpoint is reached and compare each reported result with the final state. Playwright repeats the result checks through the browser inspectors. The pipeline and cache lessons use only observed branches, operands and RAM addresses.
