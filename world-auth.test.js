import { test, expect, describe, beforeEach } from "bun:test";
import { createWorldAuth, wsProtocol, SESSION_COOKIE, STATE_COOKIE } from "./world-auth.js";
import { login, logout, authToken, authFetch, wsProtocols, wsUrl, isActivity } from "./world-login.js";

const CLIENT_ID = "123456789012345678";
const GUILD_ID = "guild-1";
const SECRET = "session-secret-0123456789abcdefghijklmnop";
const BASE_ENV = {
  DISCORD_CLIENT_ID: CLIENT_ID,
  DISCORD_CLIENT_SECRET: "client-secret-value",
  DISCORD_BOT_TOKEN: "bot-token-value",
  DISCORD_GUILD_ID: GUILD_ID,
  WORLD_SESSION_SECRET: SECRET,
  WORLD_PUBLIC_URL: "https://world.example.com",
};
const PUBLIC = "https://world.example.com";
const ACTIVITY_ORIGIN = `https://${CLIENT_ID}.discordsays.com`;

function createDiscordMock(options = {}) {
  const state = {
    members: new Set(options.members ?? ["user-1"]),
    nick: options.nick ?? null,
    tokenCalls: 0,
    userCalls: 0,
    memberCalls: 0,
    failMembers: false,
    failToken: false,
    lastTokenBody: null,
  };
  async function fetchMock(input, init = {}) {
    const url = String(input);
    const headers = new Headers(init.headers || {});
    if (url === "https://discord.com/api/oauth2/token") {
      state.tokenCalls += 1;
      if (state.failToken) return new Response("down", { status: 503 });
      const body = new URLSearchParams(String(init.body || ""));
      state.lastTokenBody = body;
      if (body.get("grant_type") !== "authorization_code" || !body.get("code")) {
        return new Response(JSON.stringify({ error: "invalid_request" }), { status: 400 });
      }
      if (body.get("client_id") !== CLIENT_ID || body.get("client_secret") !== "client-secret-value") {
        return new Response(JSON.stringify({ error: "invalid_client" }), { status: 401 });
      }
      return Response.json({ access_token: `access-${body.get("code")}`, token_type: "Bearer" });
    }
    if (url === "https://discord.com/api/users/@me") {
      state.userCalls += 1;
      const auth = headers.get("authorization") || "";
      if (!auth.startsWith("Bearer access-")) return new Response("unauthorized", { status: 401 });
      return Response.json({ id: "user-1", username: "alice", global_name: "Alice G", avatar: null });
    }
    const memberMatch = /^https:\/\/discord\.com\/api\/guilds\/([^/]+)\/members\/([^/]+)$/.exec(url);
    if (memberMatch) {
      state.memberCalls += 1;
      if (state.failMembers) throw new Error("discord unreachable");
      if (headers.get("authorization") !== "Bot bot-token-value") return new Response("forbidden", { status: 401 });
      if (memberMatch[1] !== GUILD_ID) return new Response("not found", { status: 404 });
      if (!state.members.has(memberMatch[2])) {
        return new Response(JSON.stringify({ message: "Unknown Member" }), { status: 404 });
      }
      return Response.json({
        nick: state.nick,
        user: { id: memberMatch[2], username: "alice", global_name: "Alice G" },
      });
    }
    throw new Error(`unexpected fetch: ${url}`);
  }
  return { fetch: fetchMock, state };
}

function setup(options = {}) {
  const clock = { ms: 1_700_000_000_000 };
  const discord = options.discord ?? createDiscordMock(options.discordOptions);
  const env = { ...BASE_ENV, ...(options.env ?? {}) };
  const auth = createWorldAuth({
    env,
    fetch: options.fetch ?? discord.fetch,
    now: () => clock.ms,
    ...(options.authOptions ?? {}),
  });
  return { auth, clock, discord: discord.state, fetch: discord.fetch };
}

function setCookies(res) {
  if (typeof res.headers.getSetCookie === "function") return res.headers.getSetCookie();
  const raw = res.headers.get("set-cookie");
  return raw ? [raw] : [];
}

function cookiePair(res, name) {
  for (const raw of setCookies(res)) {
    if (raw.startsWith(`${name}=`)) return raw.split(";")[0];
  }
  return null;
}

function cookieHeader(res, name) {
  for (const raw of setCookies(res)) {
    if (raw.startsWith(`${name}=`)) return raw;
  }
  return null;
}

async function beginWebLogin(auth, next = "/play") {
  const res = await auth.handle(
    new Request(`${PUBLIC}/api/auth/login?next=${encodeURIComponent(next)}`, { headers: { host: "world.example.com" } }),
  );
  const location = new URL(res.headers.get("location"));
  const state = location.searchParams.get("state");
  const stateCookie = cookiePair(res, STATE_COOKIE);
  return { res, location, state, stateCookie };
}

async function completeWebLogin(auth, state, stateCookie, { code = "code-1", origin = PUBLIC } = {}) {
  const url = `${origin}/api/auth/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`;
  const headers = {};
  if (stateCookie) headers.cookie = stateCookie;
  return auth.handle(new Request(url, { headers }));
}

