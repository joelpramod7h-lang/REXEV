import { app, desktopCapturer, dialog, nativeImage, screen, shell, type BrowserWindow } from "electron";
import fs from "node:fs";
import path from "node:path";
import {
  decideDesktopAction, validateDesktopAction, type DesktopAction, type DesktopPolicyMode,
} from "../shared/desktop-control";
import { executeWindowsDesktopAction } from "../runtime/windows-desktop-control";
import { captureWindowsDisplay } from "../runtime/windows-screen-capture";

function containsVisiblePixels(bitmap: Buffer): boolean {
  // Electron bitmaps are BGRA. Ignore alpha and reject only an all-near-black frame.
  for (let index = 0; index + 3 < bitmap.length; index += 4) {
    if (bitmap[index] > 12 || bitmap[index + 1] > 12 || bitmap[index + 2] > 12) return true;
  }
  return false;
}

export interface DesktopControlStatus {
  active: boolean;
  platform: string;
  displays: Array<{ id: string; label: string; width: number; height: number; scaleFactor: number; bounds: { x: number; y: number; width: number; height: number } }>;
  lastActionAt: string | null;
}

export class DesktopControlService {
  private active = false;
  private lastActionAt: string | null = null;
  private recentActions: number[] = [];
  private readonly mode: DesktopPolicyMode = "smart_auto";
  private readonly activeControllers = new Set<AbortController>();
  private readonly captureScales = new Map<string, { x: number; y: number }>();

  status(): DesktopControlStatus {
    const displays = screen.getAllDisplays().map((display, index) => ({
      id: String(display.id),
      label: index === 0 ? "Primary display" : `Display ${index + 1}`,
      width: display.size.width,
      height: display.size.height,
      scaleFactor: display.scaleFactor,
      bounds: { ...display.bounds },
    }));
    return { active: this.active, platform: process.platform, displays, lastActionAt: this.lastActionAt };
  }

  setActive(active: boolean): DesktopControlStatus {
    this.active = active;
    if (!active) { this.recentActions = []; this.captureScales.clear(); this.abortRunningActions(); }
    return this.status();
  }

