import assert from "node:assert/strict";
import test from "node:test";
import { executeWindowsDesktopAction } from "./windows-desktop-control";

test("an emergency-stop signal prevents a Windows action from starting", { skip: process.platform !== "win32" }, async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    executeWindowsDesktopAction({ kind: "list_windows" }, controller.signal),
    /cancelled/i,
  );
});
