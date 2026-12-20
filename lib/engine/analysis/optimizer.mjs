// Generated from the MCP Dock VS Code extension (src/analysis/optimizer.ts). Do not edit by hand.
/**
 * Intelligent Context Optimizer, Duplicate Tool Detector, Tool Usage
 * Intelligence and Context Budget fitting. Pure functions (no vscode).
 */

import { compressedTokens } from "../shared/compress.mjs";
import { classifyTool } from "../shared/risk.mjs";

export const usageKey = (serverId, tool) => `${serverId}:${tool}`;

const STOP = new Set([
  "the",
  "a",
  "an",
  "of",
  "to",
  "in",
  "for",
  "and",
  "or",
  "with",
  "on",
  "by",
  "from",
  "is",
  "are",
  "this",
  "that",
  "be",
  "it",
  "as",
  "at",
  "use",
  "used",
  "using",
  "your",
  "you",
  "can",
  "will",
  "returns",
  "return",
  "tool",
  "given",
  "specified",
  "optional",
]);

/** Normalized tool verb+noun tokens: "github_list_issues" → ["list","issue"]. */
export function nameTokens(name) {
  return name
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP.has(w))
    .map((w) => w.replace(/(ies)$/, "y").replace(/(?<=[a-z]{3})s$/, ""));
}

function bag(text) {
  return new Set(nameTokens(text).filter((w) => w.length > 2));
}

export function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

function containment(a, b) {
  if (!a.size || !b.size) return 0;
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  let inter = 0;
  for (const x of small) if (big.has(x)) inter++;
  return inter / small.size;
}

/** Tools on different servers that do the same thing (same normalized name, or very similar name + description). */
export function findDuplicates(rows, usage = {}) {
  const active = rows.filter((r) => r.active);
  const groups = [];
  const used = new Set();
  const prepared = active.map((r) => {
    // strip a leading server prefix like "github_" / "puppeteer_" so names compare across servers
    const label = r.serverLabel.toLowerCase().replace(/[^a-z0-9]+/g, "_");
    const bare = r.name.toLowerCase().replace(new RegExp(`^(${label}|${r.serverId})[_-]`), "");
    return { r, nameKey: nameTokens(bare).join("_"), nameSet: new Set(nameTokens(bare)), descSet: bag(r.description ?? "") };
  });
  for (let i = 0; i < prepared.length; i++) {
    const a = prepared[i];
    const k = usageKey(a.r.serverId, a.r.name);
    if (used.has(k)) continue;
    const members = [a];
    let best = 0;
    for (let j = i + 1; j < prepared.length; j++) {
      const b = prepared[j];
      if (b.r.serverId === a.r.serverId || used.has(usageKey(b.r.serverId, b.r.name))) continue;
      // "screenshot" ⊂ "browser_take_screenshot": containment counts, slightly discounted
      const nameSim =
        a.nameKey && a.nameKey === b.nameKey ? 1 : Math.max(jaccard(a.nameSet, b.nameSet), containment(a.nameSet, b.nameSet) * 0.8);
      const descSim = jaccard(a.descSet, b.descSet);
      const sim = nameSim === 1 ? Math.max(0.8, descSim) : nameSim * 0.6 + descSim * 0.4;
      if (sim >= 0.62 && nameSim >= 0.5) {
        members.push(b);
        best = Math.max(best, sim);
      }
    }
    if (members.length < 2) continue;
    members.forEach((m) => used.add(usageKey(m.r.serverId, m.r.name)));
    const tools = members.map((m) => ({
      serverId: m.r.serverId,
      tool: m.r.name,
      serverLabel: m.r.serverLabel,
      tokens: m.r.tokens,
      calls: usage[usageKey(m.r.serverId, m.r.name)]?.calls ?? 0,
    }));
    // keep the most-used one; ties → the cheapest schema
    const keep = [...tools].sort((x, y) => y.calls - x.calls || x.tokens - y.tokens)[0];
    groups.push({
      key: a.nameKey || a.r.name,
      tools,
      similarity: Math.round(best * 100) / 100,
      keep: { serverId: keep.serverId, tool: keep.tool },
    });
  }
  return groups;
}

const sumTokens = (rows, mode) => rows.reduce((a, r) => a + compressedTokens(r, mode), 0);

