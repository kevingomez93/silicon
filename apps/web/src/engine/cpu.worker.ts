import init, { Machine, FiveStage } from "../wasm/silicon";
import type { Request, Reply, Trace, Row, Frame } from "./types";

const loaded = init();
let epoch = 0;
let cpu: Machine | FiveStage | undefined;
let running = false,timer = 0,hz = 1;
let listing: Row[] = [],breaks: number[] = [];
// In pipeline mode break only as a valid ID/EX entry is about to execute.
// Fetch and decode may still be on a path that will be squashed.
let breakpointPC:number|null=0;
let skip=false;
const previousPCs:(number|null)[]=[];
function send(message: Reply) {
  self.postMessage({ ...message, epoch });
}
function stop() {
  running = false;
  clearTimeout(timer);
}
function tick(retire=false) {
  if(!cpu)return;
  const events: Trace[] = [], frames:Frame[]=[];
  function finish(status:Reply["status"],error?:string){
    stop();
    send({status,events,frames,error});
  }
  try {
    // A retirement step is bounded by the five stages plus interlocks.
    const count = running ? hz===0?256:Math.max(1,Math.floor(hz/50)):retire?16:1;
    for (let i = 0; i < count; i++) {
      const index=breakpointPC===null?-1:breakpointPC/4;
      const row=listing[index];
      if (running && !skip && row && row.line!==listing[index-1]?.line && breaks.includes(row.line)){
        skip=true;
        return finish("Breakpoint");
      }
      skip=false;
      if(cpu instanceof FiveStage){
        const frame:Frame=JSON.parse(cpu.tick());
        previousPCs.push(breakpointPC);
        if(previousPCs.length>256)previousPCs.shift();
        frames.push(frame);
        breakpointPC=frame.next_ex;
        if(frame.fault)return finish("Error",frame.fault);
        if(frame.wb?.halt)return finish("Halted");
        if(retire && frame.wb)break;
      }else{
        const trace:Trace=JSON.parse(cpu.step());
        events.push(trace);
        breakpointPC=trace.next;
        if(trace.halt)return finish("Halted");
        if(retire)break;
      }
    }
    send({status:running?"Running":"Paused",events,frames});
    if(running)timer=self.setTimeout(()=>tick(),hz===0?16:count*1000/hz);
  } catch(e){finish("Error",String(e))}
}
self.onmessage=async({data}:MessageEvent<Request>)=>{
  try{
    await loaded;
    switch(data.action){
      case "compile":{
        epoch=data.epoch;
        stop();
        cpu?.free();
        cpu=undefined;
        previousPCs.length=0;
        skip=false;
        const opts=data.pipeline;
        breakpointPC=opts.enabled?null:0;
        const machine=new Machine(data.source,data.size);
        listing=JSON.parse(machine.listing());
        let preview:Trace|undefined;
        if(!opts.enabled){
          try{preview=JSON.parse(machine.preview())}catch{/* faults surface on step */}
        }
        cpu=opts.enabled?machine.pipeline(opts.forwarding,opts.detection,opts.prediction):machine;
        send({status:"Ready",listing,preview,ram:cpu.memory()});
        break;
      }
      case "configure":
        hz=data.hz;breaks=data.breaks;
        if(running){
          clearTimeout(timer);
          timer=self.setTimeout(()=>tick(),1000/(hz||60));
        }
        break;
      case "pause":
        if(running){stop();send({status:"Paused"})}
        break;
      case "run":
        if(cpu&&!running){running=true;tick()}
        break;
      case "step":case "retire":
        if(cpu&&!running)tick(data.action==="retire");
        break;
      case "back":
        if(cpu instanceof FiveStage && !running){
          const count=Math.min(data.count,previousPCs.length);
          for(let i=0;i<count;i++){
            cpu.back();
            breakpointPC=previousPCs.pop()??null;
          }
          skip=false;
          send({status:"Paused",rewind:count,regs:cpu.registers(),ram:cpu.memory()});
        }
        break;
    }
  }catch(e){stop();send({status:"Error",error:String(e)})}
};
