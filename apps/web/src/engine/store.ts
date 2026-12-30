import { create } from "zustand";
import { examples } from "./examples";
import {pipelineRoutes,routes,type Route} from "./flow";
import type { PipelineOptions,Frame,Request, Reply, Trace, Row, Status } from "./types";

type Snapshot=Frame&{writes:number[];lastStore?:number};
type State = {
  pipeline:PipelineOptions;
  frames:Snapshot[];
  cursor:number;
  source: string;
  example: keyof typeof examples;
  size: number;
  hz: number;
  breaks: number[];
  status: Status;
  error: string;
  listing: Row[];
  events: Trace[];
  preview?: Trace;
  regs: number[];
  ram: Uint8Array;
  pc: number;
  cycle: number;
  writes: number[];
  lastStore?: number;
  backend: string;
  labels: boolean;
  signals: boolean;
  values: boolean;
  exploded: boolean;
  spacing: number;
  cinematic: boolean;
  selected: string;
};
const clear = (size: number) => ({
  regs: Array<number>(32).fill(0),
  ram: new Uint8Array(size),
  pc: 0,
  frames:[],cursor:0,
  cycle: 0,
  events: [],
  listing: [],
  preview: undefined,
  error: "",
  writes: [],
  lastStore: undefined,
});
export const useSim = create<State>(() => ({
  ...clear(4096),
  pipeline:{enabled:false,forwarding:true,detection:true,prediction:true},
  status: "Loading",
  size: 4096,
  example: "Addition & Memory",
  source: examples["Addition & Memory"].source,
  hz: 1,
  breaks: [],
  backend: "Initializing",
  labels: true,
  signals: true,
  values: true,
  exploded: false,
  spacing: 1,
  cinematic: false,
  selected: "",
}));
export const set = useSim.setState,
  get = useSim.getState;
// Ignore late batches from a program that was just reset or replaced.
let epoch = 0;
const worker = new Worker(new URL("./cpu.worker.ts", import.meta.url), {
  type: "module",
});
function post(message: Request) {
  worker.postMessage(message);
}
export const packets:Route[][]=[];
export function changePipeline(options:Partial<PipelineOptions>){
  set({pipeline:{...get().pipeline,...options}});
  compile();
}
export function rewind(count=1){
  const s=get();
  if(count<1||!s.pipeline.enabled||!s.cycle||s.status==="Running"||s.status==="Loading")return;
  set({status:"Loading"});
  post({action:"back",count});
}
function focus(f:Frame){
  return f.fault?f.pc:f.next_ex??f.ex?.pc??f.pc;
}
export function configure(next: Partial<Pick<State, "hz" | "breaks">>) {
  set(next);
  post({ action: "configure", hz: get().hz, breaks: get().breaks });
}
export function compile() {
  const { size, source,pipeline } = get();
  packets.length = 0;
  set({ ...clear(size), status: "Loading" });
  post({ action: "compile", size, source,pipeline, epoch: ++epoch });
}
export function edit(source: string) {
  if (source === get().source) return;
  post({ action: "pause" });
  packets.length = 0;
  set({ ...clear(get().size), source, status: "Edited" });
}
export function command(action: "run" | "pause" | "step" | "retire") {
  const state = get();
  if (action === "pause") {
    post({ action });
    return;
  }
  if (state.status === "Loading" || state.status === "Running") return;
  if (
    !state.listing.length ||
    state.status === "Halted" ||
    state.status === "Error"
  )
    compile();
  post({ action });
}
worker.onerror = (e) =>
  set({ status: "Error", error: e.message || "Worker initialization failed" });
worker.onmessage = ({ data }: MessageEvent<Reply & { epoch: number }>) => {
  const state = get();
  if (data.epoch !== epoch || state.status === "Edited") return;
  const { status, listing, preview, error = "", events = [] } = data;
  if (listing) {
    set({
      ...clear(data.ram!.length),
      ram: data.ram!,
      listing,
      preview,
      status,
    });
    return;
  }
  if(data.rewind!==undefined){
    const frames=state.frames.slice(0,state.frames.length-data.rewind);
    const f=frames.at(-1);
    packets.length=0;
    if(f)packets.push(pipelineRoutes(f,state.listing));
    set({status,error,frames,regs:Array.from(data.regs!),ram:data.ram!,writes:f?.writes??[],lastStore:f?.lastStore,
      cycle:f?.cycle??0,pc:f?.pc??0,cursor:f?focus(f):0,events:frames.flatMap(f=>f.wb?[f.wb]:[])});
    return;
  }
  const cycles=data.frames??[];
  if(!cycles.length&&!events.length){set({status,error});return}
  const regs=state.regs.slice();
  let writes=state.writes,ram=state.ram,lastStore=state.lastStore;
  function apply(wb:Trace|null,mem:Trace|null){
    if(wb&&wb.result!==null&&wb.decoded.rd!==null){
      regs[wb.decoded.rd]=wb.result;
      if(!writes.includes(wb.decoded.rd))writes=[...writes,wb.decoded.rd];
    }
    const m=mem?.memory;
    if(m?.write){
      if(ram===state.ram)ram=ram.slice();
      for(let i=0;i<m.width;i++)ram[m.address+i]=(m.value>>>(8*i))&255;
      lastStore=m.address;
    }
  }
  const frames=state.frames.slice();
  for(const e of events)apply(e,e);
  for(const f of cycles){
    apply(f.wb,f.mem);
    frames.push({...f,writes,lastStore});
    if(f.wb)events.push(f.wb);
  }
  const f=cycles.at(-1);
  const last=events.at(-1);
  const pc=f?.pc??last!.next;
  // The renderer only samples the latest edge, regardless of batch size.
  packets.length=0;
  packets.push(f?pipelineRoutes(f,state.listing):routes(last!));
  set({regs,ram,writes,lastStore,status,error,pc,cursor:f?focus(f):pc,cycle:f?.cycle??last!.cycle,
    frames:frames.slice(-257),events:[...state.events,...events].slice(-256)});
};
compile();
