import assert from "node:assert/strict";
import test from "node:test";
import {
  decideDesktopAction, desktopActionRisk, validateDesktopAction,
  type DesktopAction,
} from "./desktop-control";

test("smart autonomy allows observation and routine actions", () => {
  assert.deepEqual(decideDesktopAction("smart_auto", { kind: "capture_screen", displayId: "display-1" }), {
    outcome: "allow", reason: "read_allowed",
  });
  assert.deepEqual(decideDesktopAction("smart_auto", { kind: "click", x: 20, y: 30 }), {
    outcome: "allow", reason: "routine_auto_approved",
  });
  assert.deepEqual(decideDesktopAction("smart_auto", { kind: "open_url", url: "https://example.com" }), {
    outcome: "allow", reason: "routine_auto_approved",
  });
});

test("smart autonomy always asks before consequential actions", () => {
  const actions: DesktopAction[] = [
    { kind: "delete_file", fileId: "f1" },
    { kind: "send_message", targetId: "channel-1", text: "hello" },
    { kind: "purchase", itemId: "item-1" },
    { kind: "change_security", settingId: "firewall", value: false },
  ];
  for (const action of actions) {
    assert.equal(desktopActionRisk(action), "irreversible");
    assert.equal(decideDesktopAction("smart_auto", action).outcome, "ask");
  }
});

test("read-only mode denies changes and ask-first asks before routine changes", () => {
  assert.equal(decideDesktopAction("read_only", { kind: "click", x: 1, y: 1 }).outcome, "deny");
  assert.equal(decideDesktopAction("ask_first", { kind: "click", x: 1, y: 1 }).outcome, "ask");
});

test("validation rejects malformed coordinates, arbitrary shortcuts and unsafe URLs", () => {
  assert.throws(() => validateDesktopAction({ kind: "click", x: -1, y: 4 }));
  assert.throws(() => validateDesktopAction({ kind: "press_key", key: "CTRL+ALT+DELETE" }));
  assert.throws(() => validateDesktopAction({ kind: "open_url", url: "file:///C:/secret.txt" }));
  assert.throws(() => validateDesktopAction({ kind: "type_text", text: "x".repeat(20_001) }));
});

test("validation normalizes approved action inputs", () => {
  assert.deepEqual(validateDesktopAction({ kind: "click", x: 10, y: 20 }), {
    kind: "click", x: 10, y: 20, button: "left", clicks: 1,
  });
  assert.deepEqual(validateDesktopAction({ kind: "click", x: 10, y: 20, displayId: "2" }), {
    kind: "click", x: 10, y: 20, displayId: "2", button: "left", clicks: 1,
  });
  assert.deepEqual(validateDesktopAction({ kind: "move_mouse", x: 120, y: 240, displayId: "1" }), {
    kind: "move_mouse", x: 120, y: 240, displayId: "1",
  });
  assert.deepEqual(validateDesktopAction({ kind: "drag", fromX: 10, fromY: 20, toX: 80, toY: 90 }), {
    kind: "drag", fromX: 10, fromY: 20, toX: 80, toY: 90,
  });
  assert.equal(decideDesktopAction("smart_auto", { kind: "drag", fromX: 1, fromY: 1, toX: 2, toY: 2 }).outcome, "allow");
  assert.deepEqual(validateDesktopAction({ kind: "press_key", key: "ctrl+s" }), {
    kind: "press_key", key: "CTRL+S",
  });
  assert.deepEqual(validateDesktopAction({ kind: "open_url", url: "https://example.com" }), {
    kind: "open_url", url: "https://example.com/",
  });
});
