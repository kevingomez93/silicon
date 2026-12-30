import { createRoot } from "react-dom/client";
import { useState, useEffect } from "react";
import {
  Play,
  Pause,
  StepForward,
  RotateCcw,
  ChevronDown,
  CircleCheck,
  Clock3,
  Cpu,
  Mouse,
  Move,
  Scroll,
  Settings,
  Activity,
} from "lucide-react";
import "@fontsource-variable/inter/wght.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./style.css";
import { useSim, configure, command, compile, set, get } from "./engine/store";
import { Source, Inspect } from "./ui/Panels";
import { Flow, Viewport } from "./ui/Viewport";
import { Divider, Pop } from "./ui/shared";

function play() {
  command(get().status === "Running" ? "pause" : "run");
}
function Header() {
  const { status, hz, cycle, size } = useSim();
  const running = status === "Running";
  return (
    <header className="flex items-center">
      <div className="brand">
        <img src="/silicon.svg" />
        SILICON
      </div>
      <div className="arch">
        <Pop
          title="Architecture details"
          trigger={
            <>
              RV32I
              <ChevronDown />
            </>
          }
        >
          <strong>RV32I · 40 base instructions</strong>
          <p>
            32-bit integer core · 32 registers · little endian · separate
            instruction and data memory.
          </p>
          <p>
            Each tick commits one instruction. ECALL and EBREAK halt at the
            current PC. FENCE preserves the existing memory order.
          </p>
        </Pop>
        <span>Single-cycle</span>
      </div>
      <div className="controls">
        <button
          className="run"
          onClick={play}
          disabled={status === "Loading"}
          title="Run / Pause (F5)"
        >
          {running ? (
            <>
              <Pause />
              Pause
            </>
          ) : (
            <>
              <Play />
              Run
            </>
          )}
        </button>
        <button
          disabled={running || status === "Loading"}
          onClick={() => command("step")}
          title="Step instruction (F10)"
        >
          <StepForward />
          Step
        </button>
        <button title="Reset CPU (Shift+F5)" onClick={compile}>
          <RotateCcw />
          Reset
        </button>
        <i />
        <div className="select">
          <Clock3 />
          <select
            value={hz}
            aria-label="Clock frequency"
            onChange={(e) => configure({ hz: +e.target.value })}
          >
            {[0.1, 0.5, 1, 2, 5, 10, 100, 1000, 0].map((f) => (
              <option key={f} value={f}>
                {f === 0 ? "Max" : f === 1000 ? "1 kHz" : f + " Hz"}
              </option>
            ))}
          </select>
          <ChevronDown />
        </div>
      </div>
      <div className="status">
        <span className={"dot " + status}>{status}</span>
        <i />
        <span>
          Cycle <b data-testid="cycle">{cycle.toLocaleString("en-US")}</b>
        </span>
        <Pop title="Settings" trigger={<Settings />}>
          <strong>Simulation settings</strong>
          <label>
            RAM size
            <select
              aria-label="RAM size"
              value={size}
              onChange={(e) => {
                set({ size: +e.target.value });
                compile();
              }}
            >
              {[1024, 4096, 16384, 65536].map((v) => (
                <option key={v} value={v}>
                  {v / 1024} KiB
                </option>
              ))}
            </select>
          </label>
          <p>Changing RAM resets execution.</p>
          <strong>Shortcuts</strong>
          <p>
            F5 · Run / pause
            <br />
            F10 · Step
            <br />
            Shift + F5 · Reset
            <br />⌘ + Enter · Compile
            <br />
            Click a line number to toggle a breakpoint.
          </p>
        </Pop>
      </div>
    </header>
  );
}
function App() {
  const status = useSim((s) => s.status);
  const listing = useSim((s) => s.listing);
  const backend = useSim((s) => s.backend);
  const [left, l] = useState(true),
    [right, r] = useState(true),
    [full, f] = useState(false);
  const [lw, width] = useState(0),
    [rw, side] = useState(0);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        f(false);
        set({ selected: "" });
      }
      if (e.key === "F5" || e.key === "F10") {
        e.preventDefault();
        if (e.key === "F10") command("step");
        else if (e.shiftKey) compile();
        else play();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <main>
      {!full && <Header />}
      <div className="workspace flex flex-1 min-h-0">
        {!full && left && (
          <div className="left" style={{ width: lw || undefined }}>
            <Source close={() => l(false)} />
            <Divider
              onMove={(v) =>
                width((n) =>
                  Math.max(
                    250,
                    Math.min(
                      (n || document.querySelector(".left")!.clientWidth) + v,
                      window.innerWidth * 0.38,
                    ),
                  ),
                )
              }
            />
          </div>
        )}
        <div key="middle" className="middle flex flex-col flex-1 min-w-0">
          <Viewport
            full={full}
            left={left}
            right={right}
            toggle={() => f(!full)}
            onLeft={() => l(true)}
            onRight={() => r(true)}
          />
          {!full && <Flow />}
        </div>
        {!full && right && (
          <div className="right" style={{ width: rw || undefined }}>
            <Inspect close={() => r(false)} />
            <Divider
              onMove={(v) =>
                side((n) =>
                  Math.max(
                    265,
                    Math.min(
                      (n || document.querySelector(".right")!.clientWidth) - v,
                      window.innerWidth * 0.38,
                    ),
                  ),
                )
              }
            />
          </div>
        )}
      </div>
      {!full && (
        <footer className="flex items-center">
          <span>
            {listing.length ? (
              <>
                <CircleCheck />
                Compiled
              </>
            ) : (
              status
            )}
          </span>
          {listing.length > 0 && <span>{listing.length} instructions</span>}
          <div className="spacer" />
          <div className="hints">
            <Mouse />
            Drag to orbit
            <Move />
            Right-drag to pan
            <Scroll />
            Scroll to zoom
          </div>
          <div className="spacer" />
          <span>
            <Cpu />
            RV32I
          </span>
          <span>
            <Activity />
            {backend}
          </span>
        </footer>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
