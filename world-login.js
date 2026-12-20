// Browser-side login for the continuous world (web + Discord embedded Activity).
// No credentials or client ids are hardcoded; the server supplies clientId via /api/auth/state.
// Exports: login(), logout(), authToken(), authFetch(), wsProtocols(), wsUrl(), isActivity().

const TOKEN_KEY = "world_auth_token";
let token = "";

function makeEnv(options = {}) {
  const g = options.global ?? globalThis;
  const win = options.window ?? (g && g.window) ?? g;
  const loc = options.location ?? (win && win.location) ?? (g && g.location) ?? {
    href: "/", origin: "", host: "", hostname: "", protocol: "https:", pathname: "/", search: "", hash: "",
  };
  let fetchFn = options.fetch;
  if (!fetchFn) {
    if (typeof g.fetch !== "function") fetchFn = () => Promise.reject(new Error("fetch unavailable"));
    else fetchFn = (...args) => g.fetch(...args);
  }
  let storage = options.storage;
  if (storage === undefined) {
    try { storage = (win && win.sessionStorage) ?? (g && g.sessionStorage) ?? null; } catch { storage = null; }
  }
  const prefix = loc.pathname?.startsWith("/world/") ? "/world" : "";
  function fetch(input, init) {
    return fetchFn(typeof input === "string" && input.startsWith("/api/") ? prefix + input : input, init);
  }
  return { global: g, win, loc, prefix, fetch, storage };
}

function hostOf(url) {
  try { return new URL(url, "https://placeholder.invalid").hostname.toLowerCase(); } catch { return ""; }
}

function isDiscordHost(host) {
  return /(^|\.)(discord\.com|discordapp\.com|discordsays\.com)$/i.test(host || "");
}

function detectActivity(env) {
  const g = env.global;
  if (g && g.__WORLD_ACTIVITY__ === true) return true;
  const loc = env.loc || {};
  let params = null;
  try { params = new URLSearchParams(loc.search || ""); } catch { params = null; }
  if (params && params.get("activity") === "1") return true;
  if (params && params.has("frame_id") && params.has("instance_id")) return true;
  const host = loc.hostname || hostOf(loc.origin || loc.host || "");
  if (host && /\.discordsays\.com$/i.test(host)) return true;
  const win = env.win;
  if (win && win.parent && win.parent !== win) {
    const ancestors = loc.ancestorOrigins;
    if (ancestors && ancestors.length) {
      for (let i = 0; i < ancestors.length; i += 1) {
        if (isDiscordHost(hostOf(ancestors[i]))) return true;
      }
    }
    const ref = g && g.document ? g.document.referrer || "" : "";
    if (ref && isDiscordHost(hostOf(ref))) return true;
  }
  return false;
}

export function isActivity(options = {}) {
  return detectActivity(makeEnv(options));
}

function readStoredToken(env) {
  try {
    if (env.storage && typeof env.storage.getItem === "function") {
      const value = env.storage.getItem(TOKEN_KEY);
      if (typeof value === "string" && value) { token = value; return value; }
    }
  } catch { /* storage may be blocked in a sandboxed iframe */ }
  return "";
}

function currentToken(env, options = {}) {
  if (typeof options.token === "string") return options.token;
  if (token) return token;
  return readStoredToken(env);
}

function setToken(env, value) {
  token = value;
  try {
    if (env.storage && typeof env.storage.setItem === "function") env.storage.setItem(TOKEN_KEY, value);
  } catch { /* memory only */ }
}

function clearToken(env) {
  token = "";
  try {
    if (env.storage && typeof env.storage.removeItem === "function") env.storage.removeItem(TOKEN_KEY);
  } catch { /* ignore */ }
}

async function fetchMe(env, bearer) {
  const headers = {};
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  let resp;
  try {
    resp = await env.fetch("/api/me", { credentials: "same-origin", headers });
  } catch {
    return null;
  }
  if (!resp || !resp.ok) return null;
  let data;
  try { data = await resp.json(); } catch { return null; }
  if (!data || typeof data.id !== "string" || !data.id) return null;
  return {
    id: data.id,
    name: typeof data.name === "string" ? data.name : "",
    dev: data.dev === true,
  };
}

