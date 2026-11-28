import { readFile } from "node:fs/promises";
import { resolve, join } from "node:path";

const RISKS = new Set(["low", "moderate", "high", "critical"]);
const SCOPES = new Set([
  "filesystem:read", "filesystem:write", "network:fetch", "network:connect",
  "studio:read", "studio:write", "desktop:control", "secrets:use",
]);
const ID_RE = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+){2,}$/;
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const TOOL_RE = /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/;
const ENV_RE = /^[A-Z][A-Z0-9_]{0,63}$/;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}
function isHttpUrl(value) {
  try { const url = new URL(value); return url.protocol === "https:"; } catch { return false; }
}

export function validateManifest(value) {
  const issues = [];
  const issue = (path, message) => issues.push({ path, message });
  if (!isRecord(value)) return { valid: false, issues: [{ path: "$", message: "Manifest must be a JSON object." }] };
  if (value.schemaVersion !== 1) issue("schemaVersion", "Expected schemaVersion 1.");
  if (!nonEmpty(value.id) || !ID_RE.test(value.id)) issue("id", "Use a reverse-domain identifier such as com.example.my-plugin.");
  for (const key of ["name", "description", "publisher", "license"]) {
    if (!nonEmpty(value[key])) issue(key, "This field is required and must be a non-empty string.");
  }
  if (!nonEmpty(value.version) || !SEMVER_RE.test(value.version)) issue("version", "Use a semantic version such as 1.0.0.");
  if (value.homepage !== undefined && (!nonEmpty(value.homepage) || !isHttpUrl(value.homepage))) issue("homepage", "Use an HTTPS URL.");
  if (value.repository !== undefined && (!nonEmpty(value.repository) || !isHttpUrl(value.repository))) issue("repository", "Use an HTTPS URL.");

  const runtime = value.runtime;
  if (!isRecord(runtime)) issue("runtime", "Runtime configuration is required.");
  else {
    if (runtime.type !== "mcp-stdio") issue("runtime.type", "Only mcp-stdio plugins are supported in SDK v1.");
    if (!nonEmpty(runtime.command)) issue("runtime.command", "Provide an executable command.");
    if (!Array.isArray(runtime.args) || runtime.args.some((arg) => typeof arg !== "string")) issue("runtime.args", "Args must be an array of strings.");
    if (runtime.env !== undefined) {
      if (!Array.isArray(runtime.env)) issue("runtime.env", "Environment declarations must be an array.");
      else {
        const names = new Set();
        runtime.env.forEach((entry, index) => {
          const p = `runtime.env[${index}]`;
          if (!isRecord(entry)) { issue(p, "Expected an environment variable declaration."); return; }
          if (!nonEmpty(entry.name) || !ENV_RE.test(entry.name)) issue(`${p}.name`, "Use an uppercase environment variable name.");
          else if (names.has(entry.name)) issue(`${p}.name`, "Environment variable names must be unique.");
          else names.add(entry.name);
          if (!nonEmpty(entry.description)) issue(`${p}.description`, "Describe why this variable is needed.");
          if (typeof entry.required !== "boolean") issue(`${p}.required`, "Required must be true or false.");
        });
      }
    }
  }

  const permissionIds = new Set();
  if (!Array.isArray(value.permissions)) issue("permissions", "Permissions must be an array; use [] when none are required.");
  else value.permissions.forEach((entry, index) => {
    const p = `permissions[${index}]`;
    if (!isRecord(entry)) { issue(p, "Expected a permission declaration."); return; }
    if (!nonEmpty(entry.id) || !/^[a-z][a-z0-9-]{1,47}$/.test(entry.id)) issue(`${p}.id`, "Use a short lowercase permission id.");
    else if (permissionIds.has(entry.id)) issue(`${p}.id`, "Permission ids must be unique.");
    else permissionIds.add(entry.id);
    if (!nonEmpty(entry.description)) issue(`${p}.description`, "Explain what this permission allows.");
    if (!SCOPES.has(entry.scope)) issue(`${p}.scope`, "Unknown permission scope.");
    if (!RISKS.has(entry.risk)) issue(`${p}.risk`, "Risk must be low, moderate, high or critical.");
  });

  if (!Array.isArray(value.tools)) issue("tools", "Tools must be an array; use [] when the server exposes tools dynamically.");
  else {
    const toolNames = new Set();
    value.tools.forEach((entry, index) => {
      const p = `tools[${index}]`;
      if (!isRecord(entry)) { issue(p, "Expected a tool declaration."); return; }
      if (!nonEmpty(entry.name) || !TOOL_RE.test(entry.name)) issue(`${p}.name`, "Use a tool name with letters, numbers and underscores (max 64 characters).");
      else if (toolNames.has(entry.name)) issue(`${p}.name`, "Tool names must be unique.");
      else toolNames.add(entry.name);
      if (!nonEmpty(entry.description)) issue(`${p}.description`, "Describe what the tool does.");
      if (!RISKS.has(entry.risk)) issue(`${p}.risk`, "Risk must be low, moderate, high or critical.");
      if (!Array.isArray(entry.permissions) || entry.permissions.some((id) => typeof id !== "string" || !permissionIds.has(id))) {
        issue(`${p}.permissions`, "Every tool permission must reference a declared permission id.");
      }
    });
  }
  return { valid: issues.length === 0, issues };
}

export async function readManifest(directory = process.cwd()) {
  const file = join(resolve(directory), "rexev-plugin.json");
  const manifest = JSON.parse(await readFile(file, "utf8"));
  return { manifest, result: validateManifest(manifest) };
}

export function createMcpDescriptor(manifest) {
  const result = validateManifest(manifest);
  if (!result.valid) throw new TypeError(`Invalid REXEV plugin manifest: ${result.issues.map((entry) => `${entry.path}: ${entry.message}`).join("; ")}`);
  return {
    name: `plugin-${manifest.id.replace(/[^a-z0-9-]/g, "-")}`,
    transport: "stdio",
    command: manifest.runtime.command,
    args: [...manifest.runtime.args],
    newTools: "review",
    toolRisk: Object.fromEntries(manifest.tools.map((tool) => [tool.name, tool.risk])),
  };
}
