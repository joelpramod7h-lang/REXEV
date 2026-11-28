import test from "node:test";
import assert from "node:assert/strict";
import { validateManifest, createMcpDescriptor } from "../src/index.mjs";

const valid = {
  schemaVersion: 1, id: "com.example.hello", name: "Hello", version: "1.2.3",
  description: "A sample extension.", publisher: "Example", license: "MIT",
  runtime: { type: "mcp-stdio", command: "node", args: ["index.js"] },
  permissions: [{ id: "read-project", description: "Read selected project files.", scope: "filesystem:read", risk: "moderate" }],
  tools: [{ name: "read_file", description: "Read a selected file.", risk: "moderate", permissions: ["read-project"] }],
};

test("accepts a well-formed MCP plugin manifest", () => {
  assert.deepEqual(validateManifest(valid), { valid: true, issues: [] });
});

test("rejects unsupported runtime types and invalid semver", () => {
  const result = validateManifest({ ...valid, version: "latest", runtime: { ...valid.runtime, type: "javascript" } });
  assert.equal(result.valid, false);
  assert.ok(result.issues.some((entry) => entry.path === "version"));
  assert.ok(result.issues.some((entry) => entry.path === "runtime.type"));
});

test("rejects undeclared tool permissions and duplicate tool names", () => {
  const result = validateManifest({ ...valid, tools: [
    ...valid.tools,
    { name: "read_file", description: "Duplicate", risk: "low", permissions: ["missing"] },
  ] });
  assert.ok(result.issues.some((entry) => entry.path === "tools[1].name"));
  assert.ok(result.issues.some((entry) => entry.path === "tools[1].permissions"));
});

test("rejects unknown permission scopes and duplicate environment variables", () => {
  const result = validateManifest({
    ...valid,
    permissions: [{ ...valid.permissions[0], scope: "system:root" }],
    runtime: { ...valid.runtime, env: [
      { name: "TOKEN", description: "Access token", required: true },
      { name: "TOKEN", description: "Duplicate", required: false },
    ] },
  });
  assert.ok(result.issues.some((entry) => entry.path === "permissions[0].scope"));
  assert.ok(result.issues.some((entry) => entry.path === "runtime.env[1].name"));
});

test("descriptor starts tools in review mode and keeps only declared metadata", () => {
  const descriptor = createMcpDescriptor(valid);
  assert.equal(descriptor.newTools, "review");
  assert.equal(descriptor.transport, "stdio");
  assert.deepEqual(descriptor.toolRisk, { read_file: "moderate" });
  assert.equal("env" in descriptor, false);
});

test("does not build a descriptor from an invalid manifest", () => {
  assert.throws(() => createMcpDescriptor({ ...valid, id: "bad" }), /Invalid REXEV plugin manifest/);
});
