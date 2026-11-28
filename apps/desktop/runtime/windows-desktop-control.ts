import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { DesktopAction } from "../shared/desktop-control";

export interface DesktopWindowInfo {
  id: string;
  title: string;
  processId: number;
  visible: boolean;
}

const POWERSHELL = String.raw`
$ErrorActionPreference = 'Stop'
$payload = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('__PAYLOAD__')) | ConvertFrom-Json
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class REXEVWin32 {
 [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public InputUnion U; }
 [StructLayout(LayoutKind.Explicit)] public struct InputUnion { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
 [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx,dy; public uint mouseData,dwFlags,time; public IntPtr extra; }
 [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort wVk,wScan; public uint dwFlags,time; public IntPtr extra; }
 public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
 [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lp);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern uint SendInput(uint n, INPUT[] inputs, int size);
}
'@
function Send-Key([int]$vk, [bool]$ctrl=$false, [bool]$alt=$false, [bool]$win=$false) {
 $items = New-Object System.Collections.Generic.List[REXEVWin32+INPUT]
 foreach($modifier in @(@(0x11,$ctrl),@(0x12,$alt),@(0x5B,$win))) {
  if($modifier[1]) { $i=New-Object REXEVWin32+INPUT; $i.type=1; $i.U.ki.wVk=[uint16]$modifier[0]; $items.Add($i) }
 }
 $down=New-Object REXEVWin32+INPUT; $down.type=1; $down.U.ki.wVk=[uint16]$vk; $items.Add($down)
 $up=New-Object REXEVWin32+INPUT; $up.type=1; $up.U.ki.wVk=[uint16]$vk; $up.U.ki.dwFlags=2; $items.Add($up)
 foreach($modifier in @(@(0x5B,$win),@(0x12,$alt),@(0x11,$ctrl))) {
  if($modifier[1]) { $i=New-Object REXEVWin32+INPUT; $i.type=1; $i.U.ki.wVk=[uint16]$modifier[0]; $i.U.ki.dwFlags=2; $items.Add($i) }
 }
 [void][REXEVWin32]::SendInput([uint32]$items.Count,$items.ToArray(),[Runtime.InteropServices.Marshal]::SizeOf([type][REXEVWin32+INPUT]))
}
$result = $null
switch ($payload.kind) {
 'list_windows' {
  $list = New-Object System.Collections.Generic.List[object]
  [REXEVWin32]::EnumWindows({ param($h,$l)
    $sb=New-Object Text.StringBuilder 512
    [void][REXEVWin32]::GetWindowText($h,$sb,$sb.Capacity)
    $title=$sb.ToString().Trim()
    if($title.Length -gt 0) { $processId=0; [void][REXEVWin32]::GetWindowThreadProcessId($h,[ref]$processId); $list.Add(@{id=$h.ToInt64().ToString();title=$title;processId=$processId;visible=[REXEVWin32]::IsWindowVisible($h)}) }
    return $true
  },[IntPtr]::Zero) | Out-Null
  $result=$list.ToArray()
 }
 'inspect_window' {
  $h=[IntPtr]::new([int64]$payload.windowId); $sb=New-Object Text.StringBuilder 512
  [void][REXEVWin32]::GetWindowText($h,$sb,$sb.Capacity); $processId=0
  [void][REXEVWin32]::GetWindowThreadProcessId($h,[ref]$processId)
  $result=@{id=$payload.windowId;title=$sb.ToString();processId=$processId;visible=[REXEVWin32]::IsWindowVisible($h)}
 }
 'focus_window' {
  $h=[IntPtr]::new([int64]$payload.windowId)
  [void][REXEVWin32]::ShowWindow($h,9); $ok=[REXEVWin32]::SetForegroundWindow($h)
  $result=@{ok=$ok}
 }
 'move_mouse' {
  $ok=[REXEVWin32]::SetCursorPos([int]$payload.x,[int]$payload.y)
  $result=@{ok=$ok;x=[int]$payload.x;y=[int]$payload.y}
 }
 'drag' {
  [void][REXEVWin32]::SetCursorPos([int]$payload.fromX,[int]$payload.fromY)
  $down=New-Object REXEVWin32+INPUT; $down.type=0; $down.U.mi.dwFlags=2
  [void][REXEVWin32]::SendInput(1,@($down),[Runtime.InteropServices.Marshal]::SizeOf([type][REXEVWin32+INPUT]))
  try {
   $steps=12
   for($step=1;$step -le $steps;$step++){
    $x=[int]($payload.fromX + (($payload.toX-$payload.fromX)*$step/$steps))
    $y=[int]($payload.fromY + (($payload.toY-$payload.fromY)*$step/$steps))
    [void][REXEVWin32]::SetCursorPos($x,$y)
    Start-Sleep -Milliseconds 12
   }
  } finally {
   $up=New-Object REXEVWin32+INPUT; $up.type=0; $up.U.mi.dwFlags=4
   [void][REXEVWin32]::SendInput(1,@($up),[Runtime.InteropServices.Marshal]::SizeOf([type][REXEVWin32+INPUT]))
  }
  $result=@{ok=$true;fromX=[int]$payload.fromX;fromY=[int]$payload.fromY;toX=[int]$payload.toX;toY=[int]$payload.toY}
 }
 'click' {
  [void][REXEVWin32]::SetCursorPos([int]$payload.x,[int]$payload.y)
  $flag=if($payload.button -eq 'right'){2}elseif($payload.button -eq 'middle'){0x20}else{2}
  $up=if($payload.button -eq 'right'){4}elseif($payload.button -eq 'middle'){0x40}else{4}
  if($payload.button -eq 'left'){$flag=2;$up=4}
  if($payload.button -eq 'right'){$flag=8;$up=16}
  if($payload.button -eq 'middle'){$flag=32;$up=64}
  for($n=0;$n -lt [int]$payload.clicks;$n++){
   $a=New-Object REXEVWin32+INPUT; $a.type=0; $a.U.mi.dwFlags=$flag
   $b=New-Object REXEVWin32+INPUT; $b.type=0; $b.U.mi.dwFlags=$up
   [void][REXEVWin32]::SendInput(1,@($a),[Runtime.InteropServices.Marshal]::SizeOf([type][REXEVWin32+INPUT]))
   [void][REXEVWin32]::SendInput(1,@($b),[Runtime.InteropServices.Marshal]::SizeOf([type][REXEVWin32+INPUT]))
  }
  $result=@{ok=$true}
 }
 'type_text' {
  foreach($ch in [string]$payload.text) {
   $d=New-Object REXEVWin32+INPUT; $d.type=1; $d.U.ki.wScan=[uint16][char]$ch; $d.U.ki.dwFlags=4
   $u=New-Object REXEVWin32+INPUT; $u.type=1; $u.U.ki.wScan=[uint16][char]$ch; $u.U.ki.dwFlags=6
   [void][REXEVWin32]::SendInput(1,@($d),[Runtime.InteropServices.Marshal]::SizeOf([type][REXEVWin32+INPUT]))
   [void][REXEVWin32]::SendInput(1,@($u),[Runtime.InteropServices.Marshal]::SizeOf([type][REXEVWin32+INPUT]))
  }
  $result=@{ok=$true}
 }
 'press_key' {
  $key=[string]$payload.key
  $vk=0; $ctrl=$false; $alt=$false; $win=$false
  if($key -match '^CTRL\+'){$ctrl=$true;$key=$key.Substring(5)}
  if($key -match '^ALT\+'){$alt=$true;$key=$key.Substring(4)}
  if($key -match '^WIN\+'){$win=$true;$key=$key.Substring(4)}
  $map=@{ENTER=13;ESC=27;TAB=9;SPACE=32;BACKSPACE=8;DELETE=46;UP=38;DOWN=40;LEFT=37;RIGHT=39;HOME=36;END=35;PAGEUP=33;PAGEDOWN=34;A=65;C=67;V=86;X=88;Z=90;Y=89;S=83;F=70;L=76;F4=115;D=68}
  $vk=$map[$key]; if(!$vk){throw 'Unsupported key'}
  Send-Key $vk $ctrl $alt $win; $result=@{ok=$true}
 }
 'scroll' {
  [void][REXEVWin32]::SetCursorPos([int]$payload.x,[int]$payload.y)
  if([int]$payload.deltaY -ne 0) {
   $d=New-Object REXEVWin32+INPUT; $d.type=0; $d.U.mi.mouseData=[uint32]([int]$payload.deltaY * 120); $d.U.mi.dwFlags=0x800
   [void][REXEVWin32]::SendInput(1,@($d),[Runtime.InteropServices.Marshal]::SizeOf([type][REXEVWin32+INPUT]))
  }
  if([int]$payload.deltaX -ne 0) {
   $h=New-Object REXEVWin32+INPUT; $h.type=0; $h.U.mi.mouseData=[uint32]([int]$payload.deltaX * 120); $h.U.mi.dwFlags=0x1000
   [void][REXEVWin32]::SendInput(1,@($h),[Runtime.InteropServices.Marshal]::SizeOf([type][REXEVWin32+INPUT]))
  }
  $result=@{ok=$true}
 }
 default { throw 'Unsupported desktop operation' }
}
$result | ConvertTo-Json -Depth 6 -Compress
`;