async function signInWeb(auth, next = "/play") {
  const started = await beginWebLogin(auth, next);
  const callback = await completeWebLogin(auth, started.state, started.stateCookie);
  return { ...started, callback, sessionCookie: cookiePair(callback, SESSION_COOKIE) };
}

describe("configuration and fail-closed startup", () => {
  test("refuses to start in production-like mode without credentials or a strong secret", () => {
    expect(() => createWorldAuth({ env: {} })).toThrow();
    expect(() => createWorldAuth({ env: { ...BASE_ENV, WORLD_SESSION_SECRET: "short" } })).toThrow();
    expect(() => createWorldAuth({ env: { ...BASE_ENV, DISCORD_BOT_TOKEN: "" } })).toThrow();
    expect(() => createWorldAuth({ env: { ...BASE_ENV, DISCORD_GUILD_ID: "" } })).toThrow();
    expect(() => createWorldAuth({ env: { WORLD_AUTH_DEV: "1", NODE_ENV: "production" } })).toThrow();
    // With real credentials present, production starts but the dev flag is ignored.
    const prod = createWorldAuth({ env: { ...BASE_ENV, WORLD_ALLOWED_USER_IDS: "111111111111111111,222222222222222222", WORLD_AUTH_DEV: "1", NODE_ENV: "production" } });
    expect(typeof prod.handle).toBe("function");
  });

  test("dev flag alone allows local startup without Discord credentials", () => {
    const auth = createWorldAuth({ env: { WORLD_AUTH_DEV: "1" } });
    expect(typeof auth.handle).toBe("function");
  });
});

describe("web Discord OAuth", () => {
  test("login redirects to Discord with state cookie and safe redirect_uri", async () => {
    const { auth } = setup();
    const { res, location, state, stateCookie } = await beginWebLogin(auth, "/grove?x=1");
    expect(res.status).toBe(302);
    expect(location.origin).toBe("https://discord.com");
    expect(location.pathname).toBe("/oauth2/authorize");
    expect(location.searchParams.get("client_id")).toBe(CLIENT_ID);
    expect(location.searchParams.get("redirect_uri")).toBe(`${PUBLIC}/api/auth/callback`);
    expect(location.searchParams.get("response_type")).toBe("code");
    expect(location.searchParams.get("scope")).toBe("identify");
    expect(state).toBeTruthy();
    const rawCookie = cookieHeader(res, STATE_COOKIE);
    expect(rawCookie).toContain("HttpOnly");
    expect(rawCookie).toContain("Secure");
    expect(rawCookie).toContain("SameSite=Lax");
    expect(rawCookie).toContain("Path=/api/auth");
    expect(rawCookie).toContain(`Max-Age=600`);
    expect(stateCookie).toBe(`${STATE_COOKIE}=${encodeURIComponent(state)}`);
  });

  test("callback validates state cookie, signature, purpose and expiry", async () => {
    const { auth, clock } = setup();
    const { state, stateCookie } = await beginWebLogin(auth);

    let res = await completeWebLogin(auth, state, null);
    expect(res.status).toBe(400);
    res = await completeWebLogin(auth, `${state}x`, `${STATE_COOKIE}=${encodeURIComponent(`${state}x`)}`);
    expect(res.status).toBe(400);
    res = await completeWebLogin(auth, state, `${STATE_COOKIE}=${encodeURIComponent(state.replace(/^./, "A"))}`);
    expect(res.status).toBe(400);

    // Expired state
    clock.ms += 601 * 1000;
    res = await completeWebLogin(auth, state, stateCookie);
    expect(res.status).toBe(400);
  });

  test("callback rejects an Activity-purpose state even with matching cookie", async () => {
    const { auth } = setup();
    const stateRes = await auth.handle(new Request(`${PUBLIC}/api/auth/state`));
    const { state } = await stateRes.json();
    const res = await completeWebLogin(auth, state, `${STATE_COOKIE}=${encodeURIComponent(state)}`);
    expect(res.status).toBe(400);
  });

  test("valid callback issues a secure expiring HttpOnly session and redirects to next", async () => {
    const { auth, clock, discord } = setup();
    const started = await beginWebLogin(auth, "/grove?x=1#home");
    const callback = await completeWebLogin(auth, started.state, started.stateCookie);
    expect(callback.status).toBe(302);
    expect(callback.headers.get("location")).toBe("/grove?x=1#home");
    const sessionRaw = cookieHeader(callback, SESSION_COOKIE);
    expect(sessionRaw).toContain("HttpOnly");
    expect(sessionRaw).toContain("Secure");
    expect(sessionRaw).toContain("SameSite=Lax");
    expect(sessionRaw).toContain("Path=/");
    expect(sessionRaw).toContain(`Max-Age=${7 * 24 * 3600}`);
    const cleared = cookieHeader(callback, STATE_COOKIE);
    expect(cleared).toContain("Max-Age=0");
    expect(discord.tokenCalls).toBe(1);
    expect(discord.lastTokenBody.get("redirect_uri")).toBe(`${PUBLIC}/api/auth/callback`);

    const session = cookiePair(callback, SESSION_COOKIE);
    const me = await auth.identity(new Request(`${PUBLIC}/api/me`, { headers: { cookie: session } }));
    expect(me).toEqual({ id: "user-1", name: "Alice G", dev: false });

    const meRes = await auth.handle(new Request(`${PUBLIC}/api/me`, { headers: { cookie: session } }));
    expect(meRes.status).toBe(200);
    expect(await meRes.json()).toEqual({ id: "user-1", name: "Alice G", dev: false });

    // Session expiry
    clock.ms += (7 * 24 * 3600 + 1) * 1000;
    expect(await auth.identity(new Request(`${PUBLIC}/api/me`, { headers: { cookie: session } }))).toBeNull();
  });

  test("tampered session token is rejected", async () => {
    const { auth } = setup();
    const { sessionCookie } = await signInWeb(auth);
    const value = decodeURIComponent(sessionCookie.split("=")[1]);
    const tampered = value.slice(0, -2) + (value.endsWith("AA") ? "BB" : "AA");
    const res = await auth.identity(
      new Request(`${PUBLIC}/api/me`, { headers: { authorization: `Bearer ${tampered}` } }),
    );
    expect(res).toBeNull();
  });

  test("rejects users who are not actually in the server; uses server nickname", async () => {
    const { auth, discord } = setup({ discordOptions: { members: [] } });
    const started = await beginWebLogin(auth);
    const callback = await completeWebLogin(auth, started.state, started.stateCookie);
    expect(callback.status).toBe(403);
    expect(cookieHeader(callback, SESSION_COOKIE)).toBeNull();
    expect(discord.memberCalls).toBeGreaterThanOrEqual(1);
    expect(await callback.text()).not.toContain("access-");

    const second = setup({ discordOptions: { members: ["user-1"], nick: "Server Alice" } });
    const { callback: ok } = await signInWeb(second.auth);
    const session = cookiePair(ok, SESSION_COOKIE);
    const me = await second.auth.identity(new Request(`${PUBLIC}/api/me`, { headers: { cookie: session } }));
    expect(me).toEqual({ id: "user-1", name: "Server Alice", dev: false });
  });

  test("next parameter cannot redirect off-site or into auth routes", async () => {
    const { auth } = setup();
    for (const bad of ["//evil.example", "https://evil.example/x", "/\\evil.example", "/api/auth/login"]) {
      const { auth: fresh } = setup();
      const started = await beginWebLogin(fresh, bad);
      const callback = await completeWebLogin(fresh, started.state, started.stateCookie);
      expect(callback.status).toBe(302);
      expect(callback.headers.get("location")).toBe("/");
    }
    expect(auth).toBeTruthy();
  });

  test("a failed Discord token exchange or user lookup does not create a session", async () => {
    const failing = setup();
    failing.discord.failToken = true;
    const started = await beginWebLogin(failing.auth);
    const callback = await completeWebLogin(failing.auth, started.state, started.stateCookie);
    expect(callback.status).toBe(502);
    expect(cookieHeader(callback, SESSION_COOKIE)).toBeNull();
  });
});

