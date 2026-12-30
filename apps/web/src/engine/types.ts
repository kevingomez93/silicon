export type Row = {
  pc: number;
  line: number;
  word: number;
  text: string;
  decoded: Trace["decoded"];
};
export type Trace = {
  cycle: number;
  pc: number;
  next: number;
  word: number;
  halt: boolean;
  decoded: {
    op: string;
    rs1: number | null;
    rs2: number | null;
    rd: number | null;
    imm: number | null;
  };
  a: number;
  b: number;
  alu: number | null;
  result: number | null;
  memory: null | {
    address: number;
    width: number;
    value: number;
    write: boolean;
  };
};
export type PipelineOptions={enabled:boolean; forwarding:boolean; detection:boolean; prediction:boolean};
export type Slot={id:number;pc:number;predicted:boolean};
export type Frame={
  cycle:number;
  slots:(Slot|null)[];
  ex:Trace|null;mem:Trace|null;wb:Trace|null;
  forwarded:("ExMem"|"MemWb"|null)[];
  hazard:{reg:number;load:boolean}|null;
  stalled:boolean;
  redirect:number|null;
  branch:{predicted:boolean;taken:boolean;before:number;after:number;index:number}|null;
  stats:{retired:number;stalls:number;load_stalls:number;forwards:number;flushes:number;squashed:number;branches:number;misses:number;busy:number};
  pc:number;next_ex:number|null;fault:string|null;
};
export type Request =
  | { action: "compile"; epoch: number; source: string; size: number;pipeline:PipelineOptions }
  | { action:"back";count:number }
  | { action: "run" | "pause" | "step" | "retire" }
  | { action: "configure"; hz: number; breaks: number[] };
export type Status =
  | "Loading"
  | "Ready"
  | "Running"
  | "Paused"
  | "Halted"
  | "Error"
  | "Edited"
  | "Breakpoint";
export type Reply = {
  status: Status;
  error?: string;
  events?: Trace[];
  frames?:Frame[];
  rewind?:number;
  regs?:Uint32Array;
  listing?: Row[];
  preview?: Trace;
  ram?: Uint8Array;
};
export const hex = (v: number, n = 8) =>
  "0x" + (v >>> 0).toString(16).toUpperCase().padStart(n, "0");
export const abi =
  "zero ra sp gp tp t0 t1 t2 s0 s1 a0 a1 a2 a3 a4 a5 a6 a7 s2 s3 s4 s5 s6 s7 s8 s9 s10 s11 t3 t4 t5 t6".split(
    " ",
  );
export const num = (v: number) => String(v | 0);
