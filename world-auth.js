// Secure Discord OAuth for the continuous world.
// Server-side only: exports createWorldAuth() -> { handle(req), identity(req), wsProtocol(req) }.
// No credentials are hardcoded; configuration comes from options or environment variables.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const DISCORD_API = "https://discord.com/api";
const AUTHORIZE_URL = "https://discord.com/oauth2/authorize";
export const SESSION_COOKIE = "world_session";
export const STATE_COOKIE = "world_oauth_state";
export const WS_PROTOCOL = "world-auth";
const WS_TOKEN_PREFIX = `${WS_PROTOCOL}.`;
const DEFAULT_SESSION_TTL_SEC = 7 * 24 * 3600;
const DEFAULT_STATE_TTL_SEC = 600;
const DEFAULT_MEMBERSHIP_TTL_MS = 5 * 60_000;
const MAX_CACHE_ENTRIES = 5000;

function parseFlag(value) {
  return ["1", "true", "yes", "on"].includes(String(value ?? "").trim().toLowerCase());
}

function csv(value) {
  if (Array.isArray(value)) return value.map((s) => String(s).trim()).filter(Boolean);
  return String(value ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

function normalizeOrigin(value) {
  let u;
  try { u = new URL(String(value)); } catch { throw new Error(`Invalid origin: ${value}`); }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error(`Invalid origin protocol: ${value}`);
  return u.origin.toLowerCase();
}

function normalizeBaseUrl(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  let u;
  try { u = new URL(raw); } catch { throw new Error(`Invalid public URL: ${raw}`); }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error(`Invalid public URL: ${raw}`);
  return u.origin;
}

function b64urlJson(obj) {
  return Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
}

function parseB64urlJson(text) {
  try {
    const value = JSON.parse(Buffer.from(text, "base64url").toString("utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function hmac(secret, purpose, payload) {
  return createHmac("sha256", secret).update(`${purpose}:${payload}`).digest("base64url");
}

function safeEqual(a, b) {
  const ab = Buffer.from(String(a), "utf8");
  const bb = Buffer.from(String(b), "utf8");
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

function readCookie(req, name) {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() !== name) continue;
    const raw = part.slice(idx + 1).trim();
    try { return decodeURIComponent(raw); } catch { return raw; }
  }
  return null;
}

function formatCookie(name, value, opts) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${opts.path ?? "/"}`,
    `Max-Age=${Math.max(0, Math.floor(opts.maxAge))}`,
    "HttpOnly",
    `SameSite=${opts.sameSite ?? "Lax"}`,
  ];
  if (opts.secure) parts.push("Secure");
  return parts.join("; ");
}

function safeNext(raw) {
  if (typeof raw !== "string") return "/";
  const s = raw.trim();
  if (!s || s.length > 512) return "/";
  if (!s.startsWith("/") || s.startsWith("//") || s.includes("\\")) return "/";
  if (/[\u0000-\u001f\u007f]/.test(s)) return "/";
  if (s.startsWith("/api/auth")) return "/";
  return s;
}

function json(data, status = 200, extraHeaders = {}) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  for (const [key, value] of Object.entries(extraHeaders)) {
    if (Array.isArray(value)) for (const item of value) headers.append(key, item);
    else if (value !== undefined && value !== null) headers.set(key, value);
  }
  return new Response(JSON.stringify(data), { status, headers });
}

function isLocalHostname(hostname) {
  const h = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  return h === "localhost" || h === "127.0.0.1" || h === "::1";
}

function hostFromReq(req) {
  try {
    const u = new URL(req.url);
    const host = req.headers.get("host") || u.host;
    return host;
  } catch {
    return req.headers.get("host") || "";
  }
}

function hostnameOf(hostHeader) {
  const host = String(hostHeader || "").trim().toLowerCase();
  if (!host) return "";
  if (host.startsWith("[")) {
    const end = host.indexOf("]");
    return end > 0 ? host.slice(1, end) : host;
  }
  return host.split(":")[0];
}

export function wsProtocol(req) {
  const offered = (req.headers.get("sec-websocket-protocol") || "")
    .split(",")
    .map((s) => s.trim());
  return offered.includes(WS_PROTOCOL) ? WS_PROTOCOL : null;
}

export function createWorldAuth(options = {}) {
  const env = options.env ?? process.env ?? {};
  const nowFn = typeof options.now === "function" ? options.now : Date.now;
  const nowMs = () => nowFn();
  const nowSec = () => Math.floor(nowMs() / 1000);
  const http = typeof options.fetch === "function" ? options.fetch : (...args) => fetch(...args);

  const clientId = String(
    options.clientId ?? env.WORLD_DISCORD_CLIENT_ID ?? env.DISCORD_CLIENT_ID ?? "",
  ).trim();
  const clientSecret = String(
    options.clientSecret ?? env.WORLD_DISCORD_CLIENT_SECRET ?? env.DISCORD_CLIENT_SECRET ?? "",
  ).trim();
  const botToken = String(
    options.botToken ?? env.WORLD_DISCORD_BOT_TOKEN ?? env.DISCORD_BOT_TOKEN ?? env.DISCORD_TOKEN ?? "",
  ).trim();
  const guildIds = csv(
    options.guildId ?? options.guildIds ?? env.WORLD_DISCORD_GUILD_ID ?? env.DISCORD_GUILD_ID ?? "",
  );
  const publicUrl = normalizeBaseUrl(options.publicUrl ?? env.WORLD_PUBLIC_URL ?? env.PUBLIC_URL ?? "");

  const prefix = env.WORLD_PATH_PREFIX || "";
  if (prefix && prefix !== "/world") throw new Error("Invalid world path");
  const testers = new Set(csv(env.WORLD_ALLOWED_USER_IDS || ""));
  const production = String(env.NODE_ENV ?? "").trim().toLowerCase() === "production";
  const guildAccess = env.WORLD_ACCESS === "guild";
  if (guildAccess && (testers.size || !guildIds.length || guildIds.some(id => !/^\d{17,20}$/.test(id)))) {
    throw new Error("Guild mode requires explicit guild IDs and no tester override");
  }
  if ((production && !guildAccess && testers.size !== 2) || [...testers].some(id => !/^\d{17,20}$/.test(id))) {
    throw new Error("Expected two explicit Discord testers");
  }
  const admitted = id => !testers.size || testers.has(id);
  const devFlag = options.dev !== undefined ? Boolean(options.dev) : parseFlag(env.WORLD_AUTH_DEV);
  // Local-only dev mode is never honoured under NODE_ENV=production.
  const dev = devFlag && !production && !guildAccess && !testers.size;

  let sessionSecret = String(
    options.sessionSecret ?? env.WORLD_SESSION_SECRET ?? env.SESSION_SECRET ?? "",
  ).trim();
  const sessionTtlSec = Number.isFinite(Number(options.sessionTtlSec))
    ? Math.max(60, Math.floor(Number(options.sessionTtlSec)))
    : DEFAULT_SESSION_TTL_SEC;
  const stateTtlSec = Number.isFinite(Number(options.stateTtlSec))
    ? Math.max(30, Math.floor(Number(options.stateTtlSec)))
    : DEFAULT_STATE_TTL_SEC;
  const membershipTtlMs = Number.isFinite(Number(options.membershipTtlMs))
    ? Math.max(0, Number(options.membershipTtlMs))
    : DEFAULT_MEMBERSHIP_TTL_MS;

  if (!sessionSecret) {
    if (dev) sessionSecret = randomBytes(32).toString("hex");
    else throw new Error("WORLD_SESSION_SECRET is required");
  } else if (!dev && sessionSecret.length < 32) {
    throw new Error("WORLD_SESSION_SECRET must be at least 32 characters");
  }
  if (!dev) {
    if (!clientId || !clientSecret) throw new Error("Discord OAuth credentials are required");
    if (!botToken) throw new Error("Discord bot token is required for membership checks");
    if (!guildIds.length) throw new Error("DISCORD_GUILD_ID is required");
  }

  const allowedOrigins = new Set();
  for (const raw of csv(options.allowedOrigins ?? env.WORLD_ALLOWED_ORIGINS ?? "")) {
    allowedOrigins.add(normalizeOrigin(raw));
  }
  if (publicUrl) allowedOrigins.add(new URL(publicUrl).origin.toLowerCase());
  // Exact Activity proxy origin for this application only (no wildcards).
  if (clientId) allowedOrigins.add(`https://${clientId}.discordsays.com`);

  function isSecure(req) {
    if (publicUrl.startsWith("https://")) return true;
    const proto = (req.headers.get("x-forwarded-proto") || "").split(",")[0].trim().toLowerCase();
    if (proto === "https") return true;
    try { return new URL(req.url).protocol === "https:"; } catch { return false; }
  }

  function requestOrigin(req) {
    try {
      const u = new URL(req.url);
      const proto = (req.headers.get("x-forwarded-proto") || "").split(",")[0].trim().toLowerCase()
        || u.protocol.replace(":", "");
      return `${proto}://${u.host}`.toLowerCase();
    } catch {
      return "";
    }
  }

  function resolveBase(req) {
    if (publicUrl) return publicUrl;
    const u = new URL(req.url);
    const proto = (req.headers.get("x-forwarded-proto") || "").split(",")[0].trim().toLowerCase()
      || u.protocol.replace(":", "");
    const host = req.headers.get("host") || u.host;
    return `${proto}://${host}`;
  }

  function isLocalRequest(req) {
    const host = hostFromReq(req);
    if (!isLocalHostname(hostnameOf(host))) return false;
    // Reject proxied / tunneled requests that merely claim a local Host.
    if (req.headers.get("x-forwarded-for")) return false;
    if (req.headers.get("x-real-ip")) return false;
    if (req.headers.get("forwarded")) return false;
    if (req.headers.get("cf-connecting-ip")) return false;
    const xfHost = req.headers.get("x-forwarded-host");
    if (xfHost) {
      const first = xfHost.split(",")[0].trim();
      if (!isLocalHostname(hostnameOf(first))) return false;
    }
    const origin = req.headers.get("origin");
    if (origin) {
      try {
        if (!isLocalHostname(new URL(origin).hostname)) return false;
      } catch {
        return false;
      }
    }
    return true;
  }

  function originAllowed(origin, req) {
    if (!origin || typeof origin !== "string") return false;
    let norm;
    try {
      const u = new URL(origin);
      if (u.protocol !== "http:" && u.protocol !== "https:") return false;
      norm = u.origin.toLowerCase();
    } catch {
      return false;
    }
    if (allowedOrigins.has(norm)) return true;
    const self = requestOrigin(req);
    if (self && norm === self) return true;
    if (dev && isLocalRequest(req)) {
      try {
        if (isLocalHostname(new URL(norm).hostname)) return true;
      } catch { /* ignore */ }
    }
    return false;
  }

  function devAllowed(req) {
    return dev && isLocalRequest(req);
  }

  function requireConfig() {
    return Boolean(clientId && clientSecret && botToken && guildIds.length);
  }

  // --- signed state ---
  function makeState(payload) {
    const body = b64urlJson({
      n: randomBytes(18).toString("base64url"),
      e: nowSec() + stateTtlSec,
      ...payload,
    });
    return `${body}.${hmac(sessionSecret, "state", body)}`;
  }

  function verifyState(token, purpose) {
    if (typeof token !== "string" || token.length > 2048) return null;
    const idx = token.lastIndexOf(".");
    if (idx <= 0) return null;
    const body = token.slice(0, idx);
    const sig = token.slice(idx + 1);
    if (!safeEqual(sig, hmac(sessionSecret, "state", body))) return null;
    const p = parseB64urlJson(body);
    if (!p) return null;
    if (p.p !== purpose) return null;
    if (typeof p.n !== "string" || !p.n) return null;
    if (typeof p.e !== "number" || !Number.isFinite(p.e) || p.e <= nowSec()) return null;
    return p;
  }

  // --- signed expiring sessions ---
  function makeSession({ sub, name, isDev }) {
    const payload = { sub, name, iat: nowSec(), e: nowSec() + sessionTtlSec, d: isDev ? 1 : 0 };
    const body = b64urlJson(payload);
    return {
      token: `${body}.${hmac(sessionSecret, "session", body)}`,
      user: { id: sub, name, dev: Boolean(isDev) },
    };
  }

  function verifySession(token) {
    if (typeof token !== "string" || token.length > 4096) return null;
    const idx = token.lastIndexOf(".");
    if (idx <= 0) return null;
    const body = token.slice(0, idx);
    const sig = token.slice(idx + 1);
    if (!safeEqual(sig, hmac(sessionSecret, "session", body))) return null;
    const p = parseB64urlJson(body);
    if (!p) return null;
    if (typeof p.sub !== "string" || !p.sub || p.sub.length > 80) return null;
    if (typeof p.name !== "string") return null;
    if (typeof p.e !== "number" || !Number.isFinite(p.e) || p.e <= nowSec()) return null;
    return { sub: p.sub, name: p.name, dev: p.d === 1, exp: p.e };
  }

  function sessionCookie(req, token) {
    return formatCookie(SESSION_COOKIE, token, {
      maxAge: sessionTtlSec,
      secure: isSecure(req),
      path: prefix || "/",
      sameSite: "Lax",
    });
  }

  function clearStateCookie(req) {
    return formatCookie(STATE_COOKIE, "", {
      maxAge: 0,
      secure: isSecure(req),
      path: `${prefix}/api/auth`,
      sameSite: "Lax",
    });
  }

  // --- Discord API ---
  async function fetchDiscordUser(accessToken) {
    let resp;
    try {
      resp = await http(`${DISCORD_API}/users/@me`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    } catch {
      return null;
    }
    if (!resp || !resp.ok) return null;
    let raw;
    try { raw = await resp.json(); } catch { return null; }
    if (!raw || typeof raw !== "object") return null;
    const id = typeof raw.id === "string" ? raw.id.trim() : "";
    if (!id || id.length > 64) return null;
    return {
      id,
      username: typeof raw.username === "string" ? raw.username : "",
      globalName: typeof raw.global_name === "string" ? raw.global_name : null,
      avatar: typeof raw.avatar === "string" ? raw.avatar : null,
    };
  }

  const memberCache = new Map();

  async function fetchMembership(userId) {
    if (!guildIds.length || !botToken) return null;
    for (const guildId of guildIds) {
      let resp;
      try {
        resp = await http(
          `${DISCORD_API}/guilds/${encodeURIComponent(guildId)}/members/${encodeURIComponent(userId)}`,
          { headers: { Authorization: `Bot ${botToken}` } },
        );
      } catch {
        return null; // fail closed on transport errors
      }
      if (resp && resp.ok) {
        let member = null;
        try { member = await resp.json(); } catch { member = {}; }
        if (member?.user?.id !== userId || member.pending === true) return null;
        return { guildId, member };
      }
      if (resp && (resp.status === 404 || resp.status === 403)) continue;
      return null; // unexpected Discord error: fail closed
    }
    return null;
  }

  async function cachedMembership(userId, refresh = false) {
    const now = nowMs();
    const hit = memberCache.get(userId);
    if (!refresh && hit && hit.expiresAt > now) return hit.member;
    const member = await fetchMembership(userId);
    if (memberCache.size >= MAX_CACHE_ENTRIES) {
      for (const [key, entry] of memberCache) {
        if (entry.expiresAt <= now) memberCache.delete(key);
      }
      if (memberCache.size >= MAX_CACHE_ENTRIES) {
        const first = memberCache.keys().next().value;
        if (first !== undefined) memberCache.delete(first);
      }
    }
    memberCache.set(userId, { member, expiresAt: now + membershipTtlMs });
    return member;
  }

  function displayName(user, member) {
    const m = member && typeof member === "object" ? member : {};
    const candidates = [
      m.nick,
      m.user && m.user.global_name,
      user.globalName,
      m.user && m.user.username,
      user.username,
    ];
    for (const candidate of candidates) {
      if (typeof candidate === "string" && candidate.trim()) return candidate.trim().slice(0, 80);
    }
    return "旅行者";
  }

  async function verifyGuildAndName(accessToken) {
    const user = await fetchDiscordUser(accessToken);
    if (!user) return { error: json({ detail: "无法获取 Discord 用户信息" }, 502) };
    if (!admitted(user.id)) return { error: json({ detail: "世界暂未向该账号开放" }, 403) };
    const membership = await cachedMembership(user.id, true);
    if (!membership) return { error: json({ detail: "需要先加入服务器" }, 403) };
    return { user, name: displayName(user, membership.member) };
  }

  async function exchangeCode(code, redirectUri) {
    const form = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "authorization_code",
      code,
    });
    if (redirectUri) form.set("redirect_uri", redirectUri);
    let resp;
    try {
      resp = await http(`${DISCORD_API}/oauth2/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form,
      });
    } catch {
      return null;
    }
    if (!resp || !resp.ok) return null;
    let data;
    try { data = await resp.json(); } catch { return null; }
    const token = data && typeof data.access_token === "string" ? data.access_token : "";
    return token || null;
  }

  // --- identity resolution (cookies, bearer, WS subprotocol) ---
  function candidateTokens(req) {
    const tokens = [];
    const cookie = readCookie(req, SESSION_COOKIE);
    if (cookie) tokens.push(cookie);
    const authHeader = req.headers.get("authorization") || "";
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match && match[1].trim()) tokens.push(match[1].trim());
    const isWs = (req.headers.get("upgrade") || "").toLowerCase() === "websocket";
    if (isWs) {
      const offered = (req.headers.get("sec-websocket-protocol") || "").split(",");
      for (const raw of offered) {
        const proto = raw.trim();
        if (proto.startsWith(WS_TOKEN_PREFIX)) {
          const token = proto.slice(WS_TOKEN_PREFIX.length).trim();
          if (token) tokens.push(token);
        }
      }
    }
    return tokens;
  }

  async function identity(req) {
    const isWs = (req.headers.get("upgrade") || "").toLowerCase() === "websocket";
    if (isWs) {
      const origin = req.headers.get("origin");
      // Browser WebSocket handshakes always carry Origin; reject cross-origin ones.
      if (origin && !originAllowed(origin, req)) return null;
    }
    for (const token of candidateTokens(req)) {
      const session = verifySession(token);
      if (!session || !admitted(session.sub)) continue;
      if (session.dev) {
        if (!devAllowed(req)) continue;
        return { id: session.sub, name: session.name, dev: true };
      }
      const member = await cachedMembership(session.sub);
      if (!member) continue;
      // A signed session identifies the account, not its current guild nickname.
      const name = displayName({ username: session.name }, member.member);
      return { id: session.sub, name, dev: false };
    }
    return null;
  }

  // --- route handlers ---
  function devIdentity(url) {
    const rawId = (url.searchParams.get("dev_id") || "dev-local").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 64);
    const rawName = (url.searchParams.get("dev_name") || "本地旅人").replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 40);
    return { id: rawId || "dev-local", name: rawName || "本地旅人" };
  }

  function devLoginResponse(req, url) {
    const next = safeNext(url.searchParams.get("next"));
    const user = devIdentity(url);
    const session = makeSession({ sub: user.id, name: user.name, isDev: true });
    return new Response(null, {
      status: 302,
      headers: {
        Location: next,
        "Set-Cookie": sessionCookie(req, session.token),
        "Cache-Control": "no-store",
      },
    });
  }

  function handleLogin(req, url) {
    const next = safeNext(url.searchParams.get("next"));
    if (devAllowed(req)) return devLoginResponse(req, url);
    if (!clientId || !clientSecret) return json({ detail: "Discord OAuth 未配置" }, 503);
    const popup = url.searchParams.get("popup") === "1";
    let popupOrigin = "";
    if (popup) {
      const requested = url.searchParams.get("origin");
      if (requested && originAllowed(requested, req)) {
        try { popupOrigin = new URL(requested).origin; } catch { popupOrigin = ""; }
      }
    }
    const state = (prefix ? "world." : "") + makeState({ p: "web", nxt: next, pop: popup ? 1 : 0, org: popupOrigin });
    const base = resolveBase(req);
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: prefix ? base : `${base}/api/auth/callback`,
      response_type: "code",
      scope: "identify",
      state,
    });
    return new Response(null, {
      status: 302,
      headers: {
        Location: `${AUTHORIZE_URL}?${params.toString()}`,
        "Set-Cookie": formatCookie(STATE_COOKIE, state, {
          maxAge: stateTtlSec,
          secure: isSecure(req),
          path: `${prefix}/api/auth`,
          sameSite: "Lax",
        }),
        "Cache-Control": "no-store",
      },
    });
  }

  const usedStates = new Map();

  function consumeActivityState(state) {
    const parsed = verifyState(state, "activity");
    if (!parsed) return null;
    const now = nowSec();
    for (const [nonce, exp] of usedStates) if (exp <= now) usedStates.delete(nonce);
    if (usedStates.has(parsed.n)) return null;
    if (usedStates.size >= MAX_CACHE_ENTRIES) {
      const first = usedStates.keys().next().value;
      if (first !== undefined) usedStates.delete(first);
    }
    usedStates.set(parsed.n, parsed.e);
    return parsed;
  }

  function handleState(req) {
    const origin = req.headers.get("origin");
    if (origin && !originAllowed(origin, req)) return json({ detail: "非法来源" }, 403);
    if (!clientId && !devAllowed(req)) return json({ detail: "Discord OAuth 未配置" }, 503);
    const state = makeState({ p: "activity" });
    return json({
      state,
      clientId: clientId || null,
      origin: resolveBase(req),
      dev: devAllowed(req),
    });
  }

  // The parent Lobby already completed Discord SDK authentication. Exchange
  // its bearer only for a world session after checking app and membership.
  async function handleLobby(req) {
    if (!requireConfig() || req.headers.get("origin") !== `https://${clientId}.discordsays.com`) {
      return json({ detail: "非法来源" }, 403);
    }
    const authorization = req.headers.get("authorization") || "";
    if (!/^Bearer [^\s]{1,2048}$/.test(authorization)) return json({ detail: "需要登录" }, 401);
    const response = await http(`${DISCORD_API}/oauth2/@me`, { headers: { Authorization: authorization } });
    if (!response.ok) return json({ detail: "授权无效" }, 401);
    const grant = await response.json();
    if (grant.application?.id !== clientId || !grant.scopes?.includes("identify")) {
      return json({ detail: "授权应用不匹配" }, 403);
    }
    const verified = await verifyGuildAndName(authorization.slice(7));
    if (verified.error) return verified.error;
    const session = makeSession({ sub: verified.user.id, name: verified.name, isDev: false });
    return json({ user: session.user, token: session.token, dev: false });
  }

  async function handleActivity(req) {
    if (!originAllowed(req.headers.get("origin"), req)) return json({ detail: "非法来源" }, 403);
    let body;
    try { body = await req.json(); } catch { return json({ detail: "请求体不是合法 JSON" }, 400); }
    const code = body && typeof body.code === "string" ? body.code.trim() : "";
    const state = body && typeof body.state === "string" ? body.state.trim() : "";
    if (!code || !state) return json({ detail: "缺少 code 或 state" }, 400);
    if (!consumeActivityState(state)) return json({ detail: "登录状态校验失败" }, 400);
    if (!requireConfig()) return json({ detail: "Discord OAuth 未配置完整" }, 503);
    const accessToken = await exchangeCode(code, null);
    if (!accessToken) return json({ detail: "Discord 授权码换取失败" }, 502);
    const verified = await verifyGuildAndName(accessToken);
    if (verified.error) return verified.error;
    const session = makeSession({ sub: verified.user.id, name: verified.name, isDev: false });
    return json(
      { user: session.user, token: session.token, dev: false },
      200,
      { "Set-Cookie": sessionCookie(req, session.token) },
    );
  }

  async function handleCallback(req, url) {
    const code = url.searchParams.get("code") || "";
    const state = url.searchParams.get("state") || "";
    const cookieState = readCookie(req, STATE_COOKIE);
    if (!code || !state) return json({ detail: "缺少 code 或 state 参数" }, 400);
    if (!cookieState || !safeEqual(cookieState, state)) return json({ detail: "登录状态校验失败" }, 400);
    if (prefix && !state.startsWith("world.")) return json({ detail: "登录状态校验失败" }, 400);
    const parsed = verifyState(prefix ? state.slice(6) : state, "web");
    if (!parsed) return json({ detail: "登录状态校验失败" }, 400);
    if (!requireConfig()) return json({ detail: "Discord OAuth 未配置完整" }, 503);
    const base = resolveBase(req);
    const accessToken = await exchangeCode(code, prefix ? base : `${base}/api/auth/callback`);
    if (!accessToken) return json({ detail: "Discord 授权码换取失败" }, 502);
    const verified = await verifyGuildAndName(accessToken);
    if (verified.error) return verified.error;
    const session = makeSession({ sub: verified.user.id, name: verified.name, isDev: false });
    const cookieHeader = [sessionCookie(req, session.token), clearStateCookie(req)];
    const next = prefix ? `${prefix}/` : safeNext(parsed.nxt);
    if (parsed.pop === 1) {
      const targetOrigin = typeof parsed.org === "string" && parsed.org ? parsed.org : "";
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>登录完成</title></head><body><p>登录完成，可以关闭此窗口。</p><script>(async function(){try{var r=await fetch('${prefix}/api/auth/session',{credentials:'same-origin'});var d=await r.json();if(d&&d.user&&typeof d.token==='string'&&window.opener){window.opener.postMessage({type:'world-auth-session',user:d.user,token:d.token},${JSON.stringify(targetOrigin)}||window.location.origin)}}catch(e){}setTimeout(function(){window.close()},150)})()</script></body></html>`;
      const htmlHeaders = new Headers({
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      });
      for (const cookie of cookieHeader) htmlHeaders.append("Set-Cookie", cookie);
      return new Response(html, { status: 200, headers: htmlHeaders });
    }
    const redirectHeaders = new Headers({ Location: next, "Cache-Control": "no-store" });
    for (const cookie of cookieHeader) redirectHeaders.append("Set-Cookie", cookie);
    return new Response(null, { status: 302, headers: redirectHeaders });
  }

  function handleLogout(req) {
    if (!originAllowed(req.headers.get("origin"), req)) return json({ detail: "非法来源" }, 403);
    return json({ ok: true }, 200, {
      "Set-Cookie": formatCookie(SESSION_COOKIE, "", {
        maxAge: 0,
        secure: isSecure(req),
        path: prefix || "/",
        sameSite: "Lax",
      }),
    });
  }

  async function handleSession(req) {
    const user = await identity(req);
    if (!user) return json({ detail: "未登录" }, 401);
    let token = null;
    for (const candidate of candidateTokens(req)) {
      if (verifySession(candidate)) { token = candidate; break; }
    }
    if (!token) return json({ detail: "未登录" }, 401);
    return json({ user, token, dev: user.dev });
  }

  async function handleMe(req) {
    const user = await identity(req);
    if (!user) return json({ detail: "未登录" }, 401);
    return json(user);
  }

  async function handle(req) {
    let url;
    try { url = new URL(req.url); } catch { return null; }
    const pathname = url.pathname;
    const method = String(req.method || "GET").toUpperCase();
    const isAuthRoute =
      pathname === "/api/auth/login" || pathname === "/api/auth/callback" ||
      pathname === "/api/auth/dev-login" || pathname === "/api/auth/state" ||
      pathname === "/api/auth/lobby" || pathname === "/api/auth/activity" || pathname === "/api/auth/logout" ||
      pathname === "/api/auth/session" || pathname === "/api/me";
    if (!isAuthRoute) return null;
    try {
      if (pathname === "/api/auth/login") {
        return method === "GET" || method === "HEAD" ? handleLogin(req, url) : json({ detail: "Method Not Allowed" }, 405);
      }
      if (pathname === "/api/auth/callback") {
        return method === "GET" ? await handleCallback(req, url) : json({ detail: "Method Not Allowed" }, 405);
      }
      if (pathname === "/api/auth/dev-login") {
        if (method !== "GET") return json({ detail: "Method Not Allowed" }, 405);
        if (!devAllowed(req)) return json({ detail: "本地开发登录未启用" }, 403);
        return devLoginResponse(req, url);
      }
      if (pathname === "/api/auth/state") {
        return method === "GET" ? handleState(req) : json({ detail: "Method Not Allowed" }, 405);
      }
      if (pathname === "/api/auth/lobby") {
        return method === "POST" ? await handleLobby(req) : json({ detail: "Method Not Allowed" }, 405);
      }
      if (pathname === "/api/auth/activity") {
        return method === "POST" ? await handleActivity(req) : json({ detail: "Method Not Allowed" }, 405);
      }
      if (pathname === "/api/auth/logout") {
        return method === "POST" ? handleLogout(req) : json({ detail: "Method Not Allowed" }, 405);
      }
      if (pathname === "/api/auth/session") {
        return method === "GET" ? await handleSession(req) : json({ detail: "Method Not Allowed" }, 405);
      }
      if (pathname === "/api/me") {
        return method === "GET" ? await handleMe(req) : json({ detail: "Method Not Allowed" }, 405);
      }
    } catch {
      return json({ detail: "服务器内部错误" }, 500);
    }
    return null;
  }

  return { handle, identity, wsProtocol };
}
