import { hex, num, type Frame, type Row, type Trace } from "./types";
export const colors = ["#47dcff", "#b095ff", "#ffac56", "#4de5a1", "#6d9eff"];
export const units = {
  pc: [
    "PC",
    "Program Counter",
    0,
    "Holds the byte address of the instruction to fetch.",
  ],
  imem: [
    "Instruction Memory",
    "Instruction Memory",
    0,
    "Returns the encoded word at the program counter.",
  ],
  decode: [
    "Decoder",
    "Instruction Decoder",
    1,
    "Extracts the opcode, register indices and immediate from the instruction.",
  ],
  regs: [
    "Registers",
    "Register File",
    4,
    "Supplies two operands and accepts a result. Writes to x0 are discarded.",
  ],
  alu: [
    "ALU",
    "Arithmetic Logic Unit",
    2,
    "Computes arithmetic, effective addresses and branch conditions.",
  ],
  ram: [
    "Data Memory",
    "Data Memory",
    3,
    "Stores bytes in little-endian order, separately from the instruction words.",
  ],
} as const;
export type Unit = keyof typeof units;
export type Route = { from: Unit; to: Unit; stage: number; value: number };
export function routes(t: Trace) {
  const r: Route[] = [];
  const path = (from: Unit, to: Unit, stage: number, value: number) =>
    r.push({ from, to, stage, value });
  const d = t.decoded;
  path("pc", "imem", 0, t.pc);
  path("imem", "decode", 0, t.word);
  if (d.rs1 !== null) path("decode", "regs", 1, d.rs1);
  if (d.rs2 !== null) path("decode", "regs", 1, d.rs2);
  if (d.rs1 !== null) path("regs", "alu", 2, t.a);
  if (d.rs2 !== null && !t.memory) path("regs", "alu", 2, t.b);
  if (d.imm !== null) path("decode", "alu", 2, d.imm);
  if (d.op === "AUIPC" || d.op === "JAL" || d.op.startsWith("B"))
    path("pc", "alu", 2, t.pc);
  if (t.memory) {
    path("alu", "ram", 3, t.memory.address);
    if (t.memory.write) path("regs", "ram", 3, t.memory.value);
  }
  if (t.result !== null)
    path(
      t.memory ? "ram" : d.op.startsWith("J") ? "pc" : "alu",
      "regs",
      4,
      t.result,
    );
  if (!t.halt)
    path(
      d.op.startsWith("J") || d.op.startsWith("B") ? "alu" : "pc",
      "pc",
      4,
      t.next,
    );
  return r;
}
export function stages(t: Trace) {
  const { decoded: d, a, b, alu, memory: m, result } = t;
  const op = d.op;
  const operators: Record<string, string> = {
    ADD: "+",
    SUB: "−",
    AND: "&",
    OR: "|",
    XOR: "^",
    SLL: "<<",
    SRL: ">>>",
    SRA: ">>",
    SLT: "<",
    SLTU: "<u",
  };
  const sign = operators[op.replace(/I(U?)$/, "$1")];
  let execute = t.halt ? "Halt" : alu === null ? "Bypass" : num(alu);
  if (sign) {
    const unsigned = ["SLTU", "SLTIU", "SRL", "SRLI"].includes(op);
    const shift = ["SLL", "SRL", "SRA", "SLLI", "SRLI", "SRAI"].includes(op);
    execute =
      (unsigned ? a : num(a)) +
      " " +
      sign +
      " " +
      (shift ? b & 31 : unsigned ? b : num(b)) +
      " = " +
      num(alu!);
  }
  if (m) execute = num(a) + " + " + d.imm + " = " + m.address;
  if (op === "FENCE") execute = "Memory ordered";
  if (op.startsWith("B")) execute = alu ? "Taken" : "Not taken";
  if (op.startsWith("J")) execute = "PC ← " + hex(t.next, 4);
  return [
    hex(t.pc),
    op,
    execute,
    m
      ? (m.write ? "Store " : "Load ") + m.value + " @ " + hex(m.address, 2)
      : "Bypass",
    result === null ? "—" : "x" + d.rd + " ← " + num(result),
  ];
}
export function pipelineRoutes(frame: Frame, listing: Row[]) {
  const r: Route[] = [];
  const path = (from: Unit, to: Unit, stage: number, value: number) =>
    r.push({ from, to, stage, value });
  const fetch = frame.slots[0];
  if (fetch) {
    path("pc", "imem", 0, fetch.pc);
    const row = listing[fetch.pc / 4];
    if (row) path("imem", "decode", 0, row.word);
  }
  const decoded = frame.slots[1] && listing[frame.slots[1].pc / 4]?.decoded;
  if (decoded) {
    if (decoded.rs1 !== null) path("decode", "regs", 1, decoded.rs1);
    if (decoded.rs2 !== null) path("decode", "regs", 1, decoded.rs2);
  }
  if (frame.ex)
    r.push(...routes(frame.ex).filter((route) => route.stage === 2));
  if (frame.mem)
    r.push(...routes(frame.mem).filter((route) => route.stage === 3));
  if (frame.wb)
    r.push(...routes(frame.wb).filter((route) => route.stage === 4));
  return r;
}
