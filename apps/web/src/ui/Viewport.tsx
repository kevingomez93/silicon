import { useState, useEffect, useRef } from "react";
import {
  Box,
  ChevronDown,
  Maximize,
  Minimize,
  Minus,
  Plus,
  Scan,
  Layers,
  PanelLeftOpen,
  PanelRightOpen,
  Rotate3D,
  Axis3D,
  ArrowRightLeft,
  Cpu,
  Database,
  FileInput,
  FileOutput,
  ChevronRight,
  Waypoints,
  List,
  ChevronUp,
  X,
  Focus,
} from "lucide-react";
import { get, set, useSim } from "../engine/store";
import { colors, stages, units, type Unit, routes } from "../engine/flow";
import { hex } from "../engine/types";
import type { start, CameraAction } from "../scene/renderer";
import { Divider, IconButton, Pop } from "./shared";

type Props = {
  full: boolean;
  toggle: () => void;
  left: boolean;
  right: boolean;
  onLeft: () => void;
  onRight: () => void;
};
export function Viewport({
  full,
  toggle,
  left,
  right,
  onLeft,
  onRight,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<Awaited<ReturnType<typeof start>> | null>(null);
  const [zoom, display] = useState(100);
  const {
    selected,
    labels,
    signals,
    values,
    exploded,
    spacing,
    backend,
    events,
    preview,
  } = useSim();
  const unit = units[selected as Unit];
  const trace = events.at(-1) ?? preview;
  const data = trace
    ? routes(trace).filter((r) => r.from === selected || r.to === selected)
    : [];
  useEffect(() => {
    let disposed = false;
    import("../scene/renderer")
      .then(async ({ start }) => {
        if (disposed) return;
        const e = await start(host.current!, display);
        if (disposed) e.dispose();
        else engine.current = e;
      })
      .catch((err) => {
        console.error(err);
        set({ backend: "GPU unavailable" });
      });
    return () => {
      disposed = true;
      engine.current?.dispose();
    };
  }, []);
  useEffect(() => {
    if (!full) return;
    const previous = get().labels;
    set({ cinematic: true, labels: false });
    return () => set({ cinematic: false, labels: previous });
  }, [full]);
  function cam(action: CameraAction) {
    engine.current?.action(action);
  }
  return (
    <div className={full ? "viewport film" : "viewport"}>
      <div className="stage" ref={host}>
        {(Object.keys(units) as Unit[]).map((id) => (
          <button
            data-unit={id}
            key={id}
            className="label"
            style={{ "--color": colors[units[id][2]] } as React.CSSProperties}
            onClick={() => set({ selected: id })}
            onDoubleClick={() => cam("focus")}
          >
            {units[id][0]}
          </button>
        ))}
      </div>
      {["Initializing", "GPU unavailable"].includes(backend) && (
        <div className="loading">
          {backend === "Initializing"
            ? "Initializing processor…"
            : "WebGPU or WebGL 2 required for 3D"}
        </div>
      )}
      <div className="viewheader">
        {!left && !full && (
          <IconButton title="Show editor" onClick={onLeft}>
            <PanelLeftOpen />
          </IconButton>
        )}
        <Pop
          title="Camera view"
          trigger={
            <>
              <Box />
              3D View
              <ChevronDown size={14} />
            </>
          }
        >
          <button
            onClick={(e) => {
              cam("home");
              e.currentTarget.closest("details")!.open = false;
            }}
          >
            <Rotate3D />
            Perspective
          </button>
          <button
            onClick={(e) => {
              cam("top");
              e.currentTarget.closest("details")!.open = false;
            }}
          >
            <Axis3D />
            Top view
          </button>
        </Pop>
        <div className="spacer" />
        <Pop
          title="View layers"
          trigger={
            <>
              <Layers />
              Layers
              <ChevronDown size={14} />
            </>
          }
        >
          {[
            ["Labels", labels, () => set({ labels: !labels })],
            ["Signals", signals, () => set({ signals: !signals })],
            ["Packet values", values, () => set({ values: !values })],
            ["Exploded view", exploded, () => set({ exploded: !exploded })],
          ].map(([name, on, fn]) => (
            <button key={String(name)} onClick={fn as () => void}>
              {String(name)}
              <span className={"switch " + (on ? "on" : "")} />
            </button>
          ))}
          {exploded && (
            <label className="spacing">
              Layer spacing
              <input
                aria-label="Layer spacing"
                type="range"
                min={0.25}
                max={1.75}
                step={0.05}
                value={spacing}
                onChange={(e) => set({ spacing: e.target.valueAsNumber })}
              />
            </label>
          )}
        </Pop>
        <IconButton
          title={full ? "Exit cinematic mode" : "Cinematic mode"}
          onClick={toggle}
        >
          {full ? <Minimize /> : <Maximize />}
        </IconButton>
        {!right && !full && (
          <IconButton title="Show inspector" onClick={onRight}>
            <PanelRightOpen />
          </IconButton>
        )}
      </div>
      {unit && (
        <section className="info">
          <h2 style={{ color: colors[unit[2]] }}>
            {unit[1]}
            <IconButton
              title="Close details"
              onClick={() => set({ selected: "" })}
            >
              <X />
            </IconButton>
          </h2>
          <p>{unit[3]}</p>
          <small>
            {events.length ? "Cycle " + trace?.cycle : "Preview"} ·{" "}
            {trace?.decoded.op ?? "No instruction"}
          </small>
          {data.map((r, i) => (
            <div key={i}>
              {r.from === selected
                ? "To " + units[r.to][0]
                : "From " + units[r.from][0]}
              <b>{hex(r.value)}</b>
            </div>
          ))}
          {!data.length && <p>Idle</p>}
          <button onClick={() => cam("focus")}>
            <Focus />
            Focus camera
          </button>
        </section>
      )}
      <div className="camera">
        <IconButton title="Zoom out" onClick={() => cam("out")}>
          <Minus />
        </IconButton>
        <button title="Reset zoom and camera" onClick={() => cam("home")}>
          {zoom}%
        </button>
        <IconButton title="Zoom in" onClick={() => cam("in")}>
          <Plus />
        </IconButton>
        <i />
        <IconButton title="Fit view" onClick={() => cam("home")}>
          <Scan />
        </IconButton>
        <IconButton
          title="Exploded view"
          active={exploded}
          onClick={() => set({ exploded: !exploded })}
        >
          <Layers />
        </IconButton>
      </div>
    </div>
  );
}
const steps = [
  ["Fetch", FileInput],
  ["Decode", Cpu],
  ["Execute", ArrowRightLeft],
  ["Memory", Database],
  ["Write back", FileOutput],
] as const;
export function Flow() {
  const { events, preview, listing, cycle, error } = useSim();
  const [log, show] = useState(false),
    [height, resize] = useState(176),
    [open, expand] = useState(true);
  const trace = events.at(-1) ?? preview;
  const labels = trace ? stages(trace) : [];
  return (
    <section className="flow" style={{ height: open ? height : 43 }}>
      <Divider
        horizontal
        onMove={(v) => {
          expand(true);
          resize((n) =>
            Math.max(145, Math.min(n - v, window.innerHeight * 0.5)),
          );
        }}
      />
      <div className="tabs">
        <button
          className={!log ? "chosen" : ""}
          onClick={() => {
            show(false);
            expand(true);
          }}
        >
          <Waypoints />
          Instruction flow
        </button>
        <button
          className={log ? "chosen" : ""}
          onClick={() => {
            show(true);
            expand(true);
          }}
        >
          <List />
          Event log
        </button>
        <div className="spacer" />
        {trace && !log && (
          <small>
            {cycle ? "Cycle " + cycle : "Preview"}
            <b>{listing[trace.pc / 4]?.text}</b>
          </small>
        )}
        <IconButton
          title={open ? "Collapse flow" : "Show flow"}
          onClick={() => expand(!open)}
        >
          {open ? <ChevronDown /> : <ChevronUp />}
        </IconButton>
      </div>
      {open &&
        (log ? (
          <div className="scroll log">
            {error && <p>{error}</p>}
            {!events.length && <p>Step or run to record events.</p>}
            {events
              .slice()
              .reverse()
              .map((t) => (
                <div key={t.cycle}>
                  <span>#{t.cycle}</span>
                  <span>{hex(t.pc, 4)}</span>
                  <b>{listing[t.pc / 4]?.text}</b>
                  <span>
                    {t.memory ? stages(t)[3] + " · " : ""}
                    {stages(t)[2]}{" "}
                    {t.result !== null ? " → " + stages(t)[4] : ""}
                  </span>
                </div>
              ))}
          </div>
        ) : trace ? (
          <div className="steps">
            {steps.map(([name, Icon], i) => (
              <div
                key={name}
                style={{ "--color": colors[i] } as React.CSSProperties}
              >
                <span>
                  <Icon />
                </span>
                <strong>{name}</strong>
                <code title={labels[i]}>{labels[i]}</code>
                {i < 4 && (
                  <i>
                    <ChevronRight />
                  </i>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p>Compile a valid instruction to see the data path.</p>
        ))}
    </section>
  );
}
