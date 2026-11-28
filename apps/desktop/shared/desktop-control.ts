/**
 * Public contract for REXEV's general Windows computer-control agent.
 *
 * This module deliberately contains no OS execution. It validates the narrow
 * action vocabulary the main process may later execute; arbitrary shell/code
 * is never a computer-control action.
 */
export type DesktopRisk = "read" | "routine" | "irreversible";

export type DesktopAction =
  | { kind: "list_displays" }
  | { kind: "capture_screen"; displayId: string }
  | { kind: "list_windows" }
  | { kind: "inspect_window"; windowId: string }
  | { kind: "focus_window"; windowId: string }
  | { kind: "move_mouse"; x: number; y: number; displayId?: string }
  | { kind: "drag"; fromX: number; fromY: number; toX: number; toY: number; displayId?: string }
  | { kind: "click"; x: number; y: number; displayId?: string; button?: "left" | "right" | "middle"; clicks?: 1 | 2 }
  | { kind: "type_text"; text: string }
  | { kind: "press_key"; key: string }
  | { kind: "scroll"; x: number; y: number; displayId?: string; deltaX?: number; deltaY: number }
  | { kind: "launch_app"; appId: string }
  | { kind: "open_url"; url: string }
  | { kind: "move_file"; sourceId: string; destination: string }
  | { kind: "delete_file"; fileId: string }
  | { kind: "send_message"; targetId: string; text: string }
  | { kind: "purchase"; itemId: string }
  | { kind: "change_security"; settingId: string; value: boolean };

export type DesktopPolicyMode = "smart_auto" | "ask_first" | "read_only";

export interface DesktopPolicyDecision {
  outcome: "allow" | "ask" | "deny";
  reason: "read_allowed" | "routine_auto_approved" | "irreversible_confirmation" | "ask_first" | "read_only";
}

const IRREVERSIBLE = new Set<DesktopAction["kind"]>([
  "delete_file", "send_message", "purchase", "change_security",
]);

const READ_ONLY = new Set<DesktopAction["kind"]>([
  "list_displays", "capture_screen", "list_windows", "inspect_window",
]);

const ROUTINE = new Set<DesktopAction["kind"]>([
  "focus_window", "move_mouse", "drag", "click", "type_text", "press_key", "scroll",
  "launch_app", "open_url", "move_file",
]);

const ALLOWED_KEYS = new Set([
  "ENTER", "ESC", "TAB", "SPACE", "BACKSPACE", "DELETE", "UP", "DOWN",
  "LEFT", "RIGHT", "HOME", "END", "PAGEUP", "PAGEDOWN",
  "CTRL+A", "CTRL+C", "CTRL+V", "CTRL+X", "CTRL+Z", "CTRL+Y",
  "CTRL+S", "CTRL+F", "CTRL+L", "ALT+TAB", "ALT+F4", "WIN+D",
]);

function finiteCoordinate(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 100_000;
}

export function desktopActionRisk(action: DesktopAction): DesktopRisk {
  if (IRREVERSIBLE.has(action.kind)) return "irreversible";
  if (READ_ONLY.has(action.kind)) return "read";
  if (ROUTINE.has(action.kind)) return "routine";
  // Fail closed if a future action kind is added without a classification.
  return "irreversible";
}

/** The selected smart-autonomy policy: routine actions run; consequential ones ask. */
export function decideDesktopAction(mode: DesktopPolicyMode, action: DesktopAction): DesktopPolicyDecision {
  const risk = desktopActionRisk(action);
  if (risk === "read") return { outcome: "allow", reason: "read_allowed" };
  if (mode === "read_only") return { outcome: "deny", reason: "read_only" };
  if (risk === "irreversible") return { outcome: "ask", reason: "irreversible_confirmation" };
  if (mode === "smart_auto") return { outcome: "allow", reason: "routine_auto_approved" };
  return { outcome: "ask", reason: "ask_first" };
}