  async execute(raw: unknown, owner: BrowserWindow): Promise<{ ok: boolean; result?: unknown; message?: string; requiresConfirmation?: boolean }> {
    const action = validateDesktopAction(raw);
    const decision = decideDesktopAction(this.mode, action);
    if (decision.outcome === "deny") return { ok: false, message: "Computer control is read-only." };
    if (!this.active && action.kind !== "list_displays" && action.kind !== "list_windows") {
      return { ok: false, message: "Turn on Computer Control first." };
    }
    if (decision.outcome === "ask") {
      const answer = await dialog.showMessageBox(owner, {
        type: "warning",
        title: "Confirm computer action",
        message: `REXEV wants to perform: ${action.kind.replaceAll("_", " ")}`,
        detail: "This action may have consequences outside REXEV. It will not run unless you explicitly approve it.",
        buttons: ["Cancel", "Approve this action"],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (answer.response !== 1) return { ok: false, message: "Cancelled." };
      return { ok: false, requiresConfirmation: true, message: "This action type is not yet supported by the Windows execution backend." };
    }
    const now = Date.now();
    this.recentActions = this.recentActions.filter((time) => now - time < 10_000);
    if (this.recentActions.length >= 40) return { ok: false, message: "Computer control rate limit reached. Wait a few seconds." };
    this.recentActions.push(now);

    const controller = new AbortController();
    this.activeControllers.add(controller);
    try {
    let result: unknown;
    if (action.kind === "list_displays") {
      result = this.status().displays;
    } else if (action.kind === "capture_screen") {
      const display = screen.getAllDisplays().find((candidate) => String(candidate.id) === action.displayId);
      if (!display) return { ok: false, message: "Display not found." };
      const sources = await desktopCapturer.getSources({
        types: ["screen"],
        thumbnailSize: { width: 1600, height: 1000 },
      });
      if (controller.signal.aborted) return { ok: false, message: "Computer action cancelled." };
      const source = sources.find((candidate) => candidate.display_id === action.displayId);
      if (!source) return { ok: false, message: "Display not found." };
      let captured = source.thumbnail;
      let captureSize = captured.getSize();
      let captureMethod: "electron" | "windows-gdi" = "electron";
      if (captured.isEmpty() || !containsVisiblePixels(captured.toBitmap())) {
        // DXGI thumbnails can be all-black on some Windows/GPU configurations.
        // Fall back to GDI CopyFromScreen and validate the actual PNG bytes.
        const png = await captureWindowsDisplay(display.bounds, display.scaleFactor, controller.signal);
        if (controller.signal.aborted) return { ok: false, message: "Computer action cancelled." };
        captured = nativeImage.createFromBuffer(png);
        captureMethod = "windows-gdi";
        if (captured.isEmpty() || !containsVisiblePixels(captured.toBitmap())) {
          return { ok: false, message: "Screen capture returned an all-black frame from both Electron and Windows GDI. No screenshot was reported as successful." };
        }
        captureSize = captured.getSize();
      }
      this.captureScales.set(action.displayId, {
        x: (display.size.width * display.scaleFactor) / captureSize.width,
        y: (display.size.height * display.scaleFactor) / captureSize.height,
      });
      result = { displayId: action.displayId, image: captured.toDataURL(), width: captureSize.width, height: captureSize.height, verified: true, captureMethod };
    } else if (action.kind === "open_url") {
      const url = new URL(action.url);
      if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, message: "Only web links can be opened." };
      await shell.openExternal(url.toString());
      result = { ok: true };
    } else if (action.kind === "launch_app" || action.kind === "list_windows" || action.kind === "inspect_window" ||
      action.kind === "focus_window" || action.kind === "move_mouse" || action.kind === "drag" ||
      action.kind === "click" || action.kind === "type_text" || action.kind === "press_key" || action.kind === "scroll") {
      if (process.platform !== "win32") return { ok: false, message: "Windows computer control is only available on Windows." };
      let prepared: DesktopAction = action;
      if (action.kind === "move_mouse" || action.kind === "click" || action.kind === "scroll" || action.kind === "drag") {
        const display = screen.getAllDisplays().find((candidate) => String(candidate.id) === (action.displayId ?? String(screen.getPrimaryDisplay().id)));
        if (!display) return { ok: false, message: "Display not found for the requested coordinates." };
        const displayId = action.displayId ?? String(screen.getPrimaryDisplay().id);
        const scale = this.captureScales.get(displayId);
        if (!scale) return { ok: false, message: "Capture this display before sending screen coordinates." };
        const offsetX = display.bounds.x * display.scaleFactor;
        const offsetY = display.bounds.y * display.scaleFactor;
        if (action.kind === "drag") {
          prepared = {
            ...action,
            fromX: Math.round(action.fromX * scale.x + offsetX),
            fromY: Math.round(action.fromY * scale.y + offsetY),
            toX: Math.round(action.toX * scale.x + offsetX),
            toY: Math.round(action.toY * scale.y + offsetY),
          };
        } else {
          prepared = {
            ...action,
            x: Math.round(action.x * scale.x + offsetX),
            y: Math.round(action.y * scale.y + offsetY),
          } as DesktopAction;
        }
      }
      result = await executeWindowsDesktopAction(prepared, controller.signal);
      if (controller.signal.aborted) return { ok: false, message: "Computer action cancelled." };
    } else {
      return { ok: false, message: "This action is not supported by the current desktop backend." };
    }
    this.lastActionAt = new Date().toISOString();
    await this.audit(action, true);
    return { ok: true, result };
    } finally {
      this.activeControllers.delete(controller);
    }
  }

  async stop(): Promise<DesktopControlStatus> {
    this.active = false;
    this.recentActions = [];
    this.abortRunningActions();
    await this.audit({ kind: "stop" }, true);
    return this.status();
  }

  private abortRunningActions(): void {
    for (const controller of this.activeControllers) controller.abort();
    this.activeControllers.clear();
  }

  private async audit(action: unknown, ok: boolean): Promise<void> {
    try {
      const file = path.join(app.getPath("userData"), "computer-control-audit.jsonl");
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      const line = JSON.stringify({ at: new Date().toISOString(), action, ok }) + "\n";
      const stat = await fs.promises.stat(file).catch(() => null);
      if (stat && stat.size > 512_000) await fs.promises.writeFile(file, "");
      await fs.promises.appendFile(file, line, "utf8");
    } catch (error) {
      console.error("Could not write computer-control audit record", error);
    }
  }
}