describe("periodic membership revalidation", () => {
  test("identity rechecks Discord membership after the cache TTL, even before session expiry", async () => {
    const { auth, clock, discord } = setup({
      authOptions: { membershipTtlMs: 1000, sessionTtlSec: 3600 },
    });
    const { sessionCookie } = await signInWeb(auth);
    const req = () => new Request(`${PUBLIC}/api/me`, { headers: { cookie: sessionCookie } });

    const afterLoginCalls = discord.memberCalls;
    expect(await auth.identity(req())).toEqual({ id: "user-1", name: "Alice G", dev: false });
    expect(discord.memberCalls).toBe(afterLoginCalls); // cached from successful login
    expect(await auth.identity(req())).not.toBeNull();
    expect(discord.memberCalls).toBe(afterLoginCalls);

    clock.ms += 1500;
    expect(await auth.identity(req())).not.toBeNull();
    expect(discord.memberCalls).toBe(afterLoginCalls + 1);

    // Removed from the server while the session token is still unexpired.
    discord.members.delete("user-1");
    clock.ms += 1500;
    expect(await auth.identity(req())).toBeNull();
    expect(discord.memberCalls).toBe(afterLoginCalls + 2);
  });

  test("Discord errors fail closed after cache expiry", async () => {
    const { auth, clock, discord } = setup({ authOptions: { membershipTtlMs: 1000 } });
    const { sessionCookie } = await signInWeb(auth);
    clock.ms += 1500;
    discord.failMembers = true;
    const me = await auth.identity(new Request(`${PUBLIC}/api/me`, { headers: { cookie: sessionCookie } }));
    expect(me).toBeNull();
  });
});

