// Generated from the MCP Dock VS Code extension (src/services/shadow.ts). Do not edit by hand.
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { stripJsonc } from "../util/jsonc.mjs";

function appData() {
  if (process.platform === "win32") return process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming");
  if (process.platform === "darwin") return path.join(os.homedir(), "Library", "Application Support");
  return process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config");
}

export function shadowLocations(workspace, vscodeUserDir, globalStorageParent) {
  const home = os.homedir();
  const locs = [
    { source: "Claude Desktop", file: path.join(appData(), "Claude", "claude_desktop_config.json"), keys: [["mcpServers"]] },
    { source: "Claude Code (user)", file: path.join(home, ".claude.json"), keys: [["mcpServers"]] },
    { source: "Cursor (user)", file: path.join(home, ".cursor", "mcp.json"), keys: [["mcpServers"]] },
    { source: "Windsurf", file: path.join(home, ".codeium", "windsurf", "mcp_config.json"), keys: [["mcpServers"]] },
    { source: "Gemini CLI", file: path.join(home, ".gemini", "settings.json"), keys: [["mcpServers"]] },
  ];
  if (vscodeUserDir) {
    locs.push({ source: "VS Code (user mcp.json)", file: path.join(vscodeUserDir, "mcp.json"), keys: [["servers"]] });
    locs.push({ source: "VS Code (user settings)", file: path.join(vscodeUserDir, "settings.json"), keys: [["mcp", "servers"]] });
  }
  if (globalStorageParent)
    locs.push({
      source: "Cline",
      file: path.join(globalStorageParent, "saoudrizwan.claude-dev", "settings", "cline_mcp_settings.json"),
      keys: [["mcpServers"]],
    });
  if (workspace) {
    locs.push(
      { source: "Workspace .vscode/mcp.json", file: path.join(workspace, ".vscode", "mcp.json"), keys: [["servers"]] },
      { source: "Workspace .cursor/mcp.json", file: path.join(workspace, ".cursor", "mcp.json"), keys: [["mcpServers"]] },
      { source: "Workspace .mcp.json (Claude Code)", file: path.join(workspace, ".mcp.json"), keys: [["mcpServers"]] },
      { source: "Workspace .gemini/settings.json", file: path.join(workspace, ".gemini", "settings.json"), keys: [["mcpServers"]] },
    );
  }
  return locs;
}

const get = (obj, keys) => keys.reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), obj);

/** Servers configured outside MCP Dock (entries MCP Dock exported itself are skipped). */
export function detectShadow(locations) {
  const out = [];
  for (const loc of locations) {
    if (!fs.existsSync(loc.file)) continue;
    let doc;
    try {
      doc = JSON.parse(stripJsonc(fs.readFileSync(loc.file, "utf8")));
    } catch {
      continue;
    }
    for (const keys of loc.keys) {
      const map = get(doc, keys);
      if (!map || typeof map !== "object") continue;
      for (const [name, raw] of Object.entries(map)) {
        if (!raw || typeof raw !== "object") continue;
        const def = raw;
        const args = Array.isArray(def.args) ? def.args.map(String) : [];
        if (name.startsWith("mcp-dock-") || args.some((a) => /mcp-dock|[\\/]bin[\\/]proxy\.js$/.test(a))) continue;
        out.push({
          source: loc.source,
          file: loc.file,
          name,
          command: def.command ?? (def.url || def.serverUrl ? "(remote)" : "?"),
          args,
          env: def.env ?? {},
          url: def.url ?? def.serverUrl,
        });
      }
    }
  }
  return out;
}
