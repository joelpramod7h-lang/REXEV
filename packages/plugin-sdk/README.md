# @rexev/plugin-sdk

The developer toolkit for **REXEV MCP plugins**. SDK v1 deliberately supports MCP stdio servers only. It does not load arbitrary JavaScript into the REXEV renderer or grant desktop access.

## Quick start

From the REXEV repository root:

```powershell
node packages/plugin-sdk/bin/rexev-plugin.mjs init .\my-rexev-plugin
node packages/plugin-sdk/bin/rexev-plugin.mjs validate .\my-rexev-plugin
node packages/plugin-sdk/bin/rexev-plugin.mjs pack .\my-rexev-plugin
```

The generated project contains `rexev-plugin.json`, `package.json`, a starter `index.js`, and a README. Replace the starter with your MCP-compatible stdio server. Install its development dependency with `npm install`, then use `npm run validate` and `npm run pack`.

## Manifest

`rexev-plugin.json` is the contract between a plugin publisher and REXEV. It declares:

- Reverse-domain plugin id and semantic version.
- Publisher, license and project URLs.
- MCP stdio command and arguments.
- Environment variable names (never secret values).
- Permission scopes, risk levels and tool-to-permission references.

Permission scopes supported in v1: `filesystem:read`, `filesystem:write`, `network:fetch`, `network:connect`, `studio:read`, `studio:write`, `desktop:control`, and `secrets:use`.

Permissions are declarations, not grants. REXEV must still ask the user and enforce its own policy. New tools should remain in review/approval mode. A manifest cannot bypass REXEV's tool approval system.

## Validate and publish

```powershell
node packages/plugin-sdk/bin/rexev-plugin.mjs validate .\my-rexev-plugin
node packages/plugin-sdk/bin/rexev-plugin.mjs pack .\my-rexev-plugin
```

Review the generated npm tarball with `npm pack --dry-run` before publishing. Update both manifest and package versions together. Publish to npm with `npm publish --access public` only after checking dependencies, license and included files.

## Current integration boundary

The SDK validates and packages plugins and can convert a valid manifest to a safe MCP stdio descriptor. The current Plugin Center still uses its curated catalogue and MCP server manager; automatic discovery/install of third-party npm packages from a manifest is a later marketplace feature. Do not advertise a published npm package as automatically installable from the REXEV UI yet.
