import * as T from "three/webgpu";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { color, float, uv } from "three/tsl";
import { colors, units, type Unit } from "../engine/flow";

import floorplan from "./layout.json";

export const layout = floorplan as Record<
  Unit,
  [number, number, number, number]
>;
export const ids = Object.keys(layout) as Unit[];
export const tint = (id: Unit) => colors[units[id][2]];
type Point = [number, number];
const center = (id: Unit): Point => [layout[id][0], layout[id][1]];
export function path(from: Unit, to: Unit): Point[] {
  const [a, b] = center(from),
    [x, z] = center(to);
  if (from === to)
    return [
      [a, b],
      [a, -3.45],
      [-5.05, -3.45],
      [-5.05, b],
      [x, z],
    ];
  const bend = from === "pc" ? -1.85 : 1.59;
  if (from === "pc" && to === "regs")
    return [
      [a, b],
      [a, -3.42],
      [x, -3.42],
      [x, z],
    ];
  if (from === "imem" && to === "decode")
    return [
      [a, b],
      [-1.85, b],
      [-1.85, z],
      [x, z],
    ];
  if (
    (from === "regs" && to === "alu") ||
    (from === "alu" && to === "regs") ||
    (from === "pc" && to === "alu") ||
    (from === "alu" && to === "pc")
  ) {
    const k = from === "pc" || to === "pc" ? -1.85 : 1.59;
    return [
      [a, b],
      [k, b],
      [k, z],
      [x, z],
    ];
  }
  if (a === x || b === z)
    return [
      [a, b],
      [x, z],
    ];
  return [
    [a, b],
    [bend, b],
    [bend, z],
    [x, z],
  ];
}

function texture(
  width: number,
  depth: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * 160);
  canvas.height = Math.round(depth * 160);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(160, 160);
  ctx.translate(width / 2, depth / 2);
  paint(ctx);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
