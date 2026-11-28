import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const electronBinary = require("electron");
const temp = await fs.mkdtemp(path.join(os.tmpdir(), "rexev-desktop-capture-smoke-"));
const bundle = path.join(temp, "desktop-control-service.cjs");
const entry = path.join(temp, "main.cjs");

try {
  await build({
    absWorkingDir: desktopRoot,
    entryPoints: ["electron/desktop-control-service.ts"],
    outfile: bundle,
    bundle: true,
    platform: "node",
    target: "node20",
    format: "cjs",
    external: ["electron"],
    logLevel: "warning",
  });
  const source = `
const { app, nativeImage } = require("electron");
const { DesktopControlService } = require("__BUNDLE__");
const path = require("node:path");
const os = require("node:os");
app.setPath("userData", path.join(os.tmpdir(), "rexev-desktop-control-smoke-data"));
app.whenReady().then(async () => {
  try {
    const service = new DesktopControlService();
    service.setActive(true);
    const display = service.status().displays[0];
    if (!display) throw new Error("No Windows display was detected.");
    const outcome = await service.execute({ kind: "capture_screen", displayId: display.id }, {});
    if (!outcome.ok || !outcome.result || !outcome.result.image) throw new Error(outcome.message || "REXEV capture did not return an image.");
    const image = nativeImage.createFromDataURL(outcome.result.image);
    const bitmap = image.toBitmap();
    let visible = false;
    for (let i = 0; i + 3 < bitmap.length; i += 4) {
      if (bitmap[i] > 12 || bitmap[i + 1] > 12 || bitmap[i + 2] > 12) { visible = true; break; }
    }
    if (!visible) throw new Error("REXEV's integrated capture path returned a black image.");
    process.stdout.write(JSON.stringify({ ok: true, width: image.getSize().width, height: image.getSize().height, captureMethod: outcome.result.captureMethod, verified: outcome.result.verified }) + "\\n");
    app.exit(0);
  } catch (error) {
    process.stderr.write(String(error && error.stack || error) + "\\n");
    app.exit(1);
  }
}).catch((error) => { process.stderr.write(String(error) + "\\n"); app.exit(1); });
`.replace("__BUNDLE__", bundle.replace(/\\/g, "\\\\"));
  await fs.writeFile(entry, source, "utf8");
  const run = spawnSync(electronBinary, [entry], { cwd: desktopRoot, encoding: "utf8", timeout: 25_000, windowsHide: true });
  if (run.stdout) process.stdout.write(run.stdout);
  if (run.stderr) process.stderr.write(run.stderr);
  if (run.error) throw run.error;
  if (run.status !== 0) throw new Error("REXEV desktop-control smoke failed with exit code " + run.status + ".");
} finally {
  await fs.rm(temp, { recursive: true, force: true }).catch(() => undefined);
  await fs.rm(path.join(os.tmpdir(), "rexev-desktop-control-smoke-data"), { recursive: true, force: true }).catch(() => undefined);
}