function releaseInputState(): void {
  const script = String.raw`
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class REXEVInputRelease {
 [DllImport("user32.dll")] public static extern void mouse_event(uint flags,uint dx,uint dy,uint data,UIntPtr extra);
 [DllImport("user32.dll")] public static extern void keybd_event(byte key,byte scan,uint flags,UIntPtr extra);
}
'@
foreach($flag in @(0x0004,0x0010,0x0040)){ [REXEVInputRelease]::mouse_event([uint32]$flag,0,0,0,[UIntPtr]::Zero) }
foreach($key in @(0x10,0x11,0x12,0x5B,0x5C)){ [REXEVInputRelease]::keybd_event([byte]$key,0,2,[UIntPtr]::Zero) }
`;
  const child = spawn("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], { windowsHide: true, stdio: "ignore" });
  child.on("error", () => undefined);
  child.unref();
}

function runPowerShell(payload: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64");
  const script = POWERSHELL.replace("__PAYLOAD__", encoded);
  const child = spawn("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], {
    windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  });
  return new Promise((resolve, reject) => {
    let stdout = ""; let stderr = "";
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    };
    const onAbort = () => { child.kill(); releaseInputState(); cleanup(); reject(new Error("Computer action cancelled.")); };
    if (signal?.aborted) { child.kill(); return reject(new Error("Computer action cancelled.")); }
    signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => { child.kill(); cleanup(); reject(new Error("Windows desktop action timed out.")); }, 12_000);
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => { stdout += chunk; if (stdout.length > 100_000) child.kill(); });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk; if (stderr.length > 8_000) child.kill(); });
    child.on("error", (error) => { cleanup(); reject(error); });
    child.on("close", (code) => {
      cleanup();
      if (code !== 0) return reject(new Error((stderr || stdout || "Windows desktop action failed.").slice(0, 2_000)));
      const line = stdout.split(/\r?\n/).filter(Boolean).at(-1);
      if (!line) return resolve(null);
      try { resolve(JSON.parse(line)); } catch { reject(new Error("Windows desktop backend returned invalid data.")); }
    });
  });
}

export async function executeWindowsDesktopAction(action: DesktopAction, signal?: AbortSignal): Promise<unknown> {
  switch (action.kind) {
    case "list_windows": case "inspect_window": case "focus_window":
    case "move_mouse": case "drag": case "click": case "type_text": case "press_key": case "scroll":
      return runPowerShell(action as unknown as Record<string, unknown>, signal);
    case "launch_app": {
      const apps: Record<string, string> = {
        explorer: "explorer.exe", notepad: "notepad.exe", calculator: "calc.exe",
        paint: "mspaint.exe", task_manager: "taskmgr.exe",
      };
      const executable = apps[action.appId];
      if (!executable) throw new Error("That app is not on REXEV's safe launch list.");
      if (signal?.aborted) throw new Error("Computer action cancelled.");
      const child = spawn(executable, [], { detached: true, stdio: "ignore", windowsHide: true });
      child.unref();
      return { ok: true, appId: action.appId };
    }
    default:
      throw new Error("This desktop action is not available in the current Windows backend.");
  }
}

export function createDesktopActionId(): string { return randomUUID(); }
