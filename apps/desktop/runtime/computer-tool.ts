import type { DesktopAction } from "../shared/desktop-control";
import { validateDesktopAction } from "../shared/desktop-control";
import type { WorkbenchMcpTool } from "./workbench-mcp-server";

export const COMPUTER_CONTROL_TOOL_NAME = "computer_control";

export function computerControlToolDefinition(): WorkbenchMcpTool {
  return {
    name: COMPUTER_CONTROL_TOOL_NAME,
    description: "See and operate the user's Windows desktop. Use list_displays, capture_screen and list_windows to inspect; then focus_window, move_mouse, click, drag, type_text, press_key, scroll, launch_app or open_url for routine tasks. Capture a fresh screenshot after meaningful actions and verify the visible result. Mouse coordinates are display-local screenshot pixels; drag uses fromX/fromY and toX/toY. Computer Control must be enabled by the user in REXEV Settings. Never use arbitrary shell commands. Before deletion, message sending, purchases, security changes, account changes or public publishing, explain the exact effect and ask the user to confirm. Do not assume a click or keypress is harmless when it submits, deletes or publishes.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: [
            "list_displays", "capture_screen", "list_windows", "inspect_window",
            "focus_window", "move_mouse", "click", "drag", "type_text", "press_key", "scroll",
            "launch_app", "open_url",
          ],
        },
        displayId: { type: "string", description: "Display ID for capture_screen." },
        windowId: { type: "string", description: "Window ID for inspect_window or focus_window." },
        x: { type: "number", description: "Display-local screenshot X coordinate." },
        y: { type: "number", description: "Display-local screenshot Y coordinate." },
        fromX: { type: "number", description: "Drag start X coordinate." },
        fromY: { type: "number", description: "Drag start Y coordinate." },
        toX: { type: "number", description: "Drag end X coordinate." },
        toY: { type: "number", description: "Drag end Y coordinate." },
        button: { type: "string", enum: ["left", "right", "middle"] },
        clicks: { type: "integer", enum: [1, 2] },
        text: { type: "string", description: "Text to type or message content." },
        key: { type: "string", description: "Allowed key or shortcut, e.g. CTRL+L or ENTER." },
        deltaX: { type: "number" },
        deltaY: { type: "number" },
        appId: { type: "string", description: "Safe app ID: explorer, notepad, calculator, paint, task_manager." },
        url: { type: "string", description: "HTTP(S) URL." },
        sourceId: { type: "string" },
        destination: { type: "string" },
        fileId: { type: "string" },
        targetId: { type: "string" },
        itemId: { type: "string" },
        settingId: { type: "string" },
        value: { type: "boolean" },
      },
      required: ["action"],
    },
  };
}

const SUPPORTED_COMPUTER_ACTIONS = new Set([
  "list_displays", "capture_screen", "list_windows", "inspect_window",
  "focus_window", "move_mouse", "click", "drag", "type_text", "press_key", "scroll", "launch_app", "open_url",
]);

export function parseComputerControlToolInput(args: Record<string, unknown>): DesktopAction {
  if (typeof args.action !== "string") throw new Error("computer_control requires an action name.");
  if (!SUPPORTED_COMPUTER_ACTIONS.has(args.action)) throw new Error("That computer action is not currently supported.");
  const { action, ...parameters } = args;
  return validateDesktopAction({ kind: action, ...parameters });
}
