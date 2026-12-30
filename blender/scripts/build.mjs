import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const bin = "Applications/Blender.app/Contents/MacOS/Blender";
const blender =
  process.env.BLENDER ||
  [homedir() + "/" + bin, "/" + bin].find(existsSync) ||
  "blender";
const result = spawnSync(
  blender,
  [
    "--background",
    "--factory-startup",
    "--python-exit-code",
    "1",
    "--python",
    fileURLToPath(new URL("./generate_cpu.py", import.meta.url)),
  ],
  { stdio: "inherit" },
);
if (result.error)
  throw new Error("Install Blender or set BLENDER to its executable path.", {
    cause: result.error,
  });
process.exitCode = result.status ?? 1;
