import { lazy, Suspense, useState, useRef, useEffect } from "react";
import {
  Binary,
  Braces,
  Code2,
  PanelLeftClose,
  PanelRightClose,
  MemoryStick,
  ChevronDown,
  FileCode2,
  Hammer,
  RotateCcw,
  Box,
  Copy,
  Check,
} from "lucide-react";
import { useSim, set, compile, configure } from "../engine/store";
import { hex, abi, num } from "../engine/types";
import { Divider, IconButton } from "./shared";
import { examples } from "../engine/examples";
import { Lesson } from "./Lesson";
import { Encoding } from "./Encoding";
const Editor = lazy(() => import("./Editor"));

export function Source({ close }: { close: () => void }) {
  const { status, listing, cursor:pc, error, example, source } = useSim();
  const [height, resize] = useState(252),
    [binary, toggle] = useState(false),
    [copied, copy] = useState(false);
  const [inspected, inspect] = useState<number>();
  useEffect(() => inspect(undefined), [listing]);
  const machine = useRef<HTMLElement>(null);
  useEffect(() => {
    if (inspected === undefined) return;
    function outside(e: PointerEvent) {
      if (!machine.current?.contains(e.target as Node)) inspect(undefined);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") inspect(undefined);
    }
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", escape);
    };
  }, [inspected]);
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    active.current?.scrollIntoView({ block: "nearest" });
  }, [pc, listing]);
  return (
    <aside className="source pane">
      <h2>
        <Code2 />
        Assembly
        <Lesson />
        <IconButton title="Collapse editor" onClick={close}>
          <PanelLeftClose />
        </IconButton>
      </h2>
      <div className="examples select">
        <FileCode2 />
        <select
          aria-label="Example program"
          value={example}
          onChange={(e) => {
            const key = e.target.value as keyof typeof examples;
            set({ source: examples[key].source, example: key });
            configure({ breaks: [] });
            compile();
          }}
        >
          {Object.keys(examples).map((key) => (
            <option key={key}>{key}</option>
          ))}
        </select>
        <ChevronDown />
      </div>
      <Suspense fallback={<div className="editor" />}>
        <Editor />
      </Suspense>
      {error && <div role="alert">{error}</div>}
      <div className="compile">
        <button onClick={compile} disabled={status === "Loading"}>
          <Hammer />
          Compile<kbd>⌘ ↵</kbd>
        </button>
        <IconButton
          title="Copy source"
          onClick={async () => {
            await navigator.clipboard.writeText(source);
            copy(true);
            setTimeout(() => copy(false), 1500);
          }}
        >
          {copied ? <Check /> : <Copy />}
        </IconButton>
        {source !== examples[example].source && (
          <IconButton
            title="Restore example"
            onClick={() => {
              set({ source: examples[example].source });
              configure({ breaks: [] });
              compile();
            }}
          >
            <RotateCcw />
          </IconButton>
        )}
      </div>
      <section ref={machine} className="machine" style={{ height }}>
        <Divider
          horizontal
          onMove={(v) =>
            resize((h) =>
              Math.max(72, Math.min(h - v, window.innerHeight * 0.48)),
            )
          }
        />
        <h2>
          <Binary />
          Machine code
          <button
            className="tiny"
            onClick={() => toggle(!binary)}
            title="Switch encoding"
          >
            {binary ? "BIN" : "HEX"}
            <ChevronDown />
          </button>
        </h2>
        {inspected !== undefined && listing[inspected] && (
          <Encoding row={listing[inspected]} close={() => inspect(undefined)} />
        )}
        <div className="listing scroll">
          {!listing.length ? (
            <p>Compile to view instructions.</p>
          ) : (
            listing.map((r) => (
              <button
                className={pc === r.pc ? "current" : ""}
                key={r.pc}
                ref={pc === r.pc ? active : null}
                title={r.text + " · " + r.word.toString(2).padStart(32, "0")}
                aria-pressed={inspected === r.pc / 4}
                onClick={() =>
                  inspect(inspected === r.pc / 4 ? undefined : r.pc / 4)
                }
              >
                {!binary && (
                  <>
                    <span>{hex(r.pc, 4)}</span>
                    <b>{hex(r.word)}</b>
                    <em>{r.text.split(/\s/)[0].toUpperCase()}</em>
                  </>
                )}
                {binary && (
                  <b>
                    {r.word
                      .toString(2)
                      .padStart(32, "0")
                      .replace(/(.{8})(?!$)/g, "$1 ")}
                  </b>
                )}
              </button>
            ))
          )}
        </div>
      </section>
    </aside>
  );
}

