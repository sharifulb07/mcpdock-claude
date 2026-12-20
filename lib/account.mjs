/**
 * Connects this plugin to an MCP Dock account and checks the plan.
 *
 * - Nothing is sent until the person asks to connect.
 * - Only https://www.twosistech.com is contacted. Redirects are refused.
 * - Sign-in and payment happen in the browser. This plugin never sees a
 *   password or card number and can't buy anything.
 * - Connecting: the plugin makes a random secret and puts only its SHA-256 hash
 *   in the link. After the signed-in person approves that hash on the website,
 *   the plugin exchanges the secret, once, for a licence. The secret itself is
 *   never shown, so the link and the code are useless to anyone who sees them.
 * - Licences are ES256-signed tokens, checked here with the public key.
 */
import { createHash, createPublicKey, randomBytes, verify } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { LICENSE_PUBLIC_KEY } from "./engine/license/publicKey.mjs";
import { tierFromClaims } from "./engine/shared/plans.mjs";

export const SITE = "https://www.twosistech.com/mcpdock";
const ISSUER = "mcp-dock";
const AUDIENCE = "mcp-dock-extension";
const REFRESH_AFTER_S = 6 * 60 * 60;
/** When a feature isn't in the saved plan, look for a new purchase at most this often. */
const PURCHASE_CHECK_MS = 30_000;
const CONNECT_TTL_MS = 10 * 60_000;
const TIMEOUT_MS = 15_000;
const MAX_RESPONSE_BYTES = 64 * 1024;

const sha256 = (v) => createHash("sha256").update(v).digest("hex");

/** Short code shown by Claude and typed on the website, so a person can't approve someone else's link by accident. */
export function confirmationCode(challenge) {
  const hex = sha256(`mcpdock-claude:${challenge}`).slice(0, 8).toUpperCase();
  return `${hex.slice(0, 4)}-${hex.slice(4)}`;
}

/** Returns the claims, or null unless the token is ours, for this device, and (by default) in date. */
export function verifyLicence(token, { device, publicKey = LICENSE_PUBLIC_KEY, now = Date.now(), ignoreExpiry = false }) {
  try {
    if (typeof token !== "string" || token.length > 8192) return null;
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const decode = (part) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    // The algorithm is fixed here, never taken from the token.
    if (decode(parts[0]).alg !== "ES256") return null;
    const signature = Buffer.from(parts[2], "base64url");
    const key = { key: createPublicKey(publicKey), dsaEncoding: "ieee-p1363" };
    if (signature.length !== 64 || !verify("sha256", Buffer.from(`${parts[0]}.${parts[1]}`), key, signature)) return null;
    const claims = decode(parts[1]);
    if (claims.iss !== ISSUER || claims.aud !== AUDIENCE || claims.device !== device) return null;
    if (typeof claims.exp !== "number" || (!ignoreExpiry && claims.exp * 1000 <= now)) return null;
    return claims;
  } catch {
    return null;
  }
}

/** The saved connection: { deviceId, deviceSecret, licenceToken }, or null. */
export function readSaved(dataDir) {
  try {
    const saved = JSON.parse(fs.readFileSync(path.join(dataDir, "account.json"), "utf8"));
    const ok = /^[a-f0-9]{32}$/.test(saved.deviceId) && typeof saved.deviceSecret === "string" && typeof saved.licenceToken === "string";
    return ok ? saved : null;
  } catch {
    return null;
  }
}

export class Account {
  /** The options exist for the tests; server.mjs always uses the defaults. */
  constructor({ dataDir, site = SITE, publicKey = LICENSE_PUBLIC_KEY, fetchImpl = fetch, now = Date.now }) {
    Object.assign(this, { dataDir, site, publicKey, fetchImpl, now });
    this.pending = null;
    this.lastPurchaseCheck = 0;
  }

  saved() {
    return readSaved(this.dataDir);
  }

  claims() {
    const saved = this.saved();
    return saved && verifyLicence(saved.licenceToken, { device: saved.deviceId, publicKey: this.publicKey, now: this.now() });
  }

