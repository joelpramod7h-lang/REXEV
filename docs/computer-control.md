# Built-in computer control

REXEV's computer-control agent runs inside the desktop app. It uses Electron's main process as the trusted host and keeps desktop capture and input on the user's computer.

## What it can do

When Computer Control is enabled in **Settings → Computer Control**, the agent can:

- Enumerate displays and capture a display screenshot.
- Enumerate and inspect windows, including visible window titles and process IDs.
- Focus an existing window.
- Move the pointer to a bounded display coordinate.
- Click at bounded display coordinates (left, right or middle; single or double click).
- Drag from one bounded display coordinate to another with a controlled pointer path.
- Type bounded text and press an allowlisted keyboard shortcut.
- Scroll at a bounded position.
- Launch the supported applications: Explorer, Notepad, Calculator, Paint and Task Manager.
- Open an HTTP or HTTPS URL in the system browser.

The agent can use screenshots as visual context. It can take a screenshot, inspect what is on screen, interact, and capture again to verify the result. When an action is cancelled or emergency stop aborts the Windows input process, REXEV sends best-effort mouse-button and modifier-key release events so an interrupted drag or shortcut does not leave an input held down. On Windows, Electron's screen thumbnail is checked for an all-black frame; if it is empty or black, REXEV falls back to Windows GDI screen capture and validates the PNG and sampled pixels before reporting success. If both capture paths return black, the action fails with an explicit diagnostic rather than presenting a black image as a successful screenshot.

## Safety controls

- Computer Control is **off until the user enables it**.
- The Settings page has an emergency stop that disables further desktop actions.
- The main process validates action names and inputs; the renderer cannot invoke arbitrary shell commands through this interface.
- Keyboard shortcuts are allowlisted and coordinates, text sizes, click counts and scroll distances are bounded.
- Only HTTP(S) URLs are opened.
- The agent tool exposes only implemented actions. File deletion, file moves, sending messages, purchases and security-setting changes are not exposed as direct agent actions.
- Before consequential actions performed through a visible app (for example, deleting, sending, purchasing or publishing), the agent is instructed to explain the exact effect and ask the user to confirm. The model must not treat a generic click or keypress as proof that an action is harmless.

## Privacy

Display capture and window enumeration happen locally in the Electron main process. Screenshots may be passed to the selected model provider as visual input when the agent needs to reason about the screen. Do not capture or share sensitive windows unless you intend the connected model provider to see them.

## Current scope and limitations

This is a visual desktop-control layer, not a general remote shell or unrestricted file-system API. It does not currently provide direct filesystem browsing/read/write tools, arbitrary PowerShell execution, unattended account sign-in, or direct APIs for purchases and messages. The agent can open Explorer and interact with visible applications using the same screenshot/mouse/keyboard loop.

A desktop action can be blocked if Windows denies the input, the target window disappears, the emergency stop is activated, or the user has not enabled Computer Control.

## Verification

The desktop package's typecheck and full test suite cover the policy, action validation, Windows execution service, emergency-stop behavior, agent tool routing and screenshot handoff. Run from `apps/desktop`:

```powershell
npm run typecheck
npm test
npm run build
npm run smoke:electron
npm run smoke:desktop-control
```
