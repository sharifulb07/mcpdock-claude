// Generated from the MCP Dock VS Code extension (src/shared/plans.ts). Do not edit by hand.
/**
 * Plans and the features each one includes, matching https://www.twosistech.com/mcpdock/pricing.
 *
 *   Starter  — free, no sign-in needed (also what a Starter subscription unlocks; it adds machines and support)
 *   Pro      — subscription
 *   Advanced — subscription (team)
 *
 * vscode-free: used by the extension host, the CLI and (as data in the state message) the webviews.
 */

export const TIERS = ["starter", "pro", "advanced"];

export const TIER_INFO = {
  starter: { name: "Starter", tagline: "Servers, tool control and core guardrails for solo developers.", machines: "3 machines" },
  pro: { name: "Pro", tagline: "Cut token costs and lock down what your agents can do." },
  advanced: { name: "Advanced", tagline: "Shared guardrails, policy and compliance for teams.", machines: "3 machines per seat" },
};

export const FEATURES = {
  marketplace: { tier: "starter", group: "Servers & tools", name: "MCP Marketplace (130+ servers) + custom servers" },
  secrets: { tier: "starter", group: "Servers & tools", name: "Secrets in your OS keychain" },
  toolToggles: { tier: "starter", group: "Servers & tools", name: "Per-tool toggles" },
  profiles: { tier: "starter", group: "Servers & tools", name: "Workspace profiles" },
  tokenMeter: { tier: "starter", group: "Servers & tools", name: "Live token meter" },
  health: { tier: "starter", group: "Servers & tools", name: "Health monitor" },

  agents: { tier: "starter", group: "Coding agents & CLI", name: "Connect any coding agent" },
  configExport: { tier: "starter", group: "Coding agents & CLI", name: "Config export" },
  cli: { tier: "starter", group: "Coding agents & CLI", name: "mcpdock command-line tool" },
  agentControls: { tier: "pro", group: "Coding agents & CLI", name: "Per-agent controls" },

  optimizer: { tier: "pro", group: "Context & cost", name: "Context Optimizer" },
  compression: { tier: "pro", group: "Context & cost", name: "Schema compression" },
  budget: { tier: "pro", group: "Context & cost", name: "Context Budget Manager" },
  duplicates: { tier: "pro", group: "Context & cost", name: "Duplicate tool detector" },
  toolSelector: { tier: "pro", group: "Context & cost", name: "Smart tool selector" },
  usageAnalytics: { tier: "pro", group: "Context & cost", name: "Usage analytics" },

  sqlSandbox: { tier: "starter", group: "Security", name: "Read-only SQL sandbox" },
  directoryJail: { tier: "starter", group: "Security", name: "Directory jail" },
  auditLog: { tier: "starter", group: "Security", name: "Audit log" },
  denyPatterns: { tier: "starter", group: "Security", name: "Deny patterns" },
  killSwitch: { tier: "starter", group: "Security", name: "Emergency kill switch" },
  scanner: { tier: "pro", group: "Security", name: "Security scanner (A–F grades)" },
  riskLevels: { tier: "pro", group: "Security", name: "Tool risk classification" },
  commandFirewall: { tier: "pro", group: "Security", name: "Command firewall" },
  networkFirewall: { tier: "pro", group: "Security", name: "Network firewall" },
  secretScan: { tier: "pro", group: "Security", name: "Secret leakage detector" },
  injectionScan: { tier: "pro", group: "Security", name: "Prompt-injection detector" },
  approvals: { tier: "pro", group: "Security", name: "Human approval gateway" },

  inspector: { tier: "pro", group: "MCP Studio", name: "Traffic Inspector" },
  profiler: { tier: "pro", group: "MCP Studio", name: "Performance Profiler" },
  playground: { tier: "pro", group: "MCP Studio", name: "Playground" },
  replay: { tier: "pro", group: "MCP Studio", name: "Session Replay" },
  workflows: { tier: "pro", group: "MCP Studio", name: "Visual Workflow Builder" },
  graph: { tier: "pro", group: "MCP Studio", name: "Dependency Graph" },
  history: { tier: "pro", group: "MCP Studio", name: "Config version control" },

  teamProfiles: { tier: "advanced", group: "Teams & governance", name: "Shared team profiles" },
  policyAsCode: { tier: "advanced", group: "Teams & governance", name: "Policy-as-code (.mcpdock/policy.yaml)" },
  teamPolicySync: { tier: "advanced", group: "Teams & governance", name: "Team policy sync" },
  permissionSimulator: { tier: "advanced", group: "Teams & governance", name: "Permission simulator" },
  shadowDetection: { tier: "advanced", group: "Teams & governance", name: "Shadow MCP detection" },
  complianceReports: { tier: "advanced", group: "Teams & governance", name: "Compliance reports" },
  teamAudit: { tier: "advanced", group: "Teams & governance", name: "Centralised team audit" },
  ciGate: { tier: "advanced", group: "Teams & governance", name: "CI security gate (mcpdock scan --min-grade)" },
};

export const FEATURE_IDS = Object.keys(FEATURES);

const rank = (t) => TIERS.indexOf(t);

/** Does `tier` include `feature`? */
export function tierAllows(tier, feature) {
  return rank(tier) >= rank(FEATURES[feature].tier);
}

/** Every feature with whether `tier` includes it (sent to the webviews). */
export function entitlementMap(tier) {
  return Object.fromEntries(FEATURE_IDS.map((f) => [f, tierAllows(tier, f)]));
}

/** Features that a tier adds on top of the one below it. */
export function featuresAddedBy(tier) {
  return FEATURE_IDS.filter((f) => FEATURES[f].tier === tier);
}

/**
 * The plan a verified license token grants. New tokens carry `tier`
 * (starter | pro | advanced). Older tokens only carry `plan` (free | pro | team):
 * pro → Pro, team → Advanced. Anything else, or an inactive subscription, is Starter.
 */
export function tierFromClaims(claims) {
  if (!claims) return "starter";
  if (typeof claims.status === "string" && claims.status && !["active", "trialing", "past_due"].includes(claims.status)) return "starter";
  if (claims.tier === "starter" || claims.tier === "pro" || claims.tier === "advanced") return claims.tier;
  if (claims.plan === "team") return "advanced";
  if (claims.plan === "pro") return "pro";
  return "starter";
}

/** "Schema compression is part of MCP Dock Pro." */
export function upgradeMessage(feature) {
  const f = FEATURES[feature];
  return `${f.name} is part of MCP Dock ${TIER_INFO[f.tier].name}${f.tier === "pro" ? " (and Advanced)" : ""}.`;
}

/** The feature behind a security setting key (e.g. "network.denyHosts" → networkFirewall). */
export function featureForSecurityKey(key) {
  const head = key.split(".")[0];
  return {
    secretScan: "secretScan",
    injectionScan: "injectionScan",
    commandFirewall: "commandFirewall",
    network: "networkFirewall",
    approval: "approvals",
  }[head];
}

/** The feature behind each MCP Studio tab. */
export const STUDIO_TABS = {
  traffic: "inspector",
  performance: "profiler",
  usage: "usageAnalytics",
  playground: "playground",
  workflows: "workflows",
  graph: "graph",
  history: "history",
};

export function studioTabFeature(tab) {
  return STUDIO_TABS[tab] ?? "inspector";
}
