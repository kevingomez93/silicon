import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { expect, it, beforeAll } from "vitest";
import init, { Machine } from "../../apps/web/src/wasm/silicon";
import { routes, stages } from "../../apps/web/src/engine/flow";
import type { Trace } from "../../apps/web/src/engine/types";
const source = readFileSync("examples/addition.s", "utf8");
beforeAll(async () => {
  await init({
    module_or_path: readFileSync("apps/web/src/wasm/silicon_bg.wasm"),
  });
});
it("matches native events and exposes memory & registers", () => {
  const machine = new Machine(source, 4096);
  const native = execFileSync("cargo", ["run", "-q", "-p", "cpu-core"], {
    encoding: "utf8",
  })
    .trim()
    .split("\n");
  const preview = machine.preview();
  expect(machine.registers()[1]).toBe(0);
  for (let i = 0; i < 6; i++) {
    const event = machine.step();
    if (!i) expect(event).toBe(preview);
    expect(JSON.parse(event)).toEqual(JSON.parse(native[i]));
  }
  expect([...machine.registers().slice(0, 5)]).toEqual([0, 10, 20, 30, 30]);
  expect(machine.memory()[0]).toBe(30);
  expect(() => machine.step()).toThrow();
  machine.free();
});
it("routes only the operations committed by each instruction", () => {
  const machine = new Machine(source, 4096);
  const steps: Trace[] = Array.from({ length: 6 }, () =>
    JSON.parse(machine.step()),
  );
  expect(stages(steps[2])).toEqual([
    "0x00000008",
    "ADD",
    "10 + 20 = 30",
    "Bypass",
    "x3 ← 30",
  ]);
  expect(
    routes(steps[2])
      .filter((r) => r.from === "regs" && r.to === "alu")
      .map((r) => r.value),
  ).toEqual([10, 20]);
  expect(routes(steps[2]).some((r) => r.to === "ram")).toBe(false);
  expect(routes(steps[3])).toContainEqual({
    from: "regs",
    to: "ram",
    stage: 3,
    value: 30,
  });
  expect(routes(steps[3]).some((r) => r.stage === 4 && r.to === "regs")).toBe(
    false,
  );
  expect(routes(steps[4])).toContainEqual({
    from: "ram",
    to: "regs",
    stage: 4,
    value: 30,
  });
  expect(routes(steps[5]).map((r) => r.to)).toEqual(["imem", "decode"]);
  machine.free();
});
it("maps expanded source rows and routes branch decisions, fences and discarded links", () => {
  const machine = new Machine(
    ".data\n.byte -1\n.text\nla t0,0\nlb t1,0(t0)\nfence rw,w\nblt t1,zero,next\nnop\nnext: j end\nnop\nend: ecall",
    64,
  );
  const listing = JSON.parse(machine.listing());
  expect(listing[0].line).toBe(4);
  expect(listing[1].line).toBe(4);
  expect(machine.memory()[0]).toBe(255);
  const steps: Trace[] = Array.from({ length: 7 }, () =>
    JSON.parse(machine.step()),
  );
  for (const event of steps)
    expect(event.decoded).toEqual(listing[event.pc / 4].decoded);
  expect(stages(steps[2])[4]).toBe("x6 ← -1");
  expect(stages(steps[3])[2]).toBe("Memory ordered");
  expect(stages(steps[4])[2]).toBe("Taken");
  expect(routes(steps[4])).toContainEqual({
    from: "alu",
    to: "pc",
    stage: 4,
    value: 24,
  });
  expect(routes(steps[5]).some((r) => r.to === "regs")).toBe(false);
  expect(steps[6].halt).toBe(true);
  machine.free();
});
