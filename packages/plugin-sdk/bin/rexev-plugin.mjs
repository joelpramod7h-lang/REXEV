#!/usr/bin/env node
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, resolve, join } from "node:path";
import { spawnSync } from "node:child_process";
import { readManifest } from "../src/index.mjs";

const [command, targetArg] = process.argv.slice(2);
const target = resolve(targetArg ?? ".");
const slug = (value) => value.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "") || "my-plugin";
function fail(message) { console.error(`rexev-plugin: ${message}`); process.exitCode = 1; }

if (command === "init") {
  try {
    await mkdir(target, { recursive: true });
    const name = slug(basename(target));
    const manifest = {
      schemaVersion: 1,
      id: `com.example.${name}`,
      name: name.split("-").map((part) => part[0].toUpperCase() + part.slice(1)).join(" "),
      version: "0.1.0",
      description: "Describe what your REXEV plugin does.",
      publisher: "Your Name",
      license: "MIT",
      runtime: { type: "mcp-stdio", command: "node", args: ["index.js"] },
      permissions: [],
      tools: [{ name: "hello", description: "Returns a greeting for the supplied name.", risk: "low", permissions: [] }],
    };
    const pkg = {
      name: `rexev-plugin-${name}`, version: "0.1.0", private: false, type: "module",
      description: manifest.description, license: "MIT",
      files: ["index.js", "rexev-plugin.json", "README.md"],
      scripts: { validate: "rexev-plugin validate .", pack: "rexev-plugin pack ." },
      dependencies: { "@modelcontextprotocol/sdk": "^1.12.1", zod: "^3.24.2" },
      devDependencies: { "@rexev/plugin-sdk": "^0.1.0" },
    };
    await writeFile(join(target, "rexev-plugin.json"), `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx" });
    await writeFile(join(target, "package.json"), `${JSON.stringify(pkg, null, 2)}\n`, { flag: "wx" });
    await writeFile(join(target, "index.js"), `// Implement an MCP-compatible stdio server here.\n// REXEV starts this command as a child process; do not assume desktop privileges.\nconsole.error("Replace this starter with your MCP server implementation.");\n`, { flag: "wx" });
    await writeFile(join(target, "README.md"), `# ${manifest.name}\n\nAn MCP-compatible REXEV plugin.\n\n1. Implement the stdio MCP server in \`index.js\`.\n2. Declare every capability in \`rexev-plugin.json\`.\n3. Run the SDK validator before publishing.\n\nDo not put secrets in this package. Declare required environment variable names only.\n\nPublish with \`npm publish --access public\` after reviewing the package contents.\n`, { flag: "wx" });
    console.log(`Created plugin starter in ${target}`);
  } catch (error) { fail(error instanceof Error ? error.message : String(error)); }
} else if (command === "validate") {
  try {
    const { manifest, result } = await readManifest(target);
    if (!result.valid) {
      for (const item of result.issues) console.error(`✗ ${item.path}: ${item.message}`);
      process.exitCode = 1;
    } else {
      console.log(`✓ ${manifest.name} v${manifest.version} (${manifest.id})`);
      console.log(`  ${manifest.permissions.length} permissions · ${manifest.tools.length} declared tools`);
    }
  } catch (error) { fail(error instanceof Error ? error.message : String(error)); }
} else if (command === "pack") {
  try {
    const { manifest, result } = await readManifest(target);
    if (!result.valid) {
      for (const item of result.issues) console.error(`✗ ${item.path}: ${item.message}`);
      process.exitCode = 1;
    } else {
      const pkg = JSON.parse(await readFile(join(target, "package.json"), "utf8"));
      if (pkg.version !== manifest.version) throw new Error("package.json version must match rexev-plugin.json version.");
      if (typeof pkg.name !== "string" || !pkg.name.startsWith("rexev-plugin-")) throw new Error("Package name must start with rexev-plugin-.");
      const npmCli = process.env.npm_execpath;
      const result = npmCli
        ? spawnSync(process.execPath, [npmCli, "pack", "--ignore-scripts"], { cwd: target, stdio: "inherit" })
        : process.platform === "win32"
          ? spawnSync(process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", "npm pack --ignore-scripts"], { cwd: target, stdio: "inherit" })
          : spawnSync("npm", ["pack", "--ignore-scripts"], { cwd: target, stdio: "inherit" });
      if (result.error) throw result.error;
      if (result.status !== 0) process.exitCode = result.status ?? 1;
    }
  } catch (error) { fail(error instanceof Error ? error.message : String(error)); }
} else {
  console.log("REXEV Plugin SDK");
  console.log("  init <directory>      Create a plugin starter");
  console.log("  validate <directory>  Validate rexev-plugin.json");
  console.log("  pack <directory>      Validate and create an npm tarball");
  if (command) process.exitCode = 2;
}