export function circuit() {
  return texture(10.64, 7.62, (c) => {
    c.fillStyle = "#0a1624";
    c.fillRect(-6, -4, 12, 8);
    const trace = (points: Point[], stroke: string, w: number) => {
      c.strokeStyle = stroke;
      c.lineWidth = w;
      c.beginPath();
      for (const p of points) c.lineTo(...p);
      c.stroke();
    };
    for (let face = 0; face < 4; face++) {
      c.save();
      c.rotate((face * Math.PI) / 2);
      const width = face % 2 ? 3.8 : 5.3,
        edge = face % 2 ? 5.3 : 3.8;
      for (let i = 0; i < width * 36; i++) {
        const x = -width + i / 18,
          y = -edge + 0.17 + (i % 13) * 0.045;
        const offset = (Math.floor(i / 13) % 2 ? 1 : -1) * 0.34;
        trace(
          [
            [x, -edge],
            [x, y],
            [x + offset, y + 0.34],
            [x + offset, y + 1.25],
          ],
          ["#708aa5", "#de9654", "#417eb8", "#60748a"][i % 4],
          0.014,
        );
        c.fillStyle = i % 3 ? "#b49766" : "#90acbd";
        c.fillRect(x + offset - 0.015, y + 0.4, 0.032, 0.032);
      }
      c.restore();
    }
    // Etched fan-out to the land arrays on the redistributed metal layer.
    for (const [x, z, w, h] of Object.values(layout)) {
      c.save();
      c.translate(x, z);
      c.fillStyle = "#07111a";
      c.fillRect(-w / 2, -h / 2, w, h);
      for (let i = 0; i < 4; i++) {
        const u = i % 2 ? h : w,
          v = i % 2 ? w : h;
        for (let k = 0; k < Math.floor((u - 0.24) / 0.09); k++) {
          const px = -u / 2 + 0.13 + 0.09 * k,
            py = -v / 2 + 0.13;
          const len = 0.19 + (k % 6) * 0.055;
          trace(
            [
              [px, py],
              [px, py + len],
              [px * 0.74, py + len + Math.abs(px * 0.26)],
              [px * 0.74, 0],
            ],
            k % 4 ? "#526d80" : "#c07d3d",
            0.013,
          );
          c.fillStyle = "#e0aa5d";
          c.fillRect(px - 0.027, py - 0.027, 0.054, 0.054);
        }
        c.rotate(Math.PI / 2);
      }
      c.restore();
    }
    const roads: [Unit, Unit][] = [
      ["pc", "imem"],
      ["imem", "decode"],
      ["decode", "regs"],
      ["decode", "alu"],
      ["regs", "alu"],
      ["alu", "ram"],
      ["regs", "ram"],
      ["pc", "regs"],
      ["pc", "pc"],
    ];
    for (const [a, b] of roads) {
      const points = path(a, b);
      c.lineJoin = "round";
      trace(points, "#030a17", 0.29);
      for (let i = -3; i <= 3; i++) {
        const ps = points.map(([x, y], j): Point => {
          const vert = points[j - 1]?.[0] === x || points[j + 1]?.[0] === x;
          const hor = points[j - 1]?.[1] === y || points[j + 1]?.[1] === y;
          return [x + (vert ? i * 0.038 : 0), y + (hor ? i * 0.038 : 0)];
        });
        trace(
          ps,
          i === 0 ? tint(a) : Math.abs(i) === 2 ? "#8496a2" : tint(a) + "90",
          i === 0 ? 0.027 : 0.014,
        );
      }
      c.shadowColor = tint(a);
      c.shadowBlur = 16;
      trace(points, tint(a), 0.02);
      c.shadowBlur = 0;
    }
    c.shadowBlur = 0;
    c.fillStyle = "#091421";
    c.fillRect(-2, 3.26, 4, 0.365);
    c.fillStyle = "#d7ba88";
    c.font = "bold .219px monospace";
    c.textAlign = "center";
    c.fillText("S I L I C O N   /   RV32I", 0, 3.535);
    for (let i = 0; i < 14; i++)
      c.fillRect(-1.99 + i * 0.021, 3.325, 0.009 + (i % 3) * 0.004, 0.19);
    for (let i = 0; i < 14; i++)
      c.fillRect(1.7 + i * 0.021, 3.325, 0.009 + (i % 3) * 0.004, 0.19);
  });
}
export function surface(id: Unit, w: number, h: number) {
  const hue = tint(id);
  return texture(w, h, (c) => {
    c.translate(-w / 2, -h / 2);
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#344559");
    g.addColorStop(0.5, "#0c1625");
    g.addColorStop(1, "#203549");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.fillStyle = hue + "21";
    c.fillRect(0, 0, w, h);
    for (let k = 0; k < 2; k++) {
      c.save();
      if (k) {
        c.translate(w, h);
        c.rotate(Math.PI);
      }
      for (let i = 0; i < (w - 0.24) * 19; i++) {
        const x = 0.12 + i / 19,
          y = 0.16 + (i % 7) * 0.045;
        c.strokeStyle = i % 4 ? hue + "84" : "#d5e7fbac";
        c.lineWidth = 0.011;
        c.beginPath();
        c.moveTo(x, 0.04);
        c.lineTo(x, y);
        c.lineTo(x + 0.13, y + 0.13);
        c.lineTo(x + 0.13, h / 2);
        c.stroke();
      }
      c.restore();
    }
    // Memory mats and irregular logic cells use distinct etched patterns.
    const memory = id === "regs" || id === "ram" || id === "imem";
    const nx = id === "regs" ? 8 : id === "pc" ? 3 : memory ? 4 : 7;
    const ny =
      id === "regs" ? 4 : memory ? Math.floor(h * 2) : Math.floor(h * 3);
    const dx = (w - 0.35) / nx,
      dy = (h - 0.35) / ny;
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) {
        const x = 0.18 + i * dx,
          y = 0.18 + j * dy;
        const variant = (i * 13 + j * 7 + i * j * 3) % 11;
        const wires = memory ? variant === 4 : variant < 4;
        c.fillStyle = "#050d18";
        c.fillRect(x, y, dx - 0.019, dy - 0.02);
        c.fillStyle = hue + ["35", "2a", "42", "19"][variant % 4];
        c.fillRect(x + 0.01, y + 0.01, dx - 0.043, dy - 0.045);
        if (wires) {
          for (let r = 0.04; r < dy - 0.065; r += 0.043) {
            c.fillStyle = r < dy / 2 ? hue + "88" : "#a1bfd661";
            c.fillRect(x + 0.03, y + r, dx * 0.55, 0.012);
            c.fillRect(x + dx * 0.7, y + r, dx * 0.14, 0.016);
          }
        } else {
          const strips = memory ? 3 : 2;
          for (let r = 0; r < strips; r++) {
            const height = (dy - 0.06) / strips,
              yy = y + 0.023 + r * height;
            c.fillStyle = variant % 3 === 0 ? "#030a1399" : "#17355452";
            c.fillRect(x + 0.022, yy, dx - 0.063, height - 0.012);
            c.fillStyle = variant % 2 ? hue + "a0" : "#b8c5d69e";
            c.fillRect(x + 0.025, yy, dx - 0.073, 0.011);
            for (let t = 0.035; t < dx - 0.06; t += 0.033) {
              c.fillStyle = variant % 3 === 0 ? "#c7ddff78" : "#c0dcff45";
              c.fillRect(x + t, yy + 0.018, 0.012, height - 0.038);
            }
          }
        }
        c.fillStyle = hue + "ee";
        c.fillRect(x, y, 0.06, 0.016);
      }
    for (let side = 0; side < 2; side++) {
      c.save();
      if (side) {
        c.translate(w, h);
        c.rotate(Math.PI);
      }
      for (let t = 0.16; t < w - 0.14; t += 0.082) {
        c.fillStyle = "#cbdfee";
        c.fillRect(t, 0.1, 0.024, 0.042);
      }
      for (let t = 0.16; t < h - 0.14; t += 0.082) {
        c.fillStyle = hue;
        c.fillRect(0.1, t, 0.04, 0.019);
      }
      c.restore();
    }
    const grad = c.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, hue + "25");
    grad.addColorStop(0.5, "#090e1a33");
    grad.addColorStop(1, hue + "40");
    c.fillStyle = grad;
    c.fillRect(0, 0, w, h);
    for (const inset of [0.028, 0.085]) {
      c.strokeStyle = hue;
      c.lineWidth = inset < 0.05 ? 0.025 : 0.009;
      c.shadowBlur = 12;
      c.shadowColor = hue;
      c.strokeRect(inset, inset, w - 2 * inset, h - 2 * inset);
    }
  });
}

