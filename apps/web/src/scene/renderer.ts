import * as T from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { hex, num } from "../engine/types";
import { get, set, packets, useSim } from "../engine/store";
import { colors, routes, type Unit } from "../engine/flow";
import { loadDie, disposeModel } from "./asset";
import { createLens, studio } from "./studio";
import { ids, path, tint } from "./die";

export type CameraAction = "home" | "top" | "in" | "out" | "focus";
export async function start(host: HTMLDivElement, zoom: (z: number) => void) {
  const renderer = new T.WebGPURenderer({
    antialias: true,
    alpha: true,
    forceWebGL: !("gpu" in navigator),
  });
  const [, model] = await Promise.all([renderer.init(), loadDie()]);
  const webgpu = "isWebGPUBackend" in renderer.backend;
  const canvas = renderer.domElement;
  host.prepend(canvas);
  const scene = new T.Scene();
  const cam = new T.OrthographicCamera(-8, 8, 8, -8, 0.1, 150);
  const orbit = new OrbitControls(cam, canvas);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.14;
  orbit.minZoom = 0.45;
  orbit.maxZoom = 6;
  orbit.maxPolarAngle = Math.PI * 0.48;
  orbit.zoomSpeed = 0.9;
  const normal = new T.Vector3(13, 19, 23);
  const origin = new T.Vector3(0, -0.24, 0);
  cam.position.copy(normal);
  orbit.target.copy(origin);
  orbit.update();
  const { root, modules, slab, chip, interposer } = model;
  canvas.dataset.model = interposer ? "blender" : "procedural";
  scene.add(root);
  // Orbit in a plane of fixed dimensions. Match perspective magnification at
  // the target plane so changing the lens preserves zoom, pan and picking.
  const lens = createLens();
  const lighting = studio(scene, renderer, lens);
  let view: T.Camera = cam;
  let flat = false;
  const filmPosition = new T.Vector3(12, 15, 25);
  let filmMode = false;
  let separation = 0;
  let frameWidth = 1,
    frameHeight = 1;
  function frame() {
    const width =
      Math.max(16.55, ((filmMode ? 10.2 : 12.35) * frameWidth) / frameHeight) +
      separation * (filmMode ? 4.9 : 4.25);
    const height = (width * frameHeight) / frameWidth;
    cam.left = -width / 2;
    cam.right = width / 2;
    cam.top = height / 2;
    cam.bottom = -height / 2;
    cam.updateProjectionMatrix();
  }
  function project() {
    cam.updateMatrixWorld();
    if (flat && !filmMode) {
      view = cam;
      return;
    }
    view = lens;
    const distance = filmMode ? 24 : 36;
    lens.aspect = frameWidth / frameHeight;
    lens.fov = T.MathUtils.radToDeg(
      2 * Math.atan(cam.top / distance / cam.zoom),
    );
    lens.quaternion.copy(cam.quaternion);
    lens.position
      .copy(cam.position)
      .sub(orbit.target)
      .setLength(distance)
      .add(orbit.target);
    // Recenter the projected near edge without changing the orbit pivot.
    lens.setViewOffset(
      frameWidth,
      frameHeight,
      0,
      flat
        ? 0
        : (frameHeight * (filmMode ? 0.058 : 0.04)) / Math.max(1, cam.zoom),
      frameWidth,
      frameHeight,
    );
    lens.updateMatrixWorld();
  }
  const labels = ids.map((id) =>
    host.querySelector<HTMLButtonElement>('[data-unit="' + id + '"]')!,
  );
  const glow = document.createElement("canvas");
  glow.width = 128;
  glow.height = 128;
  const ctx = glow.getContext("2d")!,
    g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "#fff");
  g.addColorStop(0.18, "#fffa");
  g.addColorStop(0.5, "#fff3");
  g.addColorStop(1, "#fff0");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new T.CanvasTexture(glow);
  const sphere = new T.SphereGeometry(0.074, 12, 8);
  const pool = Array.from({ length: 12 }, () => {
    const ball = new T.Mesh(
      sphere,
      new T.MeshBasicMaterial({ color: 0xffffff }),
    );
    const halo = new T.Sprite(
      new T.SpriteMaterial({
        map: tex,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    );
    halo.scale.setScalar(0.96);
    ball.add(halo);
    chip.add(ball);
    const line = new T.Line(
      new T.BufferGeometry().setFromPoints(
        Array.from({ length: 6 }, () => new T.Vector3()),
      ),
      new T.LineBasicMaterial({ transparent: true, opacity: 0.84 }),
    );
    line.frustumCulled = false;
    chip.add(line);
    const value = document.createElement("span");
    value.className = "packet";
    host.append(value);
    return { ball, line, halo, value };
  });
  const v = new T.Vector3(),
    ray = new T.Raycaster();
  let hovered: Unit | undefined,
    dirty = true,
    zoomValue = 0;
  const hit = (e: PointerEvent | MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new T.Vector2(
        (2 * (e.clientX - rect.left)) / rect.width - 1,
        1 - (2 * (e.clientY - rect.top)) / rect.height,
      ),
      view,
    );
    return ray.intersectObjects(ids.map((id) => modules[id].cap))[0]?.object
      .parent?.name as Unit | undefined;
  };
  let pointer = [0, 0];
  canvas.onpointerdown = (e) => {
    pointer = [e.clientX, e.clientY];
  };
  canvas.onpointermove = (e) => {
    hovered = hit(e);
    canvas.style.cursor = hovered ? "pointer" : "grab";
    dirty = true;
  };
  canvas.onpointerleave = () => {
    hovered = undefined;
    dirty = true;
  };
  canvas.onclick = (e) => {
    if (Math.hypot(e.clientX - pointer[0], e.clientY - pointer[1]) < 4)
      set({ selected: hit(e) ?? "" });
  };
  canvas.ondblclick = (e) => {
    if (hit(e)) action("focus");
  };
  let tween: { pos: T.Vector3; target: T.Vector3; scale: number } | undefined;
  function action(a: CameraAction) {
    const focus = modules[get().selected as Unit];
    const target =
      a === "focus" && focus
        ? focus.group
            .getWorldPosition(new T.Vector3())
            .add(new T.Vector3(0, 0.24, 0))
        : origin.clone();
    let scale = 1,
      pos = (filmMode ? filmPosition : normal).clone();
    if (a !== "in" && a !== "out") flat = a === "top";
    if (a === "top") pos.set(0, 30, 0.001);
    if (a === "focus") {
      pos.add(target);
      scale = 2;
    }
    if (a === "in" || a === "out") {
      scale = T.MathUtils.clamp(
        (tween?.scale ?? cam.zoom) * (a === "in" ? 1.22 : 1 / 1.22),
        0.45,
        6,
      );
      target.copy(orbit.target);
      pos.copy(cam.position);
    }
    tween = { pos, target, scale };
    dirty = true;
  }
  orbit.addEventListener("start", () => {
    tween = undefined;
  });
  orbit.addEventListener("change", () => {
    dirty = true;
  });
  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h) return;
    frameWidth = w;
    frameHeight = h;
    frame();
    renderer.setPixelRatio(
      Math.min(webgpu ? 2 : 1.25, window.devicePixelRatio || 1),
    );
    renderer.setSize(w, h);
    dirty = true;
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  const unsub = useSim.subscribe(() => {
    dirty = true;
  });
  const curves = new Map<string, T.CurvePath<T.Vector3>>();
  function bus(from: Unit, to: Unit) {
    const key = from + ":" + to;
    let curve = curves.get(key);
    if (!curve) {
      const points = path(from, to).map(([x, z]) => new T.Vector3(x, 0.56, z));
      curve = new T.CurvePath<T.Vector3>();
      for (let k = 1; k < points.length; k++)
        curve.add(new T.LineCurve3(points[k - 1], points[k]));
      curves.set(key, curve);
    }
    return curve;
  }
  let startTime = 0,
    duration = 1,
    active: ReturnType<typeof routes> = [],
    raf = 0;
  let lastFrame = performance.now();
  function draw(now: number) {
    const delta = Math.max(0, now - lastFrame) / 1000;
    lastFrame = now;
    const ease = 1 - Math.exp(-12 * delta);
    raf = requestAnimationFrame(draw);
    if (filmMode !== get().cinematic) {
      filmMode = get().cinematic;
      action("home");
      frame();
    }
    if (tween) {
      cam.position.lerp(tween.pos, ease);
      orbit.target.lerp(tween.target, ease);
      cam.zoom = T.MathUtils.lerp(cam.zoom, tween.scale, ease);
      if (
        cam.position.distanceTo(tween.pos) < 0.003 &&
        Math.abs(cam.zoom - tween.scale) < 0.001
      ) {
        cam.position.copy(tween.pos);
        orbit.target.copy(tween.target);
        cam.zoom = tween.scale;
        tween = undefined;
      }
      cam.updateProjectionMatrix();
      dirty = true;
    }
    orbit.update();
    const state = get();
    if (!state.cycle || !state.signals) {
      active = [];
      packets.length = 0;
    }
    if (packets.length) {
      const t = packets.at(-1)!;
      packets.length = 0;
      active = routes(t);
      startTime = now;
      duration =
        state.status === "Running"
          ? Math.min(6500, Math.max(100, 960 / (state.hz || 60)))
          : 1850;
    }
    const progress = (now - startTime) / duration;
    if (!dirty && !active.length) return;
    dirty = false;
    if (progress >= 1) active = [];
    const target = state.exploded ? state.spacing : 0;
    if (separation !== target) {
      separation = T.MathUtils.lerp(separation, target, ease);
      if (Math.abs(target - separation) < 0.001) separation = target;
      slab.position.y = -1.65 * separation;
      chip.position.y = 1.7 * separation;
      lighting.invalidate();
      frame();
      dirty = true;
    }
    const live = new Set<string>();
    project();
    pool.forEach(({ ball, halo, line, value }, i) => {
      const route = active[i];
      value.hidden = true;
      line.visible = ball.visible = false;
      if (!route) return;
      // Fetch address precedes the word. Other operands share their stage's time slot.
      const slot =
        route.stage === 0 ? (route.from === "pc" ? 0 : 1) : route.stage + 1;
      const sameBus =
        active[i - 1]?.stage === route.stage &&
        active[i - 1]?.from === route.from;
      const offset = sameBus ? 0.32 : 0;
      const p = (progress * 6 - slot - offset) / (1 - offset);
      if (p < 0 || p > 1) return;
      line.visible = ball.visible = true;
      live.add(route.from);
      live.add(route.to);
      const curve = bus(route.from, route.to);
      ball.position.copy(curve.getPoint(p));
      if (state.values) {
        value.hidden = false;
        value.textContent =
          route.stage === 1
            ? "x" + route.value
            : route.stage === 0 ||
                route.to === "pc" ||
                (route.from === "alu" && route.to === "ram")
              ? hex(route.value, 4)
              : num(route.value);
        v.copy(ball.position);
        v.y += chip.position.y;
        v.project(view);
        value.style.left = (v.x + 1) * 50 + "%";
        value.style.top = (1 - v.y) * 50 + "%";
        value.style.color = colors[route.stage];
      }
      const attr = line.geometry.getAttribute("position");
      const start = curve.getPoint(0);
      attr.setXYZ(0, start.x, start.y, start.z);
      curve.curves.forEach((segment, k) => {
        const end = segment.getPoint(1);
        attr.setXYZ(k + 1, end.x, end.y, end.z);
      });
      line.geometry.setDrawRange(0, curve.curves.length + 1);
      attr.needsUpdate = true;
      halo.material.color.set(colors[route.stage]);
      line.material.color.set(colors[route.stage]);
    });
    cam.updateMatrixWorld();
    ids.forEach((id, i) => {
      const label = labels[i],
        mod = modules[id];
      const hot = live.has(id) || hovered === id || state.selected === id;
      mod.outline.color.set(hot ? "#ffffff" : tint(id));
      label.hidden = !state.labels;
      label.classList.toggle("hot", hot);
      v.copy(mod.group.position);
      v.y = 0.54 + chip.position.y;
      v.project(view);
      label.style.left = (v.x + 1) * 50 + "%";
      label.style.top = (1 - v.y) * 50 + "%";
    });
    if (zoomValue !== Math.round(100 * cam.zoom)) {
      zoomValue = Math.round(100 * cam.zoom);
      zoom(zoomValue);
    }
    const plane = modules[state.selected as Unit]?.group;
    if (plane) plane.getWorldPosition(v);
    else v.copy(orbit.target);
    v.y += 0.25;
    lighting.render(filmMode, -v.applyMatrix4(view.matrixWorldInverse).z, view);
  }
  draw(performance.now());
  set({
    backend: webgpu ? "WebGPU" : "WebGL 2",
  });
  return {
    action,
    dispose() {
      cancelAnimationFrame(raf);
      pool.forEach((p) => p.value.remove());
      unsub();
      observer.disconnect();
      orbit.dispose();
      lighting.dispose();
      disposeModel(scene);
      renderer.dispose();
      canvas.remove();
    },
  };
}