export function Inspect({ close }: { close: () => void }) {
  const { regs, pc, ram, writes, lastStore, events,pipeline,frames } = useSim();
  const [mem, tab] = useState(false),
    [page, setPage] = useState(0),
    [address, setAddress] = useState(""),
    [changed, filter] = useState(false);
  const current = pipeline.enabled?frames.at(-1)?.wb:events.at(-1),
    view = new DataView(ram.buffer);
  useEffect(() => {
    setPage(0);
    setAddress("");
  }, [ram.length]);
  const goto = (p: number) => {
    setPage(p);
    setAddress(hex(p, 4));
  };
  return (
    <aside className="inspect pane">
      <div className="tabs">
        <button className={!mem ? "chosen" : ""} onClick={() => tab(false)}>
          <Braces />
          Registers
        </button>
        <button className={mem ? "chosen" : ""} onClick={() => tab(true)}>
          <MemoryStick />
          Memory
        </button>
        <IconButton title="Collapse inspector" onClick={close}>
          <PanelRightClose />
        </IconButton>
      </div>
      {mem ? (
        <>
          <div className="pc">
            <Box />
            Data RAM<b>{ram.length / 1024} KiB</b>
          </div>
          <form
            className="address"
            onSubmit={(e) => {
              e.preventDefault();
              if (
                address.trim() &&
                Number.isInteger(Number(address)) &&
                Number(address) >= 0 &&
                Number(address) < ram.length
              )
                goto(Math.floor(Number(address) / 128) * 128);
              else setAddress("");
            }}
          >
            <input
              placeholder="Address · 0x0000"
              aria-label="Memory address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
            <button>Go</button>
          </form>
          <div className="tablehead gridmem">
            <span>Address</span>
            <span>Hex</span>
            <span>Dec</span>
          </div>
          <div className="scroll">
            {Array.from(
              { length: Math.min(32, (ram.length - page) / 4) },
              (_, i) => {
                const addr = i * 4 + page,
                  val = view.getUint32(addr, true);
                return (
                  <div
                    className={
                      "gridmem data " +
                      (lastStore !== undefined && (lastStore & ~3) === addr
                        ? "written"
                        : "")
                    }
                    key={addr}
                    data-testid={"mem-" + addr}
                    title={
                      "Bytes · " +
                      Array.from(ram.slice(addr, addr + 4), (b) =>
                        hex(b, 2),
                      ).join(" ")
                    }
                  >
                    <span>{hex(addr, 4)}</span>
                    <span>{hex(val)}</span>
                    <span>{num(val)}</span>
                  </div>
                );
              },
            )}
          </div>
          <div className="pager">
            <button disabled={!page} onClick={() => goto(page - 128)}>
              Previous
            </button>
            {page / 128 + 1} / {ram.length / 128}
            <button
              disabled={page + 128 >= ram.length}
              onClick={() => goto(page + 128)}
            >
              Next
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="pc">
            <span>PC</span>{pipeline.enabled?"Retired next PC":"Program counter"}<b>{hex(pc)}</b>
          </div>
          <div className="tablehead gridreg">
            <span>Reg</span>
            <span>ABI</span>
            <span>Hex</span>
            <span>Dec</span>
          </div>
          <div className="scroll">
            {regs.map((v, i) =>
              changed && !writes.includes(i) ? null : (
                <div
                  key={i}
                  className={
                    "gridreg data " +
                    (writes.includes(i) ? "written " : "") +
                    (current?.decoded.rd === i && current.result !== null
                      ? "recent"
                      : "")
                  }
                  title={
                    "x" +
                    i +
                    " · " +
                    v.toString(2).padStart(32, "0") +
                    " · unsigned " +
                    v
                  }
                  data-testid={"reg-" + i}
                >
                  <span>x{i}</span>
                  <i>{abi[i]}</i>
                  <span>{hex(v)}</span>
                  <span>{num(v)}</span>
                </div>
              ),
            )}
            {changed && !writes.length && <p>No register writes yet.</p>}
          </div>
          <button
            className="filter"
            aria-pressed={changed}
            onClick={() => filter(!changed)}
          >
            <span className={"switch " + (changed ? "on" : "")} />
            Modified only
          </button>
        </>
      )}
    </aside>
  );
}