describe("embedded Activity OAuth", () => {
  test("state endpoint issues signed state only to the exact app proxy origin", async () => {
    const { auth } = setup();
    const ok = await auth.handle(
      new Request(`${PUBLIC}/api/auth/state`, { headers: { origin: ACTIVITY_ORIGIN } }),
    );
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body.clientId).toBe(CLIENT_ID);
    expect(typeof body.state).toBe("string");
    expect(body.dev).toBe(false);
    expect(ok.headers.get("cache-control")).toBe("no-store");

    for (const bad of [
      `https://999999999999999999.discordsays.com`,
      `${ACTIVITY_ORIGIN}.evil.example`,
      "https://evil.example",
      "null",
    ]) {
      const res = await auth.handle(
        new Request(`${PUBLIC}/api/auth/state`, { headers: { origin: bad } }),
      );
      expect(res.status).toBe(403);
    }
  });

  test("exchanges code + state for a session, rejects replay, wrong origin, non-members", async () => {
    const { auth, discord } = setup({ discordOptions: { members: ["user-1"], nick: "Activity Alice" } });
    const stateRes = await auth.handle(
      new Request(`${PUBLIC}/api/auth/state`, { headers: { origin: ACTIVITY_ORIGIN } }),
    );
    const { state } = await stateRes.json();
    const post = (body, origin = ACTIVITY_ORIGIN) =>
      auth.handle(
        new Request(`${PUBLIC}/api/auth/activity`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(origin ? { origin } : {}) },
          body: JSON.stringify(body),
        }),
      );

    expect((await post({ code: "c1", state }, null)).status).toBe(403);
    expect((await post({ code: "c1", state }, "https://evil.example")).status).toBe(403);
    expect((await post({ code: "c1", state }, "https://999999999999999999.discordsays.com")).status).toBe(403);

    const ok = await post({ code: "c1", state });
    expect(ok.status).toBe(200);
    const data = await ok.json();
    expect(data.user).toEqual({ id: "user-1", name: "Activity Alice", dev: false });
    expect(typeof data.token).toBe("string");
    expect(JSON.stringify(data)).not.toContain("access-c1");
    const session = cookiePair(ok, SESSION_COOKIE);
    expect(ok.headers.getSetCookie ? cookieHeader(ok, SESSION_COOKIE) : session).toContain("HttpOnly");

    // token exchange must not send a redirect_uri (Activity code)
    expect(discord.lastTokenBody.get("redirect_uri")).toBeNull();

    // Bearer identity
    const me = await auth.identity(
      new Request(`${PUBLIC}/api/me`, { headers: { authorization: `Bearer ${data.token}` } }),
    );
    expect(me).toEqual({ id: "user-1", name: "Activity Alice", dev: false });

    // Replay of the same state is rejected
    expect((await post({ code: "c2", state })).status).toBe(400);

    // Non-member cannot log in
    const second = setup({ discordOptions: { members: [] } });
    const st2 = await (await second.auth.handle(
      new Request(`${PUBLIC}/api/auth/state`, { headers: { origin: ACTIVITY_ORIGIN } }),
    )).json();
    const denied = await second.auth.handle(
      new Request(`${PUBLIC}/api/auth/activity`, {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: ACTIVITY_ORIGIN },
        body: JSON.stringify({ code: "c3", state: st2.state }),
      }),
    );
    expect(denied.status).toBe(403);
    expect((await denied.json()).token).toBeUndefined();
  });

  test("expired, missing or web-purpose state is rejected", async () => {
    const { auth, clock } = setup();
    const issue = async () =>
      (await (await auth.handle(
        new Request(`${PUBLIC}/api/auth/state`, { headers: { origin: ACTIVITY_ORIGIN } }),
      )).json()).state;
    const post = (body) =>
      auth.handle(
        new Request(`${PUBLIC}/api/auth/activity`, {
          method: "POST",
          headers: { "Content-Type": "application/json", origin: ACTIVITY_ORIGIN },
          body: JSON.stringify(body),
        }),
      );

    expect((await post({ code: "c" })).status).toBe(400);
    expect((await post({ state: await issue() })).status).toBe(400);
    expect((await post({ code: "c", state: "bogus.state" })).status).toBe(400);

    const web = await beginWebLogin(auth);
    expect((await post({ code: "c", state: web.state })).status).toBe(400);

    const state = await issue();
    clock.ms += 601 * 1000;
    expect((await post({ code: "c", state })).status).toBe(400);
  });
});

describe("origin validation and logout", () => {
  test("logout requires an allowed origin and clears the session cookie", async () => {
    const { auth } = setup();
    const cross = await auth.handle(
      new Request(`${PUBLIC}/api/auth/logout`, { method: "POST", headers: { origin: "https://evil.example" } }),
    );
    expect(cross.status).toBe(403);
    const missing = await auth.handle(new Request(`${PUBLIC}/api/auth/logout`, { method: "POST" }));
    expect(missing.status).toBe(403);

    const { sessionCookie } = await signInWeb(auth);
    const ok = await auth.handle(
      new Request(`${PUBLIC}/api/auth/logout`, {
        method: "POST",
        headers: { origin: PUBLIC, cookie: sessionCookie },
      }),
    );
    expect(ok.status).toBe(200);
    expect(cookieHeader(ok, SESSION_COOKIE)).toContain("Max-Age=0");
    expect(cookieHeader(ok, SESSION_COOKIE)).toContain("HttpOnly");
  });

  test("handle returns null for unrelated routes", async () => {
    const { auth } = setup();
    expect(await auth.handle(new Request(`${PUBLIC}/index.html`))).toBeNull();
    expect(await auth.handle(new Request(`${PUBLIC}/api/other`))).toBeNull();
    expect(await auth.handle(new Request(`${PUBLIC}/world.js`))).toBeNull();
  });
});

