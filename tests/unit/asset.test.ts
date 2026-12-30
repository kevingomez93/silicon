import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import layout from "../../apps/web/src/scene/layout.json";
import { createLens } from "../../apps/web/src/scene/studio";
import { units } from "../../apps/web/src/engine/flow";

it("exports one named Blender assembly for each simulation unit, registered to the shared floorplan", () => {
  const bytes = readFileSync("apps/web/public/models/silicon.glb");
  expect(bytes.toString("ascii", 0, 4)).toEqual("glTF");
  expect(bytes.readUInt32LE(4)).toBe(2);
  expect(bytes.readUInt32LE(8)).toBe(bytes.length);
  const model = JSON.parse(
    bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)),
  );
  expect(model.images).toHaveLength(7);
  for (const image of model.images) {
    expect(image.bufferView).toBeTypeOf("number");
    expect(image.uri).toBeUndefined();
  }
  const nodes: Array<{
    name: string;
    extras?: { silicon_id: string };
    children: number[];
    translation: number[];
  }> = model.nodes;
  const groups = nodes.filter((n) => n.extras?.silicon_id);
  expect(groups.map((n) => n.name).sort()).toEqual(
    [...Object.keys(units), "package", "interposer"].sort(),
  );
  for (const [id, [x, z]] of Object.entries(layout)) {
    const unit = groups.find((n) => n.extras?.silicon_id === id)!;
    expect(unit.translation[0]).toBeCloseTo(x, 5);
    expect(unit.translation[2]).toBeCloseTo(z, 5);
    const parts = unit.children.map((index) => nodes[index].name);
    expect(parts).toContain(id + "_Silicon_" + id);
    expect(parts).toContain(id + "_Trim_" + id);
  }
});

it("resolves the circuit artwork above the silicon throughout an orbit", () => {
  const lens = createLens();
  // Include the opposite edge when focused on a module in exploded view.
  for (const distance of [24, 36]) {
    const farEdge = distance + 15;
    expect(lens.near).toBeLessThan(distance - 15);
    expect(lens.far).toBeGreaterThan(farEdge);
    // Measure separation in 24-bit depth steps at the least precise edge.
    const depth = (z: number) =>
      lens.position.clone().set(0, 0, -z).applyMatrix4(lens.projectionMatrix).z;
    const steps =
      (depth(farEdge) - depth(farEdge - 0.001)) * 0.5 * (2 ** 24 - 1);
    expect(steps).toBeGreaterThan(8);
  }
});