function loadDiscordSdk(env, options) {
  if (options.sdk) {
    const mod = options.sdk;
    if (typeof mod === "function") return Promise.resolve(mod);
    if (typeof mod.DiscordSDK === "function") return Promise.resolve(mod.DiscordSDK);
    if (mod.default && typeof mod.default === "function") return Promise.resolve(mod.default);
    if (mod.default && typeof mod.default.DiscordSDK === "function") return Promise.resolve(mod.default.DiscordSDK);
  }
  const g = env.global || {};
  const w = env.win || {};
  if (typeof w.DiscordSDK === "function") return Promise.resolve(w.DiscordSDK);
  if (typeof g.DiscordSDK === "function") return Promise.resolve(g.DiscordSDK);
  const injected = g.__WORLD_SDK__ || (w && w.__WORLD_SDK__);
  if (injected) {
    if (typeof injected === "function") return Promise.resolve(injected);
    if (typeof injected.DiscordSDK === "function") return Promise.resolve(injected.DiscordSDK);
  }
  // world-sdk.js is bundled locally by the Docker build stage from the pinned official SDK.
  const importer = options.importModule ?? ((specifier) => import(specifier));
  return Promise.resolve()
    .then(() => importer("./world-sdk.js"))
    .then((mod) => {
      if (!mod) return null;
      if (typeof mod.DiscordSDK === "function") return mod.DiscordSDK;
      if (typeof mod.default === "function") return mod.default;
      if (mod.default && typeof mod.default.DiscordSDK === "function") return mod.default.DiscordSDK;
      return null;
    })
    .catch(() => null);
}

async function popupAuthorize(env) {
  const win = env.win;
  const expectedOrigin = env.loc && env.loc.origin ? env.loc.origin : "";
  if (!win || typeof win.open !== "function") {
    throw new Error("当前环境不支持登录弹窗");
  }
  const acceptedOrigins = new Set();
  if (expectedOrigin) acceptedOrigins.add(expectedOrigin);
  let info = null;
  try {
    const stateResp = await env.fetch("/api/auth/state", { credentials: "same-origin", headers: { Accept: "application/json" } });
    if (stateResp && stateResp.ok) info = await stateResp.json();
  } catch { info = null; }
  if (info && typeof info.origin === "string" && info.origin) acceptedOrigins.add(info.origin);
  return new Promise((resolve, reject) => {
    let popup;
    try {
      const query = `/api/auth/login?popup=1&next=/${expectedOrigin ? `&origin=${encodeURIComponent(expectedOrigin)}` : ""}`;
      popup = win.open(env.prefix + query, "world-auth-login", "popup=yes,width=520,height=720");
    } catch {
      popup = null;
    }
    if (!popup) {
      reject(new Error("登录弹窗被拦截，请允许弹窗后重试"));
      return;
    }
    let done = false;
    let timer = null;
    let closedTimer = null;
    function cleanup() {
      if (done) return;
      done = true;
      try { win.removeEventListener("message", onMessage); } catch { /* ignore */ }
      clearTimeout(timer);
      clearInterval(closedTimer);
    }
    function onMessage(event) {
      if (!event || event.source!==popup || !acceptedOrigins.has(event.origin)) return;
      const data = event.data;
      if (!data || typeof data !== "object") return;
      if (data.type === "world-auth-session" && data.user && typeof data.user.id === "string" && typeof data.token === "string") {
        cleanup();
        try { popup.close(); } catch { /* ignore */ }
        resolve({ user: data.user, token: data.token });
      } else if (data.type === "world-auth-error") {
        cleanup();
        try { popup.close(); } catch { /* ignore */ }
        reject(new Error(typeof data.detail === "string" ? data.detail : "登录失败"));
      }
    }
    try { win.addEventListener("message", onMessage); } catch { /* ignore */ }
    closedTimer = setInterval(() => {
      if (popup.closed) {
        cleanup();
        reject(new Error("登录已取消"));
      }
    }, 400);
    timer = setTimeout(() => {
      cleanup();
      try { popup.close(); } catch { /* ignore */ }
      reject(new Error("登录超时"));
    }, 5 * 60 * 1000);
  });
}