export function makeDie() {
  const root = new T.Group(),
    chip = new T.Group(),
    slab = new T.Group();
  root.add(chip, slab);
  const block = new T.BoxGeometry();
  const metal = (color: string, metalness = 0.48, roughness = 0.33) =>
    new T.MeshStandardMaterial({ color, metalness, roughness });
  const dark = metal("#112133"),
    edge = metal("#64768a"),
    black = metal("#060b14"),
    gold = metal("#f5b65b", 0.58),
    copper = metal("#ad6632"),
    steel = metal("#b2c6dc");
  function box(
    parent: T.Group,
    w: number,
    h: number,
    d: number,
    y: number,
    mat: T.Material,
    r = 0.045,
  ) {
    const mesh = new T.Mesh(new RoundedBoxGeometry(w, h, d, 2, r), mat);
    mesh.position.y = y;
    parent.add(mesh);
    return mesh;
  }
  function face(
    parent: T.Group,
    w: number,
    d: number,
    y: number,
    map: T.Texture,
  ) {
    const mesh = new T.Mesh(
      new T.PlaneGeometry(w, d),
      new T.MeshBasicMaterial({ map }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    parent.add(mesh);
  }
  // Batch all repeated contacts, vias and edge passives by material.
  type Part = [number, number, number, number, number, number];
  const parts = new Map<T.Material, Part[]>();
  function add(mat: T.Material, ...p: Part) {
    if (!parts.has(mat)) parts.set(mat, []);
    parts.get(mat)!.push(p);
  }
  box(slab, 11.66, 0.24, 8.68, -0.85, black, 0.13);
  box(slab, 11.7, 0.11, 8.72, -0.7, edge);
  box(slab, 11.68, 0.25, 8.7, -0.53, dark);
  box(slab, 11.69, 0.038, 8.71, -0.43, copper);
  box(slab, 11.65, 0.15, 8.67, -0.34, black);
  box(slab, 11.04, 0.13, 8.03, -0.24, edge);
  box(slab, 10.9, 0.15, 7.9, -0.15, dark);
  box(slab, 10.77, 0.06, 7.76, -0.07, steel);
  box(chip, 10.69, 0.09, 7.68, -0.038, black);
  face(chip, 10.64, 7.62, 0.009, circuit());
  const rim = new T.MeshBasicNodeMaterial();
  rim.colorNode = color("#337ba8").mul(float(0.8).add(uv().x.mul(1.6)));
  for (const sign of [-1, 1])
    for (const side of [true, false]) {
      const len = side ? 11.6 : 8.6,
        dist = side ? 4.18 : 5.68;
      function pad(
        mat: T.Material,
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        d: number,
      ) {
        if (side) add(mat, x, y, sign * z, w, h, d);
        else add(mat, sign * z, y, x, d, h, w);
      }
      pad(rim, 0, -0.57, dist + 0.18, len - 0.25, 0.024, 0.012);
      for (let i = 0; i < Math.floor((len - 0.66) / 0.158); i++) {
        const x = -len / 2 + 0.4 + i * 0.158;
        pad(gold, x, -0.248, dist, 0.102, 0.062, 0.26);
        pad(copper, x, -0.38, dist + 0.173, 0.093, 0.21, 0.032);
        pad(gold, x, -0.806, dist + 0.21, 0.084, 0.14, 0.15);
        pad(gold, x, -1.034, dist, 0.075, 0.18, 0.09);
        for (let j = 1; j < 4; j++)
          pad(gold, x, -1.034, dist - 0.21 * j, 0.075, 0.18, 0.09);
        if (i % 2 === 0 && Math.abs(x) < len / 2 - 1) {
          pad(black, x, 0.046, dist - 0.515, 0.24, 0.074, 0.107);
          for (const dx of [-0.1, 0.1])
            pad(
              i % 6 ? steel : gold,
              x + dx,
              0.05,
              dist - 0.515,
              0.05,
              0.081,
              0.112,
            );
        }
      }
    }
  for (const [mat, items] of parts) {
    const mesh = new T.InstancedMesh(block, mat, items.length);
    items.forEach(([x, y, z, w, h, d], i) =>
      mesh.setMatrixAt(
        i,
        new T.Matrix4().makeScale(w, h, d).setPosition(x, y, z),
      ),
    );
    slab.add(mesh);
  }
  const modules = {} as Record<
    Unit,
    { group: T.Group; cap: T.Mesh; outline: T.MeshBasicMaterial }
  >;
  for (const id of ids) {
    const [x, z, w, h] = layout[id];
    const group = new T.Group();
    group.position.set(x, 0, z);
    chip.add(group);
    group.name = id;
    const outline = new T.MeshBasicMaterial({ color: tint(id) });
    box(group, w + 0.12, 0.09, h + 0.12, 0.067, black);
    box(group, w + 0.06, 0.05, h + 0.06, 0.118, edge);
    box(group, w, 0.18, h, 0.224, dark);
    box(group, w + 0.015, 0.028, h + 0.015, 0.257, outline, 0.013);
    box(group, w - 0.014, 0.08, h - 0.014, 0.347, edge);
    const cap = box(group, w - 0.05, 0.07, h - 0.05, 0.405, black);
    face(group, w - 0.12, h - 0.12, 0.442, surface(id, w - 0.12, h - 0.12));
    modules[id] = { group, cap, outline };
  }
  return { root, modules, slab, chip };
}
