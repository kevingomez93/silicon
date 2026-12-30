import * as T from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { ids, layout, tint, makeDie } from "./die";
import type { Unit } from "../engine/flow";

type Module = { group: T.Object3D; cap: T.Mesh; outline: T.MeshBasicMaterial };
export type Die = {
  root: T.Object3D;
  chip: T.Group;
  slab: T.Object3D;
  modules: Record<Unit, Module>;
  interposer?: T.Object3D;
};

function component(parent: T.Object3D, name: string) {
  const obj = parent.getObjectByName(name);
  if (!obj || obj.userData.silicon_id !== name)
    throw new Error("Missing CPU component " + name);
  return obj;
}
function part(parent: T.Object3D, name: string) {
  const mesh = parent.getObjectByName(parent.name + "_" + name);
  if (
    !(mesh instanceof T.Mesh) ||
    !(mesh.material instanceof T.MeshStandardMaterial)
  )
    throw new Error("Missing surface " + name);
  return mesh as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
}

function assemble(root: T.Group): Die {
  const slab = component(root, "package");
  const interposer = component(root, "interposer");
  const chip = new T.Group();
  const modules = {} as Record<Unit, Module>;
  const routing = part(interposer, "Redistribution").material;
  if (!routing.map) throw new Error("Missing interposer texture");
  routing.map.anisotropy = 8;
  routing.color.setScalar(1);
  routing.metalness = 0.36;
  routing.roughness = 0.39;
  routing.emissiveMap = routing.map;
  routing.emissive.setScalar(0.28);
  root.add(chip);
  for (const id of ids) {
    const group = component(root, id);
    const [x, z] = layout[id];
    if (group.position.distanceTo(new T.Vector3(x, 0, z)) > 0.001)
      throw new Error("Stale layout for " + id);
    chip.add(group);
    const cap = part(group, "Silicon_" + id);
    const mat = cap.material;
    if (!mat.map) throw new Error("Missing silicon texture for " + id);
    mat.map.anisotropy = 8;
    mat.color.setScalar(0.96);
    mat.emissiveMap = mat.map;
    mat.emissive.setScalar(0.32);
    mat.roughness = 0.27;
    mat.metalness = 0.72;
    const trim = part(group, "Trim_" + id);
    const outline = new T.MeshBasicMaterial({ color: tint(id) });
    trim.material.dispose();
    (trim as T.Mesh).material = outline;
    modules[id] = { group, cap, outline };
  }
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    obj.castShadow =
      !obj.name.includes("Silicon_") && !obj.name.includes("Trim_");
    obj.receiveShadow = true;
  });
  return { root, slab, chip, interposer, modules };
}

export function disposeModel(root: T.Object3D) {
  const seen = new Set<T.Material>();
  root.traverse((o) => {
    if (o instanceof T.Mesh || o instanceof T.Line || o instanceof T.Sprite) {
      o.geometry.dispose();
      if (!seen.has(o.material)) {
        seen.add(o.material);
        o.material.map?.dispose();
        o.material.map?.image?.close?.();
        o.material.dispose();
      }
    }
  });
}

export async function loadDie(): Promise<Die> {
  let model: T.Group | undefined;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(import.meta.env.BASE_URL + "models/silicon.glb", {
      signal: controller.signal,
    });
    if (!res.ok) throw new Error("Asset HTTP " + res.status);
    const bytes = await res.arrayBuffer();
    if (new DataView(bytes).getUint32(0, true) !== 0x46546c67)
      throw new Error("Expected a GLB");
    model = (await new GLTFLoader().parseAsync(bytes, "")).scene;
    return assemble(model);
  } catch (err) {
    if (model) disposeModel(model);
    console.warn("Using procedural CPU geometry", err);
    return makeDie();
  } finally {
    window.clearTimeout(timeout);
  }
}
