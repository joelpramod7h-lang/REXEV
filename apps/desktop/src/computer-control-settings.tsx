import { useCallback, useEffect, useState } from "react";
import type { DesktopAction } from "../shared/desktop-control";
import { SettingsGroup, SettingsRow } from "./settings-parts";

type Status = {
  active: boolean;
  platform: string;
  displays: Array<{ id: string; label: string; width: number; height: number; scaleFactor: number; bounds: { x: number; y: number; width: number; height: number } }>;
  lastActionAt: string | null;
};

type ActionResult = { ok: boolean; result?: unknown; message?: string };

export function ComputerControlSettings() {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [windows, setWindows] = useState<Array<{ id: string; title: string; processId: number; visible: boolean }>>([]);
  const [text, setText] = useState("Hello from REXEV");
  const [key, setKey] = useState("CTRL+L");

  const refresh = useCallback(async () => {
    const next = await window.workbenchDesktop?.computer.status();
    if (next) setStatus(next);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const run = async (action: DesktopAction) => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await window.workbenchDesktop?.computer.execute(action) as ActionResult | undefined;
      if (!result) throw new Error("Computer control is unavailable in this build.");
      if (!result.ok) setMessage(result.message ?? "Action failed.");
      else {
        setMessage("Action completed.");
        if (action.kind === "list_windows" && Array.isArray(result.result)) setWindows(result.result as typeof windows);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Computer action failed.");
    } finally {
      setBusy(false);
      await refresh();
    }
  };

  const activate = async (active: boolean) => {
    setBusy(true);
    try {
      const next = await window.workbenchDesktop?.computer.setActive(active);
      if (next) setStatus(next);
      window.dispatchEvent(new Event("rexev-computer-control-status"));
      setMessage(active ? "Computer Control enabled. Routine actions can now run." : "Computer Control disabled.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not change Computer Control state.");
    } finally { setBusy(false); }
  };

  const stop = async () => {
    setBusy(true);
    try {
      const next = await window.workbenchDesktop?.computer.stop();
      if (next) setStatus(next);
      window.dispatchEvent(new Event("rexev-computer-control-status"));
      setMessage("Emergency stop activated. Computer actions are disabled.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Emergency stop failed.");
    } finally { setBusy(false); }
  };

  const capture = async (displayId: string) => {
    setBusy(true);
    try {
      const result = await window.workbenchDesktop?.computer.execute({ kind: "capture_screen", displayId }) as ActionResult | undefined;
      if (result?.ok && typeof result.result === "object" && result.result !== null && "image" in result.result) {
        setScreenshot(String((result.result as { image: string }).image));
        setMessage("Screen captured.");
      } else setMessage(result?.message ?? "Could not capture this display.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Screen capture failed.");
    } finally { setBusy(false); }
  };

  return <>
    <SettingsGroup title="Autonomy" footnote="Smart Auto: REXEV can inspect screens and perform routine actions automatically. Deletion, purchases, sending messages and security changes always require confirmation.">
      <SettingsRow title="Computer Control" detail={status?.active ? "Active — routine desktop actions are enabled." : "Off — desktop changes are blocked."}>
        <button type="button" className={status?.active ? "danger-action" : "small-button"} disabled={busy} onClick={() => void activate(!status?.active)}>
          {status?.active ? "Turn off" : "Enable"}
        </button>
      </SettingsRow>
      <SettingsRow title="Emergency stop" detail="Immediately disable further computer actions.">
        <button type="button" className="danger-action" disabled={busy || !status?.active} onClick={() => void stop()}>Stop now</button>
      </SettingsRow>
    </SettingsGroup>
    <SettingsGroup title="Displays" footnote="Screen images are captured locally by the Electron main process and are not uploaded by this control service.">
      {status?.displays.map((display) => <SettingsRow key={display.id} title={display.label} detail={`${display.width} × ${display.height} · ${display.scaleFactor}× scale`}>
        <button type="button" className="small-button" disabled={busy} onClick={() => void capture(display.id)}>Capture</button>
      </SettingsRow>)}
      {status?.displays.length === 0 && <SettingsRow title="No displays found" detail="Display enumeration is not available." />}
      {screenshot && <div className="computer-preview"><img src={screenshot} alt="Captured desktop" /><button type="button" className="small-button" onClick={() => setScreenshot(null)}>Close preview</button></div>}
    </SettingsGroup>
    <SettingsGroup title="Desktop inspection" footnote="Window titles and process IDs are read locally. REXEV does not inspect hidden window contents.">
      <SettingsRow title="Visible windows" detail={windows.length ? `${windows.length} windows found` : "List the open desktop windows."}>
        <button type="button" className="small-button" disabled={busy} onClick={() => void run({ kind: "list_windows" })}>Refresh list</button>
      </SettingsRow>
      {windows.map((item) => <SettingsRow key={item.id} title={item.title} detail={`PID ${item.processId} · ${item.visible ? "Visible" : "Hidden"}`}>
        <button type="button" className="small-button" disabled={busy || !status?.active} onClick={() => void run({ kind: "focus_window", windowId: item.id })}>Focus</button>
      </SettingsRow>)}
    </SettingsGroup>
    <SettingsGroup title="Action test" footnote="These controls test the same bounded desktop actions exposed to the agent. Click coordinates are physical desktop pixels.">
      <SettingsRow title="Open a safe app" detail="Launch Explorer, Notepad, Calculator, Paint or Task Manager.">
        <button type="button" className="small-button" disabled={busy || !status?.active} onClick={() => void run({ kind: "launch_app", appId: "notepad" })}>Open Notepad</button>
      </SettingsRow>
      <label className="settings-field"><span>Text to type into the focused app</span><input value={text} maxLength={20000} onChange={(event) => setText(event.target.value)} /></label>
      <button type="button" className="small-button" disabled={busy || !status?.active || !text} onClick={() => void run({ kind: "type_text", text })}>Type text</button>
      <label className="settings-field"><span>Allowed keyboard shortcut</span><input value={key} onChange={(event) => setKey(event.target.value)} /></label>
      <button type="button" className="small-button" disabled={busy || !status?.active} onClick={() => void run({ kind: "press_key", key })}>Press key</button>
    </SettingsGroup>
    {message && <p className="custom-message" role="status">{message}</p>}
    <p className="custom-message">Last action: {status?.lastActionAt ?? "None"} · Platform: {status?.platform ?? "Checking…"}</p>
  </>;
}
