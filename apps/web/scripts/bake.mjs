// Reuse the fallback's deterministic Canvas artwork, without running the UI,
// a server or a GPU. Write portable textures for Blender's glTF exporter.
import { build } from "vite";
import { chromium } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { writeFile, mkdir } from "node:fs/promises";

const dest = new URL("../../../blender/materials/", import.meta.url);
const result = await build({
  configFile: false,
  logLevel: "warn",
  build: {
    write: false,
    lib: {
      entry: fileURLToPath(new URL("../src/scene/die.ts", import.meta.url)),
      name: "Die",
      formats: ["iife"],
    },
  },
});
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: result[0].output[0].code });
  const textures = await page.evaluate(() => {
    const { layout, circuit, surface, ids } = globalThis.Die;
    const images = { Redistribution: circuit().image.toDataURL() };
    for (const id of ids) {
      const [, , w, h] = layout[id];
      images["Silicon_" + id] = surface(
        id,
        w - 0.192,
        h - 0.192,
      ).image.toDataURL();
    }
    return images;
  });
  await mkdir(dest, { recursive: true });
  for (const [name, url] of Object.entries(textures)) {
    await writeFile(
      new URL(name + ".png", dest),
      Buffer.from(url.split(",")[1], "base64"),
    );
  }
} finally {
  await browser.close();
}