describe("WebSocket handshake identity", () => {
  test("cookie or world-auth.<token> subprotocol works; query token is ignored", async () => {
    const { auth } = setup();
    const { sessionCookie } = await signInWeb(auth);
    const token = decodeURIComponent(sessionCookie.split("=")[1]);

    const wsReq = (headers = {}) =>
      new Request(`${PUBLIC}/ws`, {
        headers: { upgrade: "websocket", connection: "Upgrade", origin: PUBLIC, ...headers },
      });

    expect(wsProtocol(wsReq({ "sec-websocket-protocol": "world-auth, world-auth.abc" }))).toBe("world-auth");
    expect(wsProtocol(wsReq({ "sec-websocket-protocol": "other" }))).toBeNull();
    expect(auth.wsProtocol(wsReq({ "sec-websocket-protocol": "world-auth" }))).toBe("world-auth");

    // cookie + same-origin Origin
    expect(await auth.identity(wsReq({ cookie: sessionCookie }))).toEqual({ id: "user-1", name: "Alice G", dev: false });

    // cross-origin WS is rejected even with a valid cookie
    expect(await auth.identity(wsReq({ cookie: sessionCookie, origin: "https://evil.example" }))).toBeNull();

    // Activity proxy Origin + subprotocol token
    const wsActivity = (protocols, origin = ACTIVITY_ORIGIN) =>
      new Request(`${PUBLIC}/ws`, {
        headers: { upgrade: "websocket", connection: "Upgrade", origin, "sec-websocket-protocol": protocols },
      });
    expect(await auth.identity(wsActivity(`world-auth, world-auth.${token}`))).toEqual({
      id: "user-1",
      name: "Alice G",
      dev: false,
    });
    expect(await auth.identity(wsActivity(`world-auth.${token}`, "https://evil.example"))).toBeNull();

    // query ?token= is never accepted
    const queryReq = new Request(`${PUBLIC}/ws?token=${encodeURIComponent(token)}`, {
      headers: { upgrade: "websocket", connection: "Upgrade", origin: PUBLIC, "sec-websocket-protocol": "world-auth" },
    });
    expect(await auth.identity(queryReq)).toBeNull();

    // no token at all
    expect(await auth.identity(wsReq())).toBeNull();
  });
});

