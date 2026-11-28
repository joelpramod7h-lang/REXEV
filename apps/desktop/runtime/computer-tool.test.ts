import assert from "node:assert/strict";
import test from "node:test";
import { computerControlToolDefinition, parseComputerControlToolInput } from "./computer-tool";

test("computer-control agent schema only advertises implemented desktop actions", () => {
  const schema = computerControlToolDefinition().inputSchema as { properties: { action: { enum: string[] } } };
  assert.deepEqual(schema.properties.action.enum, [
    "list_displays", "capture_screen", "list_windows", "inspect_window",
    "focus_window", "move_mouse", "click", "drag", "type_text", "press_key", "scroll", "launch_app", "open_url",
  ]);
});

test("computer-control parser accepts supported actions and rejects unimplemented mutations", () => {
  assert.deepEqual(parseComputerControlToolInput({ action: "list_windows" }), { kind: "list_windows" });
  assert.deepEqual(parseComputerControlToolInput({ action: "click", x: 12, y: 24 }), {
    kind: "click", x: 12, y: 24, button: "left", clicks: 1,
  });
  assert.deepEqual(parseComputerControlToolInput({ action: "move_mouse", x: 20, y: 30 }), {
    kind: "move_mouse", x: 20, y: 30,
  });
  assert.deepEqual(parseComputerControlToolInput({ action: "drag", fromX: 10, fromY: 20, toX: 30, toY: 40 }), {
    kind: "drag", fromX: 10, fromY: 20, toX: 30, toY: 40,
  });
  for (const action of ["move_file", "delete_file", "send_message", "purchase", "change_security"]) {
    assert.throws(() => parseComputerControlToolInput({ action }), /not currently supported/i);
  }
});