export function optimize(input) {
  const { rows, usage, compression } = input;
  const active = rows.filter((r) => r.active);
  const activeTokens = sumTokens(active, compression);
  const recs = [];
  const calls = (r) => usage[usageKey(r.serverId, r.name)]?.calls ?? 0;

  // Schema compression (lossless for behaviour).
  if (compression !== "aggressive" && active.length) {
    const next = compression === "off" ? "light" : "aggressive";
    const saved = activeTokens - sumTokens(active, next);
    if (saved > 200) {
      recs.push({
        id: `compress-${next}`,
        kind: "compress",
        action: "compress",
        compression: next,
        tools: [],
        savings: saved,
        title: `Turn on ${next} schema compression`,
        detail:
          next === "light"
            ? "Shortens long tool descriptions and nested field docs. Names, types and required fields are unchanged."
            : "Keeps one short sentence per tool and strips field docs. Biggest savings; agents may pick tools less precisely.",
      });
    }
  }

  // Expensive tools: top schemas that are rarely or never used.
  const avg = active.length ? activeTokens / active.length : 0;
  const expensive = active
    .filter((r) => r.tokens > Math.max(400, avg * 2.5) && calls(r) <= 1)
    .sort((a, b) => b.tokens - a.tokens)
    .slice(0, 8);
  for (const r of expensive) {
    recs.push({
      id: `expensive-${r.serverId}-${r.name}`,
      kind: "expensive",
      action: "disable",
      tools: [{ serverId: r.serverId, tool: r.name }],
      savings: compressedTokens(r, compression),
      title: `${r.name} costs ~${r.tokens.toLocaleString()} tokens`,
      detail: `${r.serverLabel}: ${(r.tokens / Math.max(1, avg)).toFixed(1)}× the average tool, ${calls(r) ? "used once" : "never used"} recently.`,
    });
  }

  // Verbose descriptions.
  if (compression === "off") {
    const verbose = active
      .filter((r) => (r.description?.length ?? 0) > 900)
      .sort((a, b) => (b.description?.length ?? 0) - (a.description?.length ?? 0))
      .slice(0, 5);
    if (verbose.length) {
      const saved = verbose.reduce((a, r) => a + r.tokens - compressedTokens(r, "light"), 0);
      recs.push({
        id: "verbose",
        kind: "verbose",
        action: "compress",
        compression: "light",
        tools: verbose.map((r) => ({ serverId: r.serverId, tool: r.name })),
        savings: saved,
        title: `${verbose.length} tool description${verbose.length > 1 ? "s are" : " is"} very long`,
        detail: verbose.map((r) => `${r.name} (${r.description.length} chars)`).join(", "),
      });
    }
  }

  // Duplicates across servers.
  const duplicates = findDuplicates(rows, usage);
  for (const g of duplicates) {
    const drop = g.tools.filter((t) => !(t.serverId === g.keep.serverId && t.tool === g.keep.tool));
    const keepRow = g.tools.find((t) => t.serverId === g.keep.serverId && t.tool === g.keep.tool);
    recs.push({
      id: `dup-${g.key}-${g.keep.serverId}`,
      kind: "duplicate",
      action: "disable",
      tools: drop.map((t) => ({ serverId: t.serverId, tool: t.tool })),
      savings: drop.reduce((a, t) => a + t.tokens, 0),
      title: `Overlapping tools: ${g.tools.map((t) => t.tool).join(" ≈ ")}`,
      detail: `Keep ${keepRow.tool} (${keepRow.serverLabel}); disable ${drop.map((t) => `${t.tool} (${t.serverLabel})`).join(", ")}.`,
    });
  }

  // Unused tools (only once we have enough history to judge).
  const unused = input.usageDays >= 3 ? active.filter((r) => calls(r) === 0) : [];
  if (unused.length >= 3) {
    const byServer = new Map();
    for (const r of unused) byServer.set(r.serverId, [...(byServer.get(r.serverId) ?? []), r]);
    for (const [serverId, list] of byServer) {
      if (list.length < 2) continue;
      recs.push({
        id: `unused-${serverId}`,
        kind: "unused",
        action: "disable",
        tools: list.map((r) => ({ serverId, tool: r.name })),
        savings: list.reduce((a, r) => a + compressedTokens(r, compression), 0),
        title: `${list.length} unused tools on ${list[0].serverLabel}`,
        detail: `Not called in the last ${input.usageDays} days: ${list
          .slice(0, 6)
          .map((r) => r.name)
          .join(", ")}${list.length > 6 ? "…" : ""}`,
      });
    }
  }

  // Budget fitting.
  if (input.budget && activeTokens > input.budget) {
    const plan = minimalSet(active, usage, input.budget, compression);
    if (plan.disable.length) {
      recs.unshift({
        id: "budget",
        kind: "budget",
        action: "disable",
        tools: plan.disable,
        savings: activeTokens - plan.tokens,
        title: `Fit the ${input.budget.toLocaleString()}-token budget`,
        detail: `Keep ${plan.keep.length} most useful tools (used, read-only and cheap first) and disable ${plan.disable.length}.`,
      });
    }
  }

  // Non-overlapping total.
  const disabled = new Set(
    recs.filter((r) => r.action === "disable" && r.kind !== "budget").flatMap((r) => r.tools.map((t) => usageKey(t.serverId, t.tool))),
  );
  const bestMode = recs.find((r) => r.kind === "compress")?.compression ?? compression;
  const optimizedTokens = sumTokens(
    active.filter((r) => !disabled.has(usageKey(r.serverId, r.name))),
    bestMode,
  );
  return {
    activeTokens,
    recommendations: recs.sort((a, b) => (a.kind === "budget" ? -1 : b.kind === "budget" ? 1 : b.savings - a.savings)),
    duplicates,
    unused: unused.map((r) => ({ serverId: r.serverId, tool: r.name })),
    optimizedTokens,
  };
}

/**
 * Minimal tool combination under a budget: greedy by value density.
 * value = usage (dominant) + read-only bonus; cost = tokens.
 */
export function minimalSet(active, usage, budget, compression = "off") {
  const scored = active.map((r) => {
    const c = usage[usageKey(r.serverId, r.name)]?.calls ?? 0;
    const risk = classifyTool(r).level;
    const value = c * 10 + (risk === "safe" ? 3 : risk === "moderate" ? 2 : risk === "high" ? 1 : 0.5);
    const cost = compressedTokens(r, compression);
    return { r, value, cost, density: value / Math.max(1, cost) };
  });
  scored.sort((a, b) => b.density - a.density);
  const keep = [];
  const disable = [];
  let tokens = 0;
  for (const s of scored) {
    if (tokens + s.cost <= budget) {
      tokens += s.cost;
      keep.push({ serverId: s.r.serverId, tool: s.r.name });
    } else disable.push({ serverId: s.r.serverId, tool: s.r.name });
  }
  return { keep, disable, tokens };
}
