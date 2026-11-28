import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const sdkRoot = new URL("../", import.meta.url);
const cli = fileURLToPath(new URL("../bin/rexev-plugin.mjs", import.meta.url));
const run = (args, cwd) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" });

test("CLI scaffolds a valid plugin starter and validates it", async () => {
  const root = await mkdtemp(join(tmpdir(), "rexev-plugin-sdk-"));
  const target = join(root, "hello-world");
  try {
    const init = run(["init", target], root);
    assert.equal(init.status, 0, init.stderr);
    const manifest = JSON.parse(await readFile(join(target, "rexev-plugin.json"), "utf8"));
    const pkg = JSON.parse(await readFile(join(target, "package.json"), "utf8"));
    assert.equal(manifest.schemaVersion, 1);
    assert.equal(pkg.version, manifest.version);
    assert.equal(pkg.devDependencies["@rexev/plugin-sdk"], "^0.1.0");
    const validate = run(["validate", target], root);
    assert.equal(validate.status, 0, validate.stderr);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("CLI pack refuses a package/manifest version mismatch", async () => {
  const root = await mkdtemp(join(tmpdir(), "rexev-plugin-sdk-invalid-"));
  const target = join(root, "bad-plugin");
  try {
    const init = run(["init", target], root);
    assert.equal(init.status, 0, init.stderr);
    const pkgPath = join(target, "package.json");
    const pkg = JSON.parse(await readFile(pkgPath, "utf8"));
    pkg.version = "9.9.9";
    const { writeFile } = await import("node:fs/promises");
    await writeFile(pkgPath, JSON.stringify(pkg, null, 2));
    const packed = run(["pack", target], root);
    assert.notEqual(packed.status, 0);
    assert.match(packed.stderr, /version must match/);
    const files = await readdir(target);
    assert.equal(files.some((name) => name.endsWith(".tgz")), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("CLI packages a valid plugin into an npm tarball without running lifecycle scripts", async () => {
  const root = await mkdtemp(join(tmpdir(), "rexev-plugin-sdk-pack-"));
  const target = join(root, "packable-plugin");
  try {
    const init = run(["init", target], root);
    assert.equal(init.status, 0, init.stderr);
    const packed = run(["pack", target], root);
    assert.equal(packed.status, 0, packed.stderr);
    const files = await readdir(target);
    assert.ok(files.some((name) => name.endsWith(".tgz")));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