/** Strict validation before any action crosses into the Windows host. */
export function validateDesktopAction(value: unknown): DesktopAction {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Desktop action must be an object.");
  }
  const action = value as Record<string, unknown>;
  const nonEmpty = (key: string, max = 2_000): string => {
    const entry = action[key];
    if (typeof entry !== "string" || entry.trim() === "" || entry.length > max) {
      throw new Error(`Invalid desktop action field: ${key}.`);
    }
    return entry;
  };
  const coordinate = (key: string): number => {
    const entry = action[key];
    if (typeof entry !== "number" || !finiteCoordinate(entry)) {
      throw new Error(`Invalid desktop coordinate: ${key}.`);
    }
    return entry;
  };
  switch (action.kind) {
    case "list_displays":
    case "list_windows":
      return { kind: action.kind };
    case "capture_screen":
      return { kind: "capture_screen", displayId: nonEmpty("displayId", 256) };
    case "inspect_window":
    case "focus_window":
      return { kind: action.kind, windowId: nonEmpty("windowId", 256) };
    case "move_mouse":
      return { kind: "move_mouse", x: coordinate("x"), y: coordinate("y"), ...(action.displayId === undefined ? {} : { displayId: nonEmpty("displayId", 256) }) };
    case "drag":
      return { kind: "drag", fromX: coordinate("fromX"), fromY: coordinate("fromY"), toX: coordinate("toX"), toY: coordinate("toY"), ...(action.displayId === undefined ? {} : { displayId: nonEmpty("displayId", 256) }) };
    case "click": {
      const button = action.button ?? "left";
      const clicks = action.clicks ?? 1;
      if (button !== "left" && button !== "right" && button !== "middle") throw new Error("Invalid mouse button.");
      if (clicks !== 1 && clicks !== 2) throw new Error("Only single or double click is supported.");
      return { kind: "click", x: coordinate("x"), y: coordinate("y"), ...(action.displayId === undefined ? {} : { displayId: nonEmpty("displayId", 256) }), button, clicks };
    }
    case "type_text":
      return { kind: "type_text", text: nonEmpty("text", 20_000) };
    case "press_key": {
      const key = nonEmpty("key", 32).toUpperCase();
      if (!ALLOWED_KEYS.has(key)) throw new Error("Keyboard shortcut is not on the allowlist.");
      return { kind: "press_key", key };
    }
    case "scroll": {
      const deltaY = action.deltaY;
      const deltaX = action.deltaX ?? 0;
      if (typeof deltaY !== "number" || !Number.isFinite(deltaY) || Math.abs(deltaY) > 5_000 ||
          typeof deltaX !== "number" || !Number.isFinite(deltaX) || Math.abs(deltaX) > 5_000) {
        throw new Error("Invalid scroll distance.");
      }
      return { kind: "scroll", x: coordinate("x"), y: coordinate("y"), ...(action.displayId === undefined ? {} : { displayId: nonEmpty("displayId", 256) }), deltaX, deltaY };
    }
    case "launch_app":
      return { kind: "launch_app", appId: nonEmpty("appId", 256) };
    case "open_url": {
      const raw = nonEmpty("url", 4_096);
      let parsed: URL;
      try { parsed = new URL(raw); } catch { throw new Error("Invalid URL."); }
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("Only HTTP(S) URLs may be opened.");
      return { kind: "open_url", url: parsed.toString() };
    }
    case "move_file":
      return { kind: "move_file", sourceId: nonEmpty("sourceId", 256), destination: nonEmpty("destination", 4_096) };
    case "delete_file":
      return { kind: "delete_file", fileId: nonEmpty("fileId", 256) };
    case "send_message":
      return { kind: "send_message", targetId: nonEmpty("targetId", 256), text: nonEmpty("text", 20_000) };
    case "purchase":
      return { kind: "purchase", itemId: nonEmpty("itemId", 256) };
    case "change_security":
      if (typeof action.value !== "boolean") throw new Error("Security setting value must be boolean.");
      return { kind: "change_security", settingId: nonEmpty("settingId", 256), value: action.value };
    default:
      throw new Error("Unknown desktop action.");
  }
}
