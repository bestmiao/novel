export const SITE_SESSION_COOKIE = "novel_session";
export const SITE_SESSION_MAX_AGE = 7 * 24 * 60 * 60;
const FAILED_LIMIT = 5;
const FAILED_WINDOW_MS = 15 * 60 * 1000;
const LOCKOUT_MS = 15 * 60 * 1000;

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function hmac(password, payload) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(password), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload)));
}

async function sha256(value) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value))));
}

export async function constantTimeEqual(input, expected) {
  const [a, b] = await Promise.all([sha256(input), sha256(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export function sitePassword(env) {
  return typeof env.SITE_PASSWORD === "string" && env.SITE_PASSWORD.length >= 8 ? env.SITE_PASSWORD : "";
}

export async function createSiteSessionCookie(env, now = Date.now()) {
  const password = sitePassword(env);
  if (!password) throw new Error("SITE_PASSWORD 未设置");
  const payload = `${Math.floor(now / 1000) + SITE_SESSION_MAX_AGE}.${base64Url(crypto.getRandomValues(new Uint8Array(16)))}`;
  const signature = base64Url(await hmac(password, payload));
  return `${SITE_SESSION_COOKIE}=${payload}.${signature}; Path=/; Max-Age=${SITE_SESSION_MAX_AGE}; HttpOnly; Secure; SameSite=Lax`;
}

export async function isSiteAuthenticated(request, env, now = Date.now()) {
  const password = sitePassword(env);
  if (!password) return false;
  const cookie = request.headers.get("cookie") || "";
  const token = cookie.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${SITE_SESSION_COOKIE}=`))?.slice(SITE_SESSION_COOKIE.length + 1);
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [expiry, nonce, signature] = parts;
  if (!/^\d+$/.test(expiry) || Number(expiry) <= Math.floor(now / 1000)) return false;
  try {
    const expected = await hmac(password, `${expiry}.${nonce}`);
    const actual = fromBase64Url(signature);
    if (actual.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < expected.length; i++) diff |= expected[i] ^ actual[i];
    return diff === 0;
  } catch {
    return false;
  }
}

export function clearSiteSessionCookie() {
  return `${SITE_SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

export function renderLoginPage(siteName = "我的书架", configured = true) {
  const safeName = String(siteName).replace(/[<>&"]/g, "");
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${safeName} · 访问密码</title><style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#eef3f1;color:#17332f;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;padding:18px}
.card{width:min(420px,100%);background:#fff;border:1px solid #dce6e2;border-radius:24px;padding:28px;box-shadow:0 12px 34px rgba(20,55,50,.12)}
h1{margin:0 0 8px;font-size:30px}p{color:#71817d;line-height:1.6}input{width:100%;border:1px solid #dce6e2;border-radius:14px;padding:14px 16px;font:inherit;outline:none}input:focus{border-color:#0f766e}
button{width:100%;border:0;border-radius:999px;padding:14px 20px;background:#0f766e;color:#fff;font:inherit;font-weight:800;margin-top:14px;cursor:pointer}button:disabled{opacity:.5}
.status{min-height:24px;margin-top:14px;color:#b42318;line-height:1.6}
</style></head><body><main class="card"><h1>${safeName}</h1>
<p>${configured ? "请输入访问密码。" : "访问密码尚未设置，请联系站长。"}</p>
<form id="loginForm"><input id="password" type="password" autocomplete="current-password" placeholder="访问密码" ${configured ? "" : "disabled"} required>
<button id="submit" type="submit" ${configured ? "" : "disabled"}>进入书架</button><div class="status" id="status" aria-live="polite"></div></form></main>
<script>
const form=document.getElementById('loginForm'),password=document.getElementById('password'),submit=document.getElementById('submit'),status=document.getElementById('status');
form.onsubmit=async event=>{event.preventDefault();submit.disabled=true;status.textContent='';
try{const res=await fetch('/api/site-login',{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify({password:password.value})});
const data=await res.json().catch(()=>({}));if(!res.ok)throw new Error(data.error||'登录失败');location.reload();}
catch(error){status.textContent=error.message||'登录失败';submit.disabled=false;password.select();}};
password.focus();
</script></body></html>`;
}

async function ensureLoginState(env) {
  await env.DB.prepare("INSERT OR IGNORE INTO site_login_state (id, updated_at) VALUES (1, ?)")
    .bind(new Date().toISOString()).run();
}

export async function handleSiteLogin(request, env, json) {
  if (request.method !== "POST") return json({ error: "请求无效" }, 405, "no-store");
  const expected = sitePassword(env);
  if (!expected) return json({ error: "访问密码尚未设置" }, 503, "no-store");
  if (Number(request.headers.get("content-length") || 0) > 4096) return json({ error: "请求无效" }, 400, "no-store");
  let body;
  try { body = await request.json(); } catch { return json({ error: "请求无效" }, 400, "no-store"); }
  const password = typeof body?.password === "string" ? body.password : "";
  if (!password || password.length > 512) return json({ error: "密码不正确" }, 401, "no-store");
  const now = Date.now();
  await ensureLoginState(env);
  const [state, passwordOk] = await Promise.all([
    env.DB.prepare("SELECT * FROM site_login_state WHERE id=1").first(),
    constantTimeEqual(password, expected),
  ]);
  if (Number(state?.locked_until || 0) > now) {
    return json({ error: "尝试次数过多，请稍后再试", retryAfterSeconds: Math.ceil((Number(state.locked_until) - now) / 1000) }, 429, "no-store");
  }
  if (!passwordOk) {
    const windowStart = Number(state?.failed_window_started_at || 0);
    const inWindow = windowStart && now - windowStart < FAILED_WINDOW_MS;
    const failedCount = inWindow ? Number(state.failed_count || 0) + 1 : 1;
    const lockedUntil = failedCount >= FAILED_LIMIT ? now + LOCKOUT_MS : Number(state?.locked_until || 0);
    await env.DB.prepare(`UPDATE site_login_state
      SET failed_count=?, failed_window_started_at=?, locked_until=?, updated_at=? WHERE id=1`)
      .bind(failedCount, inWindow ? windowStart : now, lockedUntil, new Date(now).toISOString()).run().catch(() => {});
    return json({ error: "密码不正确" }, 401, "no-store");
  }
  await env.DB.prepare(`UPDATE site_login_state
    SET failed_count=0, failed_window_started_at=NULL, locked_until=0, updated_at=? WHERE id=1`)
    .bind(new Date(now).toISOString()).run().catch(() => {});
  const response = json({ ok: true }, 200, "no-store");
  response.headers.append("set-cookie", await createSiteSessionCookie(env, now));
  return response;
}