describe("local-only dev login", () => {
  test("WORLD_AUTH_DEV=1 auto dev-login on localhost only", async () => {
    const auth = createWorldAuth({ env: { WORLD_AUTH_DEV: "1" } });
    const res = await auth.handle(
      new Request("http://localhost:3162/api/auth/login?next=%2Fgrove", { headers: { host: "localhost:3162" } }),
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/grove");
    const raw = cookieHeader(res, SESSION_COOKIE);
    expect(raw).toContain("HttpOnly");
    expect(raw).not.toContain("Secure");
    const cookie = cookiePair(res, SESSION_COOKIE);

    const localReq = (path = "/api/me", headers = {}) =>
      new Request(`http://127.0.0.1:3162${path}`, { headers: { host: "127.0.0.1:3162", cookie, ...headers } });

    expect(await auth.identity(localReq())).toEqual({ id: "dev-local", name: "本地旅人", dev: true });
    const me = await auth.handle(localReq());
    expect(me.status).toBe(200);
    expect(await me.json()).toEqual({ id: "dev-local", name: "本地旅人", dev: true });

    // same dev token is not accepted for a non-local Host
    const remote = await auth.identity(
      new Request(`${PUBLIC}/api/me`, { headers: { host: "world.example.com", cookie } }),
    );
    expect(remote).toBeNull();

    // dev-login route refuses non-local requests and proxied requests
    expect((await auth.handle(new Request(`${PUBLIC}/api/auth/dev-login`))).status).toBe(403);
    expect((await auth.handle(
      new Request("http://localhost:3162/api/auth/dev-login", {
        headers: { host: "localhost:3162", "x-forwarded-for": "203.0.113.9" },
      }),
    )).status).toBe(403);
    expect((await auth.handle(
      new Request("http://localhost:3162/api/auth/dev-login", {
        headers: { host: "localhost:3162", "x-forwarded-host": "public.example.com" },
      }),
    )).status).toBe(403);
  });

  test("dev disabled: dev-login is forbidden and local login requires real config", async () => {
    const { auth } = setup();
    const res = await auth.handle(
      new Request("http://localhost:3162/api/auth/dev-login", { headers: { host: "localhost:3162" } }),
    );
    expect(res.status).toBe(403);
    const noCreds = createWorldAuth({ env: { WORLD_AUTH_DEV: "1" } });
    const loginRes = await noCreds.handle(
      new Request("https://world.example.com/api/auth/login", { headers: { host: "world.example.com" } }),
    );
    expect(loginRes.status).toBe(503);
    const devRemote = await noCreds.handle(
      new Request("https://world.example.com/api/auth/dev-login", { headers: { host: "world.example.com" } }),
    );
    expect(devRemote.status).toBe(403);
  });

  test("dev tokens do not work under production env even if dev flag is set", async () => {
    expect(() => createWorldAuth({ env: { WORLD_AUTH_DEV: "1", NODE_ENV: "production" } })).toThrow();
  });
});

// --- browser module -------------------------------------------------------------------------
function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

function browserEnv({ pathname = "/grove", search = "", origin = PUBLIC, fetch: fetchMock, storage } = {}) {
  const loc = {
    href: `${origin}${pathname}${search}`,
    origin,
    host: new URL(origin).host,
    hostname: new URL(origin).hostname,
    protocol: new URL(origin).protocol,
    pathname,
    search,
    hash: "",
  };
  return { window: { location: loc, sessionStorage: storage ?? memoryStorage() }, location: loc, fetch: fetchMock, storage: storage ?? memoryStorage() };
}

async function resetModuleToken() {
  await logout({ window: {}, global: {}, fetch: async () => new Response("{}") });
}

describe("browser login()", () => {
  beforeEach(resetModuleToken);

  test("web: returns existing cookie session", async () => {
    const env = browserEnv({
      fetch: async (url) => {
        expect(url).toBe("/api/me");
        return Response.json({ id: "user-1", name: "Alice", dev: false });
      },
    });
    const user = await login({ ...env, activity: false });
    expect(user).toEqual({ id: "user-1", name: "Alice", dev: false, token: null, source: "session" });
  });

  test("web: redirects to /api/auth/login with current path when signed out", async () => {
    const env = browserEnv({
      pathname: "/grove",
      search: "?x=1",
      fetch: async () => new Response("no", { status: 401 }),
    });
    let redirected = null;
    login({ ...env, activity: false, redirect: (url) => { redirected = url; } });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(redirected).toBe(`/api/auth/login?next=${encodeURIComponent("/grove?x=1")}`);
  });

  test("activity: uses injected DiscordSDK, signed state, POST /api/auth/activity, and exposes token", async () => {
    const calls = [];
    const sdkCalls = [];
    class MockDiscordSDK {
      constructor(clientId) {
        this.clientId = clientId;
      }
      async ready() {
        sdkCalls.push(["ready", this.clientId]);
      }
      commands = {
        authorize: async (args) => {
          sdkCalls.push(["authorize", args]);
          return { code: "activity-code" };
        },
      }
    }
    const env = browserEnv({
      origin: ACTIVITY_ORIGIN,
      hostname: new URL(ACTIVITY_ORIGIN).hostname,
      pathname: "/",
      search: "?frame_id=frame-1&instance_id=inst-1",
      fetch: async (url, init = {}) => {
        calls.push([url, init]);
        const headers = new Headers(init.headers || {});
        if (url === "/api/me") {
          if (headers.get("authorization") === "Bearer activity-session-token") {
            return Response.json({ id: "user-1", name: "Alice", dev: false });
          }
          return new Response("no", { status: 401 });
        }
        if (url === "/api/auth/state") {
          return Response.json({ state: "signed-state", clientId: CLIENT_ID, dev: false });
        }
        if (url === "/api/auth/activity") {
          const body = JSON.parse(init.body);
          expect(body).toEqual({ code: "activity-code", state: "signed-state" });
          expect(init.method).toBe("POST");
          return Response.json({
            user: { id: "user-1", name: "Alice", dev: false },
            token: "activity-session-token",
            dev: false,
          });
        }
        throw new Error(`unexpected ${url}`);
      },
    });
    env.window.location = env.location;
    env.window.DiscordSDK = MockDiscordSDK;

    expect(isActivity(env)).toBe(true);
    const user = await login(env);
    expect(user).toEqual({
      id: "user-1",
      name: "Alice",
      dev: false,
      token: "activity-session-token",
      source: "activity",
    });
    expect(sdkCalls[0]).toEqual(["ready", CLIENT_ID]);
    const authArgs = sdkCalls[1][1];
    expect(authArgs).toMatchObject({
      client_id: CLIENT_ID,
      response_type: "code",
      state: "signed-state",
      prompt: "none",
      scope: ["identify"],
    });
    expect(authToken(env)).toBe("activity-session-token");
    expect(wsProtocols(env)).toEqual(["world-auth", "world-auth.activity-session-token"]);
    expect(wsUrl("/ws", env)).toBe(`wss://${new URL(ACTIVITY_ORIGIN).host}/ws`);
    expect(wsUrl("/ws", env)).not.toContain("activity-session-token");

    // Requesting Authorization header via authFetch
    let seenAuth = null;
    const fetchEnv = { ...env, fetch: async (_input, init) => { seenAuth = new Headers(init.headers).get("authorization"); return Response.json({ ok: true }); } };
    await authFetch("/api/me", { headers: { "X-Test": "1" } }, fetchEnv);
    expect(seenAuth).toBe("Bearer activity-session-token");

    // Second login reuses the stored token without hitting /api/auth/state again.
    const before = calls.filter(([url]) => url === "/api/auth/state").length;
    const second = await login(env);
    expect(second.source).toBe("activity");
    expect(second.token).toBe("activity-session-token");
    expect(calls.filter(([url]) => url === "/api/auth/state").length).toBe(before);

    // logout clears cookie and memory token
    expect(await logout(env)).toEqual({ ok: true });
    expect(authToken(env)).toBe("");
    expect(wsProtocols(env)).toEqual(["world-auth"]);
  });

  test("activity: dynamically imports local ./world-sdk.js when no global SDK exists", async () => {
    let imported = null;
    class ImportedSDK {
      async ready() {}
      commands = { authorize: async () => ({ code: "dyn-code" }) }
    }
    const env = browserEnv({
      origin: ACTIVITY_ORIGIN,
      hostname: new URL(ACTIVITY_ORIGIN).hostname,
      pathname: "/",
      search: "?frame_id=f&instance_id=i",
      fetch: async (url, init = {}) => {
        if (url === "/api/me") return new Response("no", { status: 401 });
        if (url === "/api/auth/state") return Response.json({ state: "st", clientId: CLIENT_ID });
        if (url === "/api/auth/activity") {
          expect(JSON.parse(init.body)).toEqual({ code: "dyn-code", state: "st" });
          return Response.json({ user: { id: "user-2", name: "Bob", dev: false }, token: "tok-2" });
        }
        throw new Error(`unexpected ${url}`);
      },
    });
    const user = await login({
      ...env,
      importModule: async (specifier) => {
        imported = specifier;
        return { DiscordSDK: ImportedSDK };
      },
    });
    expect(imported).toBe("./world-sdk.js");
    expect(user).toEqual({ id: "user-2", name: "Bob", dev: false, token: "tok-2", source: "activity" });
    await resetModuleToken();
  });

  test("isActivity detects plain web vs frame_id/instance_id", () => {
    expect(isActivity(browserEnv({ fetch: async () => new Response("{}") }))).toBe(false);
    const activityEnv = browserEnv({
      pathname: "/",
      search: "?frame_id=a&instance_id=b",
      fetch: async () => new Response("{}"),
    });
    expect(isActivity(activityEnv)).toBe(true);
  });
});

test('Lobby exchanges a grant only from the configured Discord app and a verified guild member',async()=>{
 const mock=createDiscordMock()
 let application=CLIENT_ID
 const {auth}=setup({fetch:async(url,init)=>{
  if(String(url).endsWith('/oauth2/@me')){
   expect(init.headers.Authorization).toBe('Bearer access-lobby')
   return Response.json({application:{id:application},scopes:['identify']})
  }
  return mock.fetch(url,init)
 }})
 const exchange=(origin=ACTIVITY_ORIGIN)=>auth.handle(new Request(`${PUBLIC}/api/auth/lobby`,{method:'POST',headers:{origin,authorization:'Bearer access-lobby'}}))
 expect((await exchange('https://other.discordsays.com')).status).toBe(403)
 application='other';expect((await exchange()).status).toBe(403)
 application=CLIENT_ID;mock.state.members.clear();expect((await exchange()).status).toBe(403)
 mock.state.members.add('user-1');const response=await exchange()
 expect(response.status).toBe(200);expect(response.headers.get('set-cookie')).toBeNull()
 const session=await response.json();expect(session.user.id).toBe('user-1');expect(session.token).not.toBe('access-lobby')
 expect((await auth.identity(new Request(`${PUBLIC}/ws`,{headers:{origin:ACTIVITY_ORIGIN,upgrade:'websocket','sec-websocket-protocol':`world-auth, world-auth.${session.token}`}}))).id).toBe('user-1')
})

test('world child only accepts the parent session and joins under the Lobby proxy path',async()=>{
 const location=new URL(`${ACTIVITY_ORIGIN}/world/`)
 let listener,ready
 const parent={postMessage:(data,origin)=>{ready={data,origin}}}
 const window={parent,location,addEventListener:(_,fn)=>listener=fn,removeEventListener:()=>listener=null}
 const pending=login({window,location})
 expect(ready).toEqual({data:{type:'WORLD_READY'},origin:ACTIVITY_ORIGIN})
 const data={type:'WORLD_SESSION',session:{user:{id:'member'},token:'only-world'}}
 listener({source:{},origin:ACTIVITY_ORIGIN,data});listener({source:parent,origin:PUBLIC,data})
 expect(listener).toBeFunction();listener({source:parent,origin:ACTIVITY_ORIGIN,data})
 expect((await pending).id).toBe('member');expect(listener).toBeNull()
 expect(wsUrl('/ws',{window,location})).toBe(`wss://${location.host}/world/ws`)
 expect(wsProtocols()).toEqual(['world-auth','world-auth.only-world'])
 await logout({window,location,fetch:async()=>new Response()})
})

test('a valid session follows guild nickname changes and removal at membership refresh',async()=>{
 const {auth,clock,discord}=setup({discordOptions:{nick:'初次见面'},authOptions:{membershipTtlMs:1000}})
 const {sessionCookie}=await signInWeb(auth)
 const name=async()=>(await auth.identity(new Request(`${PUBLIC}/api/me`,{headers:{cookie:sessionCookie}}))).name
 expect(await name()).toBe('初次见面')
 discord.nick='冬日新昵称';clock.ms+=1100
 expect(await name()).toBe('冬日新昵称')
 discord.nick=null;clock.ms+=1100
 expect(await name()).toBe('Alice G')
})

test('private release: two accounts only across browser, Activity, sessions and WS',async()=>{
 const ids=['111111111111111111','222222222222222222','333333333333333333'];
 const env={NODE_ENV:'production',WORLD_PATH_PREFIX:'/world',WORLD_ALLOWED_USER_IDS:ids.slice(0,2).join(',')};
 for (const invalid of ['',ids[0],ids.join(','),'bad,'+ids[0]]) expect(()=>setup({env:{...env,WORLD_ALLOWED_USER_IDS:invalid}})).toThrow();
 const discord=createDiscordMock({members:ids,nick:'昵称'});
 for(const id of ids){
  const fetch=async(url,init)=>String(url).endsWith('/oauth2/@me')?Response.json({application:{id:CLIENT_ID},scopes:['identify']}):String(url).endsWith('/users/@me')?Response.json({id,username:'user'}):discord.fetch(url,init);
  const {auth}=setup({env,fetch});const web=await signInWeb(auth);
  expect(web.state.startsWith('world.')).toBe(true);expect(web.location.searchParams.get('redirect_uri')).toBe(PUBLIC);
  expect(discord.state.lastTokenBody.get('redirect_uri')).toBe(PUBLIC);
  const lobby=await auth.handle(new Request(PUBLIC+'/api/auth/lobby',{method:'POST',headers:{origin:ACTIVITY_ORIGIN,authorization:'Bearer valid'}}));
  if(id===ids[2]){expect(web.callback.status).toBe(403);expect(lobby.status).toBe(403);continue;}
  expect(web.callback.headers.get('location')).toBe('/world/');expect(lobby.status).toBe(200);
  const {token}=await lobby.json();const req=new Request(PUBLIC+'/ws',{headers:{origin:PUBLIC,upgrade:'websocket','sec-websocket-protocol':'world-auth, world-auth.'+token}});
  expect((await auth.identity(req)).name).toBe('昵称');
  const revoked=setup({env:{...env,WORLD_ALLOWED_USER_IDS:ids.filter(x=>x!==id).join(',')},fetch}).auth;
  expect(await revoked.identity(req)).toBeNull();expect(await revoked.identity(new Request(PUBLIC+'/api/me',{headers:{cookie:web.sessionCookie}}))).toBeNull();
 }
 expect(wsUrl('/ws',{location:new URL(PUBLIC+'/world/')})).toBe('wss://world.example.com/world/ws');
});

test('guild release admits any member of the selected guilds, not outsiders or pending members',async()=>{
 const guilds=['111111111111111111','222222222222222222','333333333333333333'];
 const env={NODE_ENV:'production',WORLD_AUTH_DEV:'1',WORLD_ACCESS:'guild',WORLD_DISCORD_GUILD_ID:guilds.join(',')};
 for(const ids of ['', 'not-a-guild'])expect(()=>setup({env:{...env,WORLD_DISCORD_GUILD_ID:ids}})).toThrow();
 expect(()=>setup({env:{...env,WORLD_ALLOWED_USER_IDS:guilds[0]}})).toThrow();
 for(const memberOf of [...guilds,'outside','pending','invalid']){
  const mock=createDiscordMock();let left=false;
  const {auth,clock}=setup({env,fetch:async(url,init)=>{
   if(url.endsWith('/oauth2/@me'))return Response.json({application:{id:CLIENT_ID},scopes:['identify']});
   if(!url.includes('/members/'))return mock.fetch(url,init);
   if(memberOf==='invalid')return Response.json({});
   if(memberOf==='pending')return Response.json({user:{id:'user-1'},pending:true});
   return !left&&url.includes('/'+memberOf+'/')?Response.json({user:{id:'user-1'},nick:'昵称'}):new Response(null,{status:404});
  }});
  const web=await signInWeb(auth);
  const lobby=await auth.handle(new Request(PUBLIC+'/api/auth/lobby',{method:'POST',headers:{origin:ACTIVITY_ORIGIN,authorization:'Bearer access-example'}}));
  if(!guilds.includes(memberOf)){expect(web.callback.status).toBe(403);expect(lobby.status).toBe(403);continue;}
  expect(web.callback.status).toBe(302);expect(lobby.status).toBe(200);
  const req=new Request(PUBLIC+'/ws',{headers:{cookie:web.sessionCookie,origin:PUBLIC,upgrade:'websocket'}});
  expect((await auth.identity(req)).name).toBe('昵称');left=true;clock.ms+=306000;expect(await auth.identity(req)).toBeNull();
 }
});