  /** "starter", "pro" or "advanced". */
  tier() {
    return tierFromClaims(this.claims());
  }

  save(data) {
    fs.mkdirSync(this.dataDir, { recursive: true, mode: 0o700 });
    const file = path.join(this.dataDir, "account.json");
    const tmp = `${file}.${randomBytes(6).toString("hex")}.tmp`;
    // Readable by the owner only; replaced in one step so a crash can't leave half a file.
    fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, file);
  }

  forget() {
    fs.rmSync(path.join(this.dataDir, "account.json"), { force: true });
  }

  async post(route, body) {
    let res;
    try {
      res = await this.fetchImpl(`${this.site}/api/license/${route}`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(body),
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return { status: 0, data: {} };
    }
    let data = {};
    try {
      const text = await res.text();
      if (text.length <= MAX_RESPONSE_BYTES) data = JSON.parse(text) ?? {};
    } catch {
      // Not JSON: the status code is enough.
    }
    return { status: res.status, data };
  }

  /** Starts connecting. Sends nothing: returns the link to open and the code to type there. */
  connect() {
    const verifier = randomBytes(32).toString("base64url");
    const challenge = sha256(verifier);
    this.pending = { verifier, deviceId: this.saved()?.deviceId ?? randomBytes(16).toString("hex"), expires: this.now() + CONNECT_TTL_MS };
    return { url: `${this.site}/connect/claude?challenge=${challenge}`, code: confirmationCode(challenge) };
  }

  /** @returns "connected" | "waiting" | "expired" | "offline" | "busy" | { refused: string } */
  async finishConnect() {
    const pending = this.pending;
    if (!pending || this.now() > pending.expires) {
      this.pending = null;
      return "expired";
    }
    const { status, data } = await this.post("activate", {
      code: pending.verifier,
      deviceId: pending.deviceId,
      deviceName: "Claude Code plugin",
      platform: process.platform,
    });
    if (status === 400) return "waiting";
    if (status === 429) return "busy";
    if (status === 403) {
      this.pending = null;
      return { refused: typeof data.error === "string" ? data.error : "The website refused this device." };
    }
    if (status !== 200) return "offline";
    const ok = typeof data.deviceSecret === "string" && verifyLicence(data.licenseToken, { device: pending.deviceId, publicKey: this.publicKey, now: this.now() });
    this.pending = null;
    if (!ok) return { refused: "The licence from the website could not be verified." };
    this.save({ deviceId: pending.deviceId, deviceSecret: data.deviceSecret, licenceToken: data.licenseToken });
    return "connected";
  }

  /** Gets the current plan when asked, or when the saved licence is more than 6 hours old. */
  async refresh({ force = false } = {}) {
    const saved = this.saved();
    if (!saved) return "not-connected";
    const claims = this.claims();
    if (!force && claims && this.now() / 1000 - (claims.iat ?? 0) < REFRESH_AFTER_S) return "current";
    const { status, data } = await this.post("refresh", { deviceId: saved.deviceId, deviceSecret: saved.deviceSecret });
    if (status === 401 || status === 403) {
      this.forget();
      return "removed";
    }
    if (status !== 200 || !verifyLicence(data.licenseToken, { device: saved.deviceId, publicKey: this.publicKey, now: this.now() })) return "offline";
    this.save({ ...saved, licenceToken: data.licenseToken });
    return "refreshed";
  }

  /** The plan doesn't include something: the user may have just paid, so check, but not on every call. */
  async checkForPurchase() {
    if (this.now() - this.lastPurchaseCheck < PURCHASE_CHECK_MS) return "current";
    this.lastPurchaseCheck = this.now();
    return this.refresh({ force: true });
  }

  async disconnect() {
    const saved = this.saved();
    this.pending = null;
    if (!saved) return "not-connected";
    const { status } = await this.post("deactivate", { deviceId: saved.deviceId, deviceSecret: saved.deviceSecret });
    this.forget();
    return status === 200 ? "disconnected" : "local-only";
  }

  pricingUrl(plan, cycle) {
    return `${this.site}/pricing?${new URLSearchParams({ plan, cycle, for: "claude" })}`;
  }
}
