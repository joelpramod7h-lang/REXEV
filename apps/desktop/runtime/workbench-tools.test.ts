import assert from "node:assert/strict";
import test from "node:test";
import type { SkillLibrary } from "./skill-library";
import type { PlannerContext } from "./run-engine";
import { MAX_WORKBENCH_TOOLS } from "./workbench-mcp-server";
import { createWorkbenchToolInvoker, workbenchMcpTools, workbenchToolNames } from "./workbench-tools";

const SKILLS: SkillLibrary = {
  catalog: [],
  load: async (name, resource = "SKILL.md") => ({ name, resource, content: "# Test skill" }),
};

test("computer_control is validated, routed through the run policy, and returns screen images to vision models", async () => {
  const calls: Array<{ tool: string; args: Record<string, unknown> }> = [];
  const picture = { data: "c2NyZWVu", mediaType: "image/png" as const };
  const context = {
    signal: new AbortController().signal,
    call: async (tool: string, args: Record<string, unknown>) => {
      calls.push({ tool, args });
      return { ok: true, data: { displayId: "1" }, text: "Screen captured.", images: [picture], httpStatus: 200, durationMs: 2 };
    },
  } as unknown as PlannerContext;
  const invoke = createWorkbenchToolInvoker(context, {
    skillLibrary: SKILLS,
    computerControl: true,
    skills: () => ({} as never),
    escapeResult: "none",
    settled: () => false,
    fail: () => undefined,
  });
  const result = await invoke("computer_control", { action: "capture_screen", displayId: "1" });
  assert.deepEqual(calls, [{ tool: "computer_control", args: { action: "capture_screen", displayId: "1" } }]);
  assert.deepEqual(result, { ok: true, text: "Screen captured.", images: [picture] });
  const invalid = await invoke("computer_control", { action: "run_arbitrary_shell" });
  assert.equal(invalid.ok, false);
  assert.equal(calls.length, 1);
});

test("the image tool is announced only while an image source is on, after Blender and before the clip and MCP tools", () => {
  assert.deepEqual(workbenchToolNames({ skillLibrary: SKILLS }), ["roblox_studio", "load_skill", "resolve_icon", "update_task_list", "ask_user", "open_link"]);
  assert.deepEqual(workbenchToolNames({ skillLibrary: SKILLS, imageGeneration: true }), [
    "roblox_studio", "load_skill", "resolve_icon", "update_task_list", "ask_user", "open_link", "image",
  ]);
  const everything = { skillLibrary: SKILLS, computerControl: true, blender: true, imageGeneration: true, referenceClips: true, externalMcp: true };
  assert.deepEqual(workbenchToolNames(everything), [
    "roblox_studio", "computer_control", "load_skill", "resolve_icon", "update_task_list", "ask_user", "open_link", "blender", "image", "reference_clip", "external_mcp",
  ]);
  // The definitions follow the names, and all of them fit the workbench server.
  assert.deepEqual(workbenchMcpTools(everything).map((tool) => tool.name), workbenchToolNames(everything));
  assert.ok(workbenchToolNames(everything).length <= MAX_WORKBENCH_TOOLS);
});
