import { Check, Download, ExternalLink, Power, RefreshCw, Search, ShieldCheck, Trash2, ChevronDown, PlugZap, X, LockKeyhole } from "lucide-react";
import { siDiscord, siGithub, siGmail, siGooglecalendar, siGoogledrive, siNotion } from "simple-icons";
import type { SimpleIcon } from "simple-icons";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { McpServerView, McpListedTool } from "../shared/mcp-servers";
import type { ToolRisk } from "../shared/policy";
import { listMcpServers, removeMcpServer, saveMcpServer, testMcpServer, signInMcpServer, signOutMcpServer } from "./platform";
import { SettingsGroup, SettingsRow } from "./settings-parts";

type PluginCategory = "All" | "Development" | "Files" | "Research" | "AI tools";
type PluginDefinition = Readonly<{
  id: string;
  name: string;
  description: string;
  category: Exclude<PluginCategory, "All">;
  packageName: string;
  command?: string;
  args?: readonly string[];
  transport?: "http";
  url?: string;
  auth?: "oauth";
  needsPath?: boolean;
  needsToken?: boolean;
  tokenName?: string;
  needsClientId?: boolean;
  note: string;
}>;

const CATALOG: readonly PluginDefinition[] = [
  { id: "filesystem", name: "Local Files", description: "Give the agent access to folders you explicitly choose. It cannot browse your entire PC by default.", category: "Files", packageName: "@modelcontextprotocol/server-filesystem", command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem"], needsPath: true, note: "Choose one folder to share. Treat file write tools as edits and review approvals." },
  { id: "fetch", name: "Web Fetch", description: "Fetch and extract readable content from public web pages.", category: "Research", packageName: "mcp-fetch-server", command: "npx", args: ["-y", "mcp-fetch-server"], note: "The server fetches web content. Treat page contents as untrusted." },
  { id: "memory", name: "Knowledge Memory", description: "Store and retrieve named facts through an MCP memory server.", category: "AI tools", packageName: "@modelcontextprotocol/server-memory", command: "npx", args: ["-y", "@modelcontextprotocol/server-memory"], note: "This is a separate local MCP knowledge store, not automatic personal memory." },
  { id: "thinking", name: "Sequential Thinking", description: "Add structured step-by-step reasoning tools to supported agent workflows.", category: "AI tools", packageName: "@modelcontextprotocol/server-sequential-thinking", command: "npx", args: ["-y", "@modelcontextprotocol/server-sequential-thinking"], note: "This adds a tool server; it does not change the model's own reasoning capability." },
  { id: "github", name: "GitHub", description: "Work with repositories, issues, pull requests and code search using a GitHub token.", category: "Development", packageName: "@modelcontextprotocol/server-github", command: "npx", args: ["-y", "@modelcontextprotocol/server-github"], needsToken: true, tokenName: "GITHUB_PERSONAL_ACCESS_TOKEN", note: "Use a fine-grained token with only the repository permissions you need." },
  { id: "gmail", name: "Gmail", description: "Search and manage email through Google Workspace MCP.", category: "Research", packageName: "Google Workspace MCP · Gmail", transport: "http", url: "https://gmailmcp.googleapis.com/mcp/v1", auth: "oauth", needsClientId: true, note: "Requires a Google Cloud OAuth client ID and Gmail API/MCP access." },
  { id: "google-drive", name: "Google Drive", description: "Search files, read content, create files and download Drive content.", category: "Files", packageName: "Google Workspace MCP · Drive", transport: "http", url: "https://drivemcp.googleapis.com/mcp/v1", auth: "oauth", needsClientId: true, note: "Requires a Google Cloud OAuth client ID and Drive API/MCP access." },
  { id: "google-calendar", name: "Google Calendar", description: "Read calendars and manage events through Google Workspace MCP.", category: "Research", packageName: "Google Workspace MCP · Calendar", transport: "http", url: "https://calendarmcp.googleapis.com/mcp/v1", auth: "oauth", needsClientId: true, note: "Requires a Google Cloud OAuth client ID and Calendar API/MCP access." },
  { id: "notion", name: "Notion", description: "Search, read and edit Notion pages, databases and comments.", category: "Research", packageName: "Notion hosted MCP", transport: "http", url: "https://mcp.notion.com/mcp", auth: "oauth", note: "Official Notion hosted MCP. Sign in and choose which pages/workspaces to share." },
  { id: "discord", name: "Discord", description: "Manage channels, messages, threads and community workflows through a Discord bot.", category: "Development", packageName: "discord-mcp", command: "npx", args: ["-y", "discord-mcp@latest"], needsToken: true, tokenName: "DISCORD_BOT_TOKEN", note: "Community-built MCP, not endorsed by Discord. Use a bot token only, never a user token; grant minimum permissions." },
];

const BRAND_LABELS: Record<string, string> = { filesystem: "▤", fetch: "↗", memory: "✧", thinking: "◎" };
const BRAND_ICONS: Record<string, SimpleIcon> = {
  github: siGithub, gmail: siGmail, "google-drive": siGoogledrive,
  "google-calendar": siGooglecalendar, notion: siNotion, discord: siDiscord,
};
function BrandIcon({ id }: { id: string }) {
  const icon = BRAND_ICONS[id];
  return <span className={`plugin-brand-icon brand-${id}`} aria-hidden="true">
    {icon ? <svg viewBox="0 0 24 24" role="img"><path d={icon.path} fill="currentColor"/></svg> : BRAND_LABELS[id] ?? "↗"}
  </span>;
}

const CATEGORIES: readonly PluginCategory[] = ["All", "Development", "Files", "Research", "AI tools"];

function serverFor(plugin: PluginDefinition, path: string, token: string, clientId: string) {
  return {
    name: `plugin-${plugin.id}`,
    enabled: true,
    transport: (plugin.transport ?? "stdio") as "stdio" | "http",
    ...(plugin.transport === "http" ? { url: plugin.url, ...(plugin.auth ? { auth: plugin.auth } : {}), ...(clientId.trim() ? { oauthClientId: clientId.trim() } : {}) } : { command: plugin.command, args: [...(plugin.args ?? []), ...(plugin.needsPath ? [path.trim()] : [])] }),
    newTools: "review" as const,
    toolRisk: {},
    ...(plugin.needsToken && token.trim() ? { secrets: [{ name: plugin.tokenName ?? "GITHUB_PERSONAL_ACCESS_TOKEN", value: token.trim() }] } : {}),
  };
}

export function PluginCenter() {
  const [servers, setServers] = useState<readonly McpServerView[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<PluginCategory>("All");
  const [paths, setPaths] = useState<Record<string, string>>({});
  const [tokens, setTokens] = useState<Record<string, string>>({});
  const [clientIds, setClientIds] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [detailPlugin, setDetailPlugin] = useState<PluginDefinition | null>(null);
  const [detailTools, setDetailTools] = useState<readonly McpListedTool[]>([]);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailBusy, setDetailBusy] = useState(false);

  const refresh = useCallback(async (options?: { preserveMessage?: boolean }) => {
    setLoading(true);
    try {
      const result = await listMcpServers();
      if (result.ok) {
        setServers(result.servers);
        if (!options?.preserveMessage) setMessage(null);
      } else {
        setMessage({ ok: false, text: result.message });
      }
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "Could not refresh integrations." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  // Treat the details sheet as a real dialog: lock background scrolling and let Escape close it.
  useEffect(() => {
    if (!detailPlugin) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDetailPlugin(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [detailPlugin]);

  const installed = useMemo(() => new Map(servers.map((server) => [server.name, server])), [servers]);
  const filtered = CATALOG.filter((plugin) =>
    (category === "All" || plugin.category === category) &&
    `${plugin.name} ${plugin.id} ${plugin.packageName} ${plugin.description} ${plugin.category}`.toLowerCase().includes(search.trim().toLowerCase()),
  );

  const install = async (plugin: PluginDefinition) => {
    const path = paths[plugin.id] ?? "";
    const token = tokens[plugin.id] ?? "";
    if (plugin.needsPath && !path.trim()) {
      setMessage({ ok: false, text: "Choose a folder path before installing Local Files." });
      return;
    }
    if (plugin.needsToken && !token.trim()) {
      setMessage({ ok: false, text: "Enter the required integration token before installing this plugin." });
      return;
    }
    if (plugin.needsClientId && !(clientIds[plugin.id] ?? "").trim()) {
      setMessage({ ok: false, text: "Enter your Google OAuth client ID before installing this integration." });
      return;
    }
    setBusy(plugin.id);
    setMessage(null);
    try {
      const saved = await saveMcpServer(serverFor(plugin, path, token, clientIds[plugin.id] ?? ""));
      if (!saved.ok) {
        setMessage({ ok: false, text: saved.message });
        return;
      }
      setServers(saved.servers);
      // Do not keep secrets in renderer state after the secure save has completed.
      if (plugin.needsToken) setTokens((current) => ({ ...current, [plugin.id]: "" }));
      const server = saved.servers.find((entry) => entry.name === `plugin-${plugin.id}`);
      if (!server) {
        setMessage({ ok: false, text: "The server was saved, but REXEV could not find its entry." });
        return;
      }
      if (server.auth === "oauth") {
        setMessage({ ok: true, text: `${plugin.name} is installed. Open its details and choose Connect to authorize your account.` });
      } else {
        const tested = await testMcpServer(server.id);
        setMessage({ ok: tested.ok, text: tested.ok ? `${plugin.name} is installed and its MCP tools are responding. ${tested.tools.length} tools discovered.` : `${plugin.name} was saved, but the connection test failed: ${tested.message}` });
      }
      await refresh({ preserveMessage: true });
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : `Could not install ${plugin.name}.` });
    } finally {
      setBusy(null);
    }
  };

  const toggle = async (server: McpServerView) => {
    setBusy(server.id);
    try {
      const result = await saveMcpServer({
        id: server.id, name: server.name, enabled: !server.enabled, transport: server.transport,
        ...(server.transport === "stdio" ? { command: server.command, args: server.args } : { url: server.url, ...(server.auth ? { auth: server.auth } : {}), ...(server.oauthClientId ? { oauthClientId: server.oauthClientId } : {}) }),
        newTools: server.newTools, toolRisk: server.toolRisk,
      });
      if (!result.ok) setMessage({ ok: false, text: result.message });
      else { setServers(result.servers); setMessage({ ok: true, text: `${server.name} ${server.enabled ? "disabled" : "enabled"}.` }); }
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "Could not change the integration state." });
    } finally {
      setBusy(null);
    }
  };

  const uninstall = async (server: McpServerView) => {
    if (!window.confirm(`Remove ${server.name} from REXEV? This removes its saved connection and stored credentials.`)) return;
    setBusy(server.id);
    try {
      const result = await removeMcpServer(server.id);
      if (!result.ok) setMessage({ ok: false, text: result.message });
      else { setServers(result.servers); setMessage({ ok: true, text: `${server.name} removed.` }); }
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "Could not remove this integration." });
    } finally {
      setBusy(null);
    }
  };

  const test = async (server: McpServerView) => {
    setBusy(server.id);
    try {
      const result = await testMcpServer(server.id);
      setMessage({ ok: result.ok, text: result.ok ? `${server.name}: connected · ${result.tools.length} tools discovered.` : `${server.name}: ${result.message}` });
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "The connection test could not finish." });
    } finally {
      setBusy(null);
    }
  };

  const openDetails = async (plugin: PluginDefinition) => {
    setDetailPlugin(plugin);
    setDetailTools([]);
    setDetailError(null);
    const server = installed.get(`plugin-${plugin.id}`);
    if (!server) return;
    setDetailLoading(true);
    try {
      const result = await testMcpServer(server.id);
      if (result.ok) setDetailTools(result.tools);
      else {
        const explanation = !server.signedIn && server.auth === "oauth"
          ? `${plugin.name} needs account authorization before its tools can be listed.`
          : result.message;
        setDetailError(explanation);
      }
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : "The integration could not be reached.");
    } finally {
      setDetailLoading(false);
    }
  };

  const connectAccount = async (server: McpServerView) => {
    setDetailBusy(true);
    setDetailError(null);
    try {
      const result = await signInMcpServer(server.id);
      if (!result.ok) { setDetailError(result.message); return; }
      setServers(result.servers);
      const refreshed = result.servers.find((entry) => entry.id === server.id);
      if (refreshed) {
        const tested = await testMcpServer(refreshed.id);
        if (tested.ok) setDetailTools(tested.tools);
        else setDetailError(tested.message);
      }
      setMessage({ ok: true, text: `${server.name} account authorization completed.` });
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : "Account authorization could not be completed.");
    } finally {
      setDetailBusy(false);
    }
  };

  const disconnectAccount = async (server: McpServerView) => {
    setDetailBusy(true);
    setDetailError(null);
    try {
      const result = await signOutMcpServer(server.id);
      if (result.ok) { setServers(result.servers); setDetailTools([]); setMessage({ ok: true, text: `${server.name} signed out.` }); }
      else setDetailError(result.message);
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : "Could not disconnect this account.");
    } finally {
      setDetailBusy(false);
    }
  };

  const setToolRisk = async (server: McpServerView, toolName: string, risk: ToolRisk | "review") => {
    // Always merge against the newest saved server: the modal can render with a
    // server snapshot from before the previous permission change completed.
    const currentServer = servers.find((entry) => entry.id === server.id) ?? server;
    const nextRisk = { ...currentServer.toolRisk };
    if (risk === "review") delete nextRisk[toolName]; else nextRisk[toolName] = risk;
    setDetailBusy(true);
    try {
      const result = await saveMcpServer({
        id: currentServer.id, name: currentServer.name, enabled: currentServer.enabled, transport: currentServer.transport,
        ...(currentServer.transport === "stdio" ? { command: currentServer.command, args: currentServer.args } : { url: currentServer.url, ...(currentServer.auth ? { auth: currentServer.auth } : {}), ...(currentServer.oauthClientId ? { oauthClientId: currentServer.oauthClientId } : {}) }),
        newTools: "review", toolRisk: nextRisk,
      });
      if (result.ok) setServers(result.servers);
      else setMessage({ ok: false, text: result.message });
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "Could not save tool permissions." });
    } finally {
      setDetailBusy(false);
    }
  };

  const builtInServers = servers.filter((server) => server.name.startsWith("plugin-"));
  const customServers = servers.filter((server) => !server.name.startsWith("plugin-"));

  return <div className="plugin-center">
    <div className="settings-page-head">
      <div className="plugin-title-line"><div><h1>Plugin Center</h1><p>Extend REXEV with tools, integrations and local capabilities.</p></div><span className="plugin-count">{servers.length} installed</span></div>
    </div>

    <SettingsGroup title="Installed integrations" action={<button type="button" className="text-button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={14} /> Refresh</button>} footnote="Plugins run as MCP servers. New tools start in Ask every time mode; review their tool list and permissions in MCP servers.">
      {loading && <p className="custom-empty">Loading installed integrations…</p>}
      {!loading && builtInServers.length === 0 && <p className="custom-empty">No catalogue plugins installed yet. Choose an integration below to get started.</p>}
      {builtInServers.map((server) => <div className="plugin-installed-row" key={server.id}>
        <BrandIcon id={server.name.replace(/^plugin-/, "")}/>
        <div className="plugin-installed-info"><strong>{server.name.replace(/^plugin-/, "").replace(/-/g, " ")}</strong><span>{server.transport === "stdio" ? `${server.command} · ${server.args?.slice(0, 2).join(" ")}` : server.url}</span></div>
        <span className={`plugin-status ${server.enabled ? "on" : "off"}`}>{server.enabled ? "Enabled" : "Disabled"}</span>
        <button className="small-button" type="button" onClick={() => { const plugin = CATALOG.find((entry) => `plugin-${entry.id}` === server.name); if (plugin) void openDetails(plugin); }}>Details</button>
        <button className="small-button" type="button" disabled={busy === server.id} onClick={() => void test(server)}>Test</button>
        <button className="small-button" type="button" disabled={busy === server.id} onClick={() => void toggle(server)}><Power size={13}/>{server.enabled ? "Off" : "On"}</button>
        <button className="small-button danger-outline" type="button" disabled={busy === server.id} onClick={() => void uninstall(server)} aria-label={`Uninstall ${server.name}`}><Trash2 size={13}/></button>
      </div>)}
      {customServers.length > 0 && <p className="custom-hint">{customServers.length} other MCP server(s) are already configured. Manage them under MCP servers.</p>}
    </SettingsGroup>

    <SettingsGroup title="Discover plugins" footnote="Catalogue entries are community MCP packages, not verified REXEV first-party extensions. The first install may download the package through npx and requires internet access.">
      <label className="plugin-search"><Search size={15}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search plugins…" aria-label="Search plugins"/></label>
      <div className="plugin-categories">{CATEGORIES.map((entry) => <button type="button" key={entry} className={category === entry ? "selected" : ""} aria-pressed={category === entry} onClick={() => setCategory(entry)}>{entry}</button>)}</div>
      <div className="plugin-results-meta"><span>{filtered.length} {filtered.length === 1 ? "integration" : "integrations"}{search.trim() ? ` matching “${search.trim()}”` : ""}</span>{search && <button type="button" className="link-button" onClick={() => setSearch("")}>Clear search</button>}</div>
      <div className="plugin-grid">
        {filtered.map((plugin) => {
          const existing = installed.get(`plugin-${plugin.id}`);
          const pending = busy === plugin.id;
          return <article className="plugin-card" key={plugin.id}>
            <div className="plugin-card-top"><BrandIcon id={plugin.id}/><div className="plugin-card-badges"><span className="plugin-category">{plugin.category}</span>{existing && <span className={`plugin-category plugin-installed-badge ${existing.enabled ? "active" : "inactive"}`}>{existing.enabled ? "Installed" : "Disabled"}</span>}</div></div>
            <h3>{plugin.name}</h3><p>{plugin.description}</p>
            <code>{plugin.packageName}</code>
            <details className="plugin-setup"><summary><span><PlugZap size={14}/> Set up connection</span><ChevronDown size={15}/></summary>
            {plugin.needsPath && <label className="plugin-config-field"><span>Folder to share</span><input value={paths[plugin.id] ?? ""} onChange={(event) => setPaths((current) => ({ ...current, [plugin.id]: event.target.value }))} placeholder="C:\\Users\\You\\Projects"/></label>}
            {plugin.needsToken && <label className="plugin-config-field"><span>{plugin.id === "discord" ? "Discord bot token" : "GitHub personal access token"}</span><input type="password" value={tokens[plugin.id] ?? ""} onChange={(event) => setTokens((current) => ({ ...current, [plugin.id]: event.target.value }))} placeholder={plugin.id === "discord" ? "Bot token (never a user token)" : "ghp_…"}/></label>}
            {plugin.needsClientId && <label className="plugin-config-field"><span>Google OAuth client ID</span><input value={clientIds[plugin.id] ?? ""} onChange={(event) => setClientIds((current) => ({ ...current, [plugin.id]: event.target.value }))} placeholder="xxxxx.apps.googleusercontent.com"/></label>}
            <p className="plugin-note"><ShieldCheck size={13}/>{plugin.note}</p>
            </details>
            <button className="secondary-action plugin-details" type="button" onClick={() => void openDetails(plugin)}>View details <ExternalLink size={13}/></button>
            <button className="primary-action plugin-install" type="button" disabled={pending || (existing !== undefined && existing.enabled)} onClick={() => void install(plugin)}>
              {pending ? "Installing…" : existing?.enabled ? <><Check size={14}/> Installed</> : <><Download size={14}/> {existing ? "Repair / reinstall" : "Install plugin"}</>}
            </button>
          </article>;
        })}
        {filtered.length === 0 && <p className="custom-empty">No plugins match that search.</p>}
      </div>
    </SettingsGroup>

    <SettingsGroup title="Custom extensions" footnote="For now, custom extensions connect through the MCP server manager. Arbitrary JavaScript extensions are not executed inside the renderer.">
      <SettingsRow title="Add your own MCP server" detail="Connect a local program or a remote MCP endpoint, then choose exactly what each tool is allowed to do.">
        <button type="button" className="small-button" onClick={() => window.dispatchEvent(new CustomEvent("rexev:open-mcp-settings"))}>Open MCP servers <ExternalLink size={13}/></button>
      </SettingsRow>
    </SettingsGroup>
    <SettingsGroup title="Developer SDK" footnote="Build and publish your own REXEV extensions. SDK v1 supports MCP stdio plugins; automatic marketplace publishing and one-click third-party installation are not available yet.">
      <div className="plugin-sdk-intro"><div><strong>Create a plugin project</strong><span>Run this from the REXEV repository root.</span></div><code>npm run create:plugin -- init ./my-plugin</code></div>
      <div className="plugin-sdk-intro"><div><strong>Validate and package</strong><span>Checks the manifest, permission declarations and version.</span></div><code>npm run create:plugin -- validate ./my-plugin</code><code>npm run create:plugin -- pack ./my-plugin</code></div>
      <div className="plugin-sdk-intro"><div><strong>SDK source</strong><span>Manifest types, validator, scaffolder, tests and publishing guide.</span></div><code>packages/plugin-sdk/README.md</code></div>
    </SettingsGroup>
    {detailPlugin && <div className="plugin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailPlugin(null); }}>
      <section className="plugin-detail-modal" role="dialog" aria-modal="true" aria-labelledby="plugin-detail-title">
        <header className="plugin-detail-head"><div className="plugin-detail-brand"><BrandIcon id={detailPlugin.id}/><div><h2 id="plugin-detail-title">{detailPlugin.name}</h2><span>{detailPlugin.category} · {detailPlugin.packageName}</span></div></div><button className="icon-button" type="button" aria-label="Close details" onClick={() => setDetailPlugin(null)}><X size={17}/></button></header>
        <p className="plugin-detail-description">{detailPlugin.description}</p>
        <div className="plugin-detail-security"><LockKeyhole size={16}/><div><strong>Permissions stay under your control</strong><span>New tools require approval by default. You can classify each tool below; changes are saved to this connection.</span></div></div>
        {detailError && <p className="plugin-detail-error" role="alert">{detailError}</p>}
        {(() => {
          const server = installed.get(`plugin-${detailPlugin.id}`);
          if (!server) return <div className="plugin-detail-empty">Install this integration first to connect an account and inspect its tools.</div>;
          return <>
            {server.auth === "oauth" && <div className="plugin-account-row"><div><strong>Account authorization</strong><span>{server.signedIn ? "Account connected" : "Not connected yet"}</span></div>{server.signedIn ? <button className="small-button" type="button" disabled={detailBusy} onClick={() => void disconnectAccount(server)}>Disconnect</button> : <button className="primary-action" type="button" disabled={detailBusy} onClick={() => void connectAccount(server)}>{detailBusy ? "Opening sign-in…" : "Connect account"}</button>}</div>}
            <div className="plugin-tools-head"><div><strong>Available tools & permissions</strong><span>{detailLoading ? "Checking server…" : `${detailTools.length} tools discovered`}</span></div><button className="small-button" type="button" disabled={detailLoading || detailBusy} onClick={() => void openDetails(detailPlugin)}><RefreshCw size={13}/> Refresh</button></div>
            {detailLoading ? <p className="plugin-detail-empty">Connecting to the plugin and loading its tool list…</p> : detailTools.length === 0 ? <p className="plugin-detail-empty">No tools are listed yet. Connect the account or install the server, then refresh.</p> : <div className="plugin-tool-list">{detailTools.map((tool) => <div className="plugin-tool-row" key={tool.name}><div><strong>{tool.name}</strong><span>{tool.description || "No description supplied by this server."}</span></div><select aria-label={`Permission for ${tool.name}`} value={server.toolRisk[tool.name] ?? "review"} disabled={detailBusy} onChange={(event) => void setToolRisk(server, tool.name, event.target.value as ToolRisk | "review")}><option value="review">Ask every time</option><option value="read">Read only</option><option value="mutation">Can make changes</option><option value="irreversible">High impact (always ask)</option></select></div>)}</div>}
            <div className="plugin-detail-footer"><span><ShieldCheck size={14}/> {server.enabled ? "Plugin enabled" : "Plugin disabled"}</span><button className="small-button danger-outline" type="button" disabled={detailBusy} onClick={() => void uninstall(server)}>Uninstall</button></div>
          </>;
        })()}
      </section>
    </div>}
    {message !== null && <p className={`custom-message ${message.ok ? "ok" : "error"}`} role="status">{message.text}</p>}
  </div>;
}
