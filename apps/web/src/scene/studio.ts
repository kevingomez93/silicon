import * as T from "three/webgpu";
import { pass, uniform, vec4 } from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { dof } from "three/addons/tsl/display/DepthOfFieldNode.js";

// A linear HDR studio panorama. The broad key and narrow strip lights are
// reflected by the metal, so highlights move naturally while the viewer orbits.
function panorama(w: number) {
  const h = w / 2;
  const data = new Uint16Array(w * h * 4);
  const strips = [
    [-0.83, 0.52, -0.15, 0.38, 0.33, 5.3, 6, 7],
    [0.036, 0.64, -0.83, 0.25, 0.11, 3.5, 4.6, 6.5],
    [0.93, 0.27, -0.23, 0.09, 0.57, 7, 4.6, 2.5],
    [0.51, 0.8, 0.45, 0.42, 0.19, 1.9, 2.7, 4.1],
    [-0.21, 0.08, 0.98, 0.52, 0.055, 3, 3, 3],
    [0.12, -0.58, -0.85, 0.43, 0.32, 0.44, 0.6, 1.1],
  ].map(([x, y, z, w, h, r, g, b]) => {
    const axis = new T.Vector3(x, y, z).normalize();
    const side = new T.Vector3()
      .crossVectors(axis, new T.Vector3(0, 1, 0))
      .normalize();
    const up = new T.Vector3().crossVectors(side, axis);
    return { axis, side, up, w, h, r, g, b };
  });
  const v = new T.Vector3();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = (x / w - 0.5) * Math.PI * 2,
        a = (y / h - 0.5) * Math.PI;
      v.set(Math.cos(u) * Math.cos(a), Math.sin(a), Math.sin(u) * Math.cos(a));
      let r = 0.045,
        g = 0.068,
        b = 0.12;
      for (const light of strips) {
        if (v.dot(light.axis) < 0.45) continue;
        const dist = Math.max(
          Math.abs(v.dot(light.side)) / light.w,
          Math.abs(v.dot(light.up)) / light.h,
        );
        const power = 1 - T.MathUtils.smoothstep(dist, 0.68, 1.12);
        r += power * light.r;
        g += power * light.g;
        b += power * light.b;
      }
      const i = (y * w + x) * 4;
      data[i] = T.DataUtils.toHalfFloat(r);
      data[i + 1] = T.DataUtils.toHalfFloat(g);
      data[i + 2] = T.DataUtils.toHalfFloat(b);
      data[i + 3] = T.DataUtils.toHalfFloat(1);
    }
  const env = new T.DataTexture(data, w, h, T.RGBAFormat, T.HalfFloatType);
  env.mapping = T.EquirectangularReflectionMapping;
  env.magFilter = env.minFilter = T.LinearFilter;
  env.needsUpdate = true;
  return env;
}

export function createLens() {
  // The artwork sits just 0.001 units above the silicon. Zoom changes FOV,
  // so the camera stays 24 or 36 units away and can use a much tighter
  // depth range to keep those surfaces distinct.
  return new T.PerspectiveCamera(24, 1, 8, 64);
}

export function studio(
  scene: T.Scene,
  renderer: T.WebGPURenderer,
  cam: T.Camera,
) {
  const gpu = "isWebGPUBackend" in renderer.backend;
  const env = panorama(gpu ? 512 : 256);
  scene.environment = env;
  scene.environmentIntensity = 0.62;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.93;
  renderer.shadowMap.enabled = gpu;
  renderer.shadowMap.type = T.PCFShadowMap;
  const sun = new T.DirectionalLight(0xffe3bc, 2.25);
  sun.position.set(-6, 10, 5);
  sun.castShadow = gpu;
  Object.assign(sun.shadow.camera, {
    left: -9,
    right: 9,
    bottom: -9,
    top: 9,
    near: 0.1,
    far: 32,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.009;
  sun.shadow.bias = -0.00016;
  sun.shadow.radius = 3;
  sun.shadow.autoUpdate = false;
  sun.shadow.needsUpdate = true;
  const edge = new T.DirectionalLight(0x94caff, 1.4);
  edge.position.set(5, 4, -7);
  scene.add(sun, edge, new T.HemisphereLight(0xc3dcff, 0x4e6388, 0.46));
  let lens: ReturnType<typeof makeLens> | undefined;
  function makeLens() {
    const focus = uniform(30);
    const beauty = pass(scene, cam);
    const rgba = beauty.getTextureNode();
    const blur = dof(
      rgba,
      beauty.getViewZNode(),
      focus,
      8.4,
      1.35,
    ) as unknown as T.Node<"vec4">;
    const glow = bloom(rgba, 0.17, 0.37, 0.94);
    const pipeline = new T.RenderPipeline(
      renderer,
      vec4(blur.rgb.add(glow.rgb), rgba.a),
    );
    return {
      pipeline,
      focus,
      dispose() {
        pipeline.dispose();
        glow.dispose();
        blur.dispose();
        beauty.dispose();
      },
    };
  }
  return {
    invalidate() {
      sun.shadow.needsUpdate = true;
    },
    render(cinematic: boolean, distance: number, camera: T.Camera) {
      if (cinematic) {
        lens ??= makeLens();
        lens.focus.value = distance;
        lens.pipeline.render();
      } else renderer.render(scene, camera);
    },
    dispose() {
      lens?.dispose();
      env.dispose();
      sun.shadow.dispose();
    },
  };
}
