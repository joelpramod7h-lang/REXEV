import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/** Capture real desktop pixels through Windows GDI when Electron's DXGI thumbnail is blank. */
export async function captureWindowsDisplay(bounds: { x: number; y: number; width: number; height: number }, scaleFactor: number, signal?: AbortSignal): Promise<Buffer> {
  if (process.platform !== "win32") throw new Error("Windows GDI capture is only available on Windows.");
  const left = Math.round(bounds.x * scaleFactor);
  const top = Math.round(bounds.y * scaleFactor);
  const width = Math.max(1, Math.round(bounds.width * scaleFactor));
  const height = Math.max(1, Math.round(bounds.height * scaleFactor));
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "rexev-screen-"));
  const output = path.join(directory, "capture.png");
  const script = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$bitmap = New-Object System.Drawing.Bitmap(__WIDTH__, __HEIGHT__)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
try {
  $graphics.CopyFromScreen(__LEFT__, __TOP__, 0, 0, $bitmap.Size, [System.Drawing.CopyPixelOperation]::SourceCopy)
  $visible = 0
  for ($y = 0; $y -lt $bitmap.Height; $y += 10) {
    for ($x = 0; $x -lt $bitmap.Width; $x += 10) {
      $pixel = $bitmap.GetPixel($x, $y)
      if ($pixel.R -gt 12 -or $pixel.G -gt 12 -or $pixel.B -gt 12) { $visible++; break }
    }
    if ($visible -gt 0) { break }
  }
  if ($visible -eq 0) { throw 'Windows GDI capture produced an all-black frame.' }
  $bitmap.Save('__OUTPUT__', [System.Drawing.Imaging.ImageFormat]::Png)
} finally {
  $graphics.Dispose()
  $bitmap.Dispose()
}
`.replace("__WIDTH__", String(width)).replace("__HEIGHT__", String(height))
    .replace("__LEFT__", String(left)).replace("__TOP__", String(top))
    .replace("__OUTPUT__", output.replace(/'/g, "''"));
  const encoded = Buffer.from(script, "utf16le").toString("base64");
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
      let stderr = "";
      const timer = setTimeout(() => { child.kill(); reject(new Error("Windows GDI screen capture timed out.")); }, 12_000);
      const abort = () => { child.kill(); reject(new Error("Screen capture cancelled.")); };
      signal?.addEventListener("abort", abort, { once: true });
      child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk.slice(0, 4000); });
      child.on("error", (error) => { clearTimeout(timer); signal?.removeEventListener("abort", abort); reject(error); });
      child.on("close", (code) => {
        clearTimeout(timer); signal?.removeEventListener("abort", abort);
        if (code === 0) resolve();
        else reject(new Error(stderr.trim() || "Windows GDI screen capture failed."));
      });
    });
    if (signal?.aborted) throw new Error("Screen capture cancelled.");
    const bytes = await fs.readFile(output);
    if (bytes.byteLength < 128 || bytes.readUInt32BE(0) !== 0x89504e47) throw new Error("Windows GDI returned an invalid PNG.");
    return bytes;
  } finally {
    await fs.rm(directory, { recursive: true, force: true }).catch(() => undefined);
  }
}
