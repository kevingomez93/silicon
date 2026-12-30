# SILICON

Explore a single-cycle RV32I teaching processor in your browser. The Rust core runs in a Web Worker through WebAssembly. After installing the dependencies, simulation, editing, fonts and rendering stay local.

![SILICON showing the third instruction of Addition & Memory](docs/simulator.png)

## Start locally

The tested setup uses macOS on Apple Silicon, Rust 1.94, Node 24, pnpm 12 and Chrome. Run these commands from the repository root.

```sh
rustup target add wasm32-unknown-unknown
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:5173](http://localhost:5173/) or the address printed by Vite. The workspace supplies wasm-pack. The first build needs network access for dependencies and the wasm-bindgen tool. Chrome with WebGPU or WebGL 2 is recommended. No Blender or AI service is needed.

## Try the default program

1. Press **Step** three times. The editor arrow and PC move to the next instruction. The flow below the chip describes the instruction just executed. Before the first step it shows a read-only preview.
2. Select **ALU**. The addition reads 10 and 20 and writes 30 to x3. The component panel shows the transfers in hexadecimal.
3. Press **Run** to reach EBREAK. At cycle 6 the values in x0 through x4 should be 0, 10, 20, 30, 30. Select **Memory** to check that address 0 contains 0x0000001E. Hover the row for little-endian bytes.
4. Open **Event log** to inspect recent operations. **Reset** clears registers and the log, recompiles the current source and restores the initial data image. Run or Step after a halt starts a new run.

## Controls

| Action | Control |
| --- | --- |
| Compile and reset | Compile or ⌘ Enter in Monaco |
| Run or pause | F5 |
| Step one instruction and cycle | F10 |
| Reset | Shift F5 |
| Break before a line executes | Click its gutter or line number. Run again to continue |
| Change pacing | Clock dropdown, 0.1 Hz through 1 kHz or Max |
| Inspect machine words | Switch HEX/BIN or select a row for its fields, expanded instruction and source line |
| Orbit, pan, zoom | Drag, right-drag, scroll |
| Inspect or focus | Click or double-click a module |
| Restore camera or see top view | 3D View menu or fit icon |
| Show package layers, labels, signals or packet values | Layers menu |
| Return from cinematic view | Escape |
| Resize panels | Drag panel boundaries |
| Change data RAM size | Settings, 1 to 64 KiB. This resets execution |

Edits invalidate the previous machine state. Compile explicitly or press Run to compile and execute. Switching examples or restoring the example replaces the editor contents. Copy custom source before switching or refreshing. Breakpoints use line numbers and may need adjusting after edits.

## Examples

Choose a program from the Assembly dropdown. Open **Guide** to see the goal, expected state and a suggested breakpoint. For [Bubble Sort](examples/bubble_sort.s), open **Memory** before running, set the guided breakpoint and select **Run**. Step twice to see the two stores exchange a pair. Select the highlighted machine-code row to [inspect the encoding](docs/instruction-inspector.png).

| Program | Break on line | What to watch |
| --- | --- | --- |
| [Addition & Memory](examples/addition.s) | 6 | Step through ADD, SW and LW. The store changes RAM before x4 receives the same value. |
| [Hello CPU](examples/hello.s) | 5 | LBU reads H as 72. ECALL stops the CPU with the greeting still in memory. |
| [Subtraction](examples/subtraction.s) | 3 | SUB writes 0xFFFFFFF9. Compare the signed decimal and hexadecimal columns. |
| [Repeated Addition](examples/multiply.s) | 7 | Each ADD increases x3 by six. The fourth decrement makes the branch fall through. |
| [Fibonacci Sequence](examples/fibonacci.s) | 7 | Watch t1 hold the new term while the two moves advance a0 and a1. |
| [Factorial](examples/factorial.s) | 4 | Each visit to MV saves a partial product before the accumulator resets. |
| [Array Sum](examples/array_sum.s) | 8 | LW reads addresses 0, 4, 8, 12 and 16. The pointer moves four bytes per word. |
| [Bubble Sort](examples/bubble_sort.s) | 12 | When the left value is larger, two stores swap the pair. Each pass leaves the largest remaining value on the right. |
| [Linear Search](examples/linear_search.s) | 10 | BEQ skips the remaining items on a match. Change the key to 99 to return −1. |
| [Binary Search](examples/binary_search.s) | 11 | SRLI computes the midpoint. SLLI multiplies its index by four to form a byte offset. |
| [Function Calls](examples/call.s) | 3 | JAL saves PC + 4 in ra. RET jumps back to the store and discards its own link. |
| [Stack Operations](examples/stack.s) | 8 | The first load recovers the last value pushed. Each pop advances sp by one 16-byte frame. |
| [Recursion](examples/recursion.s) | 13 | After the base case, each return restores its own ra and adds one saved argument. |
| [Branch Prediction](examples/branch.s) | 5 | BEQZ alternates taken and fall-through. BNEZ is taken seven times, then falls through. This core shows actual decisions only. |
| [Data Hazard](examples/data_hazard.s) | 3 | SUB needs the preceding ADD result. A pipeline might forward it. Here ADD has already committed. |
| [Load-Use Hazard](examples/load_use.s) | 4 | LW must obtain 21 from RAM before ADD can double it. The single-cycle core commits the load first. |
| [Cache Locality](examples/locality.s) | 10 | The four loads share one aligned 16-byte block. The second pass reuses it. Follow addresses in the trace. |
| [Cache Conflict](examples/conflict.s) | 9 | With 16-byte blocks, addresses 0 and 64 compete for index 0. Observe the alternating addresses in RAM. |

The branch, hazard and cache examples illustrate real control flow, dependencies and address patterns on the single-cycle core. Pipeline timing, predictor statistics and cache hits are future milestones.

## CPU and assembler

The [RV32I specification](https://docs.riscv.org/reference/isa/v20260120/unpriv/rv32.html) is the encoding reference. The core implements the 40 base RV32I instructions in a local teaching environment. Formal ISA conformance has not been established. The assembler accepts case-insensitive mnemonics, x0–x31 or ABI names, case-sensitive labels, signed decimal, hex and binary literals, and comments starting with #, ; or //. Use commas between operands. Loads, stores and JALR use offset(base). Numeric branch and JAL offsets are PC-relative byte displacements.

| Group | Accepted mnemonics |
| --- | --- |
| Arithmetic, logic and comparisons | ADD SUB ADDI AND OR XOR ANDI ORI XORI SLT SLTU SLTI SLTIU |
| Shifts | SLL SRL SRA SLLI SRLI SRAI |
| Data | LW LH LB LHU LBU SW SH SB |
| Control | BEQ BNE BLT BGE BLTU BGEU JAL JALR |
| Upper immediate | LUI AUIPC |
| System | EBREAK ECALL FENCE |
| Pseudo-instructions | LI LA MV NOP J JR RET CALL TAIL NEG NOT SEQZ SNEZ SLTZ SGTZ |
| Branch aliases | BEQZ BNEZ BLTZ BGEZ BGTZ BLEZ BGT BLE BGTU BLEU |

**Constants and addresses.** LI accepts values from −2147483648 through 4294967295 and emits one or two instructions. LA uses LUI and ADDI for absolute addresses. The assembler supports %hi(symbol) and %lo(symbol) with signed low-part rounding. CALL and TAIL use JAL range. JAL defaults to ra with one operand. JALR accepts a single source register, rd and offset(base), or rd, rs1 and an immediate. Every emitted instruction has its own PC and cycle. A source breakpoint stops before the first word of the expansion.

**Data.** The default section is .text. Switch to .data for initial RAM contents and back to .text for instructions. Each address space begins at zero. .section also accepts .text, .data, .rodata or .bss. All data sections share writable RAM. .globl and .global are accepted as annotations. Execution starts at PC 0. No linker is required.

| Directive | Meaning |
| --- | --- |
| .byte, .half, .word | Comma-separated signed or unsigned values or labels, in little-endian order. .2byte and .4byte are aliases |
| .ascii | UTF-8 string bytes |
| .asciz, .asciiz, .string | Append a zero byte to each string |
| .zero, .space | Reserve a byte count filled with zeros |
| .align n, .balign n | Pad to a multiple of 2ⁿ bytes or n bytes respectively |

**Environment.** Uninitialized bytes are zero. Misaligned and out-of-bounds RAM accesses fault before commit, including loads to x0. Taken targets must be four-byte aligned. ECALL and EBREAK each retire one final simulator cycle and hold the PC. No OS services, privileged instructions or extension packages are loaded. FENCE, FENCE.TSO and FENCE with explicit predecessor and successor sets such as `fence rw, w` advance the PC. Memory operations already complete in order on this core. End programs explicitly with EBREAK or ECALL.

## Build and test

```sh
pnpm cli examples/addition.s
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
pnpm build:wasm
pnpm test
pnpm build
pnpm test:e2e
```

The CLI prints JSON events followed by a final state summary. The Rust tests require no GPU or browser. Vitest compares WASM events with native execution and checks signal mapping. Playwright builds the app, serves it on port 4193 and uses installed Google Chrome, including a case with the WebGPU API hidden. The production files are in apps/web/dist and require an HTTP server. Monaco and Three.js load in separate, relatively large chunks.

For an optional independent check, put LLVM's llvm-mc and llvm-objcopy on PATH and run the following from the project root. The test uses temporary files, a fixed seed and Unicorn's RV32 engine. It compares instruction encodings with LLVM, then checks PC, registers and accessed memory after each ordinary instruction. The two local halts have separate assertions.

```sh
uv run --with unicorn==2.1.4 python tests/reference.py
```

See the [architecture notes](docs/architecture.md) and [roadmap](ROADMAP.md) for design choices and scope.

## Blender assets and cinematic mode

Use the expand button at the upper right of the 3D view to switch to **Cinematic mode**. Labels hide automatically and return on exit. Use **Layers** to bring them back during the shot. Double-click a component to focus on it. **F10** and **F5** still step and run the simulation. Press **Escape** to return to the workspace.

**Layers → Exploded view** reveals a spacing slider for separating the package, interposer and functional blocks. **3D View → Top view** looks straight down at the routing. The fit button restores the perspective camera.

[Browser cinematic view](docs/cinematic.png) · [Exploded view](docs/exploded.png) · [Native Cycles render](docs/blender-render.png)

The [GLB](apps/web/public/models/silicon.glb) is included. You only need Blender for editing the [native project](blender/models/silicon.blend) or generating assets. Open the native file in Blender and press F12 to render the configured scene.

```sh
# Refresh the seven PNG maps after changing the layout or texture code.
# This uses installed Google Chrome in headless mode.
pnpm bake:materials

# Rebuild the GLB and editable project from the PNGs and Python source.
pnpm generate:assets
```

The second command runs Blender in the background. It tries the BLENDER environment variable, user and system Applications folders, then the blender executable on PATH. The tested version is Blender 4.5.18 LTS. Both commands replace generated files. Save manual edits under a new name or incorporate them in the source before rebuilding. No graphics service is needed.
