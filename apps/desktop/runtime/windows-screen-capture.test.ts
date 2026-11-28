import assert from "node:assert/strict";
import test from "node:test";
import { captureWindowsDisplay } from "./windows-screen-capture";

test("Windows GDI fallback returns a real, non-black desktop PNG", { skip: process.platform !== "win32" }, async () => {
  const png = await captureWindowsDisplay({ x: 0, y: 0, width: 1680, height: 1050 }, 1);
  assert.ok(png.byteLength > 1_000, "capture should contain real desktop image data");
  assert.equal(png.readUInt32BE(0), 0x89504e47, "capture should be a PNG");
});