async function activityLogin(env, options) {
  const existing = currentToken(env, options);
  if (existing) {
    const me = await fetchMe(env, existing);
    if (me) return { ...me, token: existing, source: "activity" };
    clearToken(env);
  }
  const DiscordSDK = await loadDiscordSdk(env, options);
  if (DiscordSDK) {
    const stateResp = await env.fetch("/api/auth/state", { credentials: "same-origin", headers: { Accept: "application/json" } });
    if (!stateResp || !stateResp.ok) throw new Error("Activity 登录状态获取失败");
    let info;
    try { info = await stateResp.json(); } catch { info = null; }
    if (!info || typeof info.state !== "string" || typeof info.clientId !== "string" || !info.clientId) {
      throw new Error("Activity 登录配置不完整");
    }
    const sdk = new DiscordSDK(info.clientId);
    if (typeof sdk.ready === "function") await sdk.ready();
    let code = "";
    try {
      const result = await sdk.commands.authorize({
        client_id: info.clientId,
        response_type: "code",
        state: info.state,
        prompt: "none",
        scope: ["identify"],
      });
      code = result && typeof result.code === "string" ? result.code : "";
    } catch (err) {
      throw new Error(`Discord Activity 授权失败${err && err.message ? `: ${err.message}` : ""}`);
    }
    if (!code) throw new Error("Discord Activity 未返回授权码");
    const resp = await env.fetch("/api/auth/activity", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ code, state: info.state }),
    });
    let data = null;
    try { data = resp ? await resp.json() : null; } catch { data = null; }
    if (!resp || !resp.ok || !data || typeof data.token !== "string" || !data.user || typeof data.user.id !== "string") {
      throw new Error(data && typeof data.detail === "string" ? data.detail : "Activity 登录失败");
    }
    setToken(env, data.token);
    return {
      id: data.user.id,
      name: typeof data.user.name === "string" ? data.user.name : "",
      dev: data.user.dev === true,
      token: data.token,
      source: "activity",
    };
  }
  // No SDK available/loaded: same-origin popup OAuth (callback page posts the session back).
  const result = await popupAuthorize(env);
  setToken(env, result.token);
  const user = result.user;
  return {
    id: user.id,
    name: typeof user.name === "string" ? user.name : "",
    dev: user.dev === true,
    token: result.token,
    source: "activity",
  };
}

function lobbyFrame({win,loc}) {
  return win?.parent && win.parent !== win && loc.pathname === "/world/" &&
    /^\d+\.discordsays\.com$/i.test(loc.hostname);
}

function lobbyLogin({win,loc}) {
  return new Promise((resolve,reject) => {
    function finish(session) {
      clearTimeout(timeout);
      win.removeEventListener("message",receive);
      if (!session?.token || typeof session.token !== "string" || !session.user?.id) {
        reject(new Error("世界授权失败"));
        return;
      }
      token = session.token; // memory only; the Lobby shares this origin
      resolve({...session.user,dev:false,source:"activity"});
    }
    function receive(event) {
      if (event.source !== win.parent || event.origin !== loc.origin || event.data?.type !== "WORLD_SESSION") return;
      finish(event.data.session);
    }
    const timeout = setTimeout(() => finish(null),15000);
    win.addEventListener("message",receive);
    win.parent.postMessage({type:"WORLD_READY"},loc.origin);
  });
}

export async function login(options = {}) {
  const env = makeEnv(options);
  const activity = typeof options.activity === "boolean" ? options.activity : detectActivity(env);

  if (lobbyFrame(env)) return lobbyLogin(env);
  if (activity) return activityLogin(env, options);

  // Web: reuse an existing cookie session.
  const cookieUser = await fetchMe(env, null);
  if (cookieUser) return { ...cookieUser, token: null, source: "session" };

  const existing = currentToken(env, options);
  if (existing) {
    const bearerUser = await fetchMe(env, existing);
    if (bearerUser) return { ...bearerUser, token: existing, source: "session" };
    clearToken(env);
  }

  const loc = env.loc || {};
  const nextRaw = `${loc.pathname || "/"}${loc.search || ""}${loc.hash || ""}` || "/";
  const target = `/api/auth/login?next=${encodeURIComponent(nextRaw)}`;
  const redirect = options.redirect ?? ((url) => { env.loc.href = url; });
  redirect(env.prefix + target);
  // The browser is navigating to Discord OAuth / dev login; this promise intentionally never settles.
  return new Promise(() => {});
}

export async function logout(options = {}) {
  const env = makeEnv(options);
  clearToken(env);
  try {
    await env.fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
  } catch { /* cookie may already be gone */ }
  return { ok: true };
}

export function authToken(options = {}) {
  const env = makeEnv(options);
  return currentToken(env, options);
}

export async function authFetch(input, init = {}, options = {}) {
  const env = makeEnv(options);
  const value = currentToken(env, options);
  const headers = new Headers(init.headers || {});
  if (value && !headers.has("Authorization")) headers.set("Authorization", `Bearer ${value}`);
  return env.fetch(input, {
    ...init,
    headers,
    credentials: init.credentials ?? "same-origin",
  });
}

// WebSocket handshake: offer both the plain marker and the token-carrying subprotocol.
// The server echoes `world-auth`; identity() reads the `world-auth.<token>` entry.
export function wsProtocols(options = {}) {
  const env = makeEnv(options);
  const value = currentToken(env, options);
  return value ? ["world-auth", `world-auth.${value}`] : ["world-auth"];
}

export function wsUrl(path = "/ws", options = {}) {
  const env = makeEnv(options);
  const proto = env.loc && env.loc.protocol === "https:" ? "wss:" : "ws:";
  const host = env.loc && env.loc.host ? env.loc.host : "";
  return `${proto}//${host}${env.prefix}${path}`;
}
