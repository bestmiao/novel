import { syncSources } from "./sync.js";

export const MANUAL_SYNC_COOLDOWN_MS = 5 * 60 * 1000;
const RUNNING_LEASE_MS = 15 * 60 * 1000;
const FAILED_LIMIT = 5;
const FAILED_WINDOW_MS = 15 * 60 * 1000;
const LOCKOUT_MS = 15 * 60 * 1000;

async function sha256(value) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value))));
}

export async function constantTimePasswordEqual(input, expected) {
  const [a, b] = await Promise.all([sha256(input), sha256(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function ensureState(env) {
  await env.DB.prepare(
    "INSERT OR IGNORE INTO manual_sync_state (id, updated_at) VALUES (1, ?)",
  ).bind(new Date().toISOString()).run();
}

async function readState(env) {
  await ensureState(env);
  return env.DB.prepare("SELECT * FROM manual_sync_state WHERE id=1").first();
}

export async function acquireSyncLock(env, { manual = false, now = Date.now() } = {}) {
  await ensureState(env);
  const cooldownBefore = now - MANUAL_SYNC_COOLDOWN_MS;
  const result = manual
    ? await env.DB.prepare(`UPDATE manual_sync_state
        SET running_until=?, last_manual_started_at=?, last_status='running', updated_at=?
        WHERE id=1 AND running_until<=?
          AND (last_manual_started_at IS NULL OR last_manual_started_at<=?)`)
      .bind(now + RUNNING_LEASE_MS, now, new Date(now).toISOString(), now, cooldownBefore).run()
    : await env.DB.prepare(`UPDATE manual_sync_state
        SET running_until=?, last_status='running', updated_at=?
        WHERE id=1 AND running_until<=?`)
      .bind(now + RUNNING_LEASE_MS, new Date(now).toISOString(), now).run();
  if (Number(result?.meta?.changes || 0) === 1) return { acquired: true };
  const state = await readState(env);
  const running = Number(state?.running_until || 0) > now;
  const cooldownUntil = manual && state?.last_manual_started_at
    ? Number(state.last_manual_started_at) + MANUAL_SYNC_COOLDOWN_MS
    : 0;
  const retryAfterSeconds = Math.max(1, Math.ceil((Math.max(running ? Number(state.running_until) : 0, cooldownUntil) - now) / 1000));
  return { acquired: false, running, retryAfterSeconds };
}

export async function finishSyncLock(env, status, now = Date.now()) {
  await ensureState(env);
  await env.DB.prepare(`UPDATE manual_sync_state
    SET running_until=0, last_finished_at=?, last_status=?, updated_at=? WHERE id=1`)
    .bind(now, status, new Date(now).toISOString()).run().catch(() => {});
}

export async function runSyncWithLock(env, { manual = false, syncOptions = {}, now = Date.now() } = {}) {
  const lock = await acquireSyncLock(env, { manual, now });
  if (!lock.acquired) return { ...lock, summary: null };
  try {
    const summary = await syncSources(env, syncOptions);
    await finishSyncLock(env, summary.skippedReason ? "skipped" : "ok");
    return { acquired: true, summary };
  } catch (error) {
    await finishSyncLock(env, "error");
    throw error;
  }
}

async function recordFailedAttempt(env, now) {
  const state = await readState(env);
  const windowStart = Number(state?.failed_window_started_at || 0);
  const inWindow = windowStart && now - windowStart < FAILED_WINDOW_MS;
  const failedCount = inWindow ? Number(state.failed_count || 0) + 1 : 1;
  const lockedUntil = failedCount >= FAILED_LIMIT ? now + LOCKOUT_MS : Number(state?.locked_until || 0);
  await env.DB.prepare(`UPDATE manual_sync_state
    SET failed_count=?, failed_window_started_at=?, locked_until=?, updated_at=? WHERE id=1`)
    .bind(failedCount, inWindow ? windowStart : now, lockedUntil, new Date(now).toISOString()).run();
  return lockedUntil;
}

async function clearFailedAttempts(env, now) {
  await env.DB.prepare(`UPDATE manual_sync_state
    SET failed_count=0, failed_window_started_at=NULL, locked_until=0, updated_at=? WHERE id=1`)
    .bind(new Date(now).toISOString()).run().catch(() => {});
}

export async function handleManualSync(request, env, json) {
  if (request.method !== "POST") return json({ error: "请求无效" }, 405, "no-store");
  const expected = typeof env.MANUAL_SYNC_PASSWORD === "string" ? env.MANUAL_SYNC_PASSWORD : "";
  if (expected.length < 8) return json({ error: "手动更新未启用" }, 503, "no-store");
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 4096) return json({ error: "请求无效" }, 400, "no-store");
  let body;
  try { body = await request.json(); } catch { return json({ error: "请求无效" }, 400, "no-store"); }
  const password = typeof body?.password === "string" ? body.password : "";
  if (!password || password.length > 512) return json({ error: "密码不正确" }, 401, "no-store");

  const now = Date.now();
  const [state, passwordOk] = await Promise.all([
    readState(env),
    constantTimePasswordEqual(password, expected),
  ]);
  if (Number(state?.locked_until || 0) > now) {
    return json({ error: "尝试次数过多，请稍后再试", retryAfterSeconds: Math.ceil((Number(state.locked_until) - now) / 1000) }, 429, "no-store");
  }
  if (!passwordOk) {
    await recordFailedAttempt(env, now).catch(() => {});
    return json({ error: "密码不正确" }, 401, "no-store");
  }
  await clearFailedAttempts(env, now);

  try {
    const result = await runSyncWithLock(env, { manual: true, now });
    if (!result.acquired) {
      return json({
        error: result.running ? "正在更新，请稍后再试" : "刚刚更新过，请稍后再试",
        retryAfterSeconds: result.retryAfterSeconds,
      }, 409, "no-store");
    }
    const sources = result.summary.sources || [];
    const totals = sources.reduce((acc, source) => ({
      imported: acc.imported + Number(source.imported || 0),
      updated: acc.updated + Number(source.updated || 0),
      skipped: acc.skipped + Number(source.skipped || 0),
      errors: acc.errors + Number(source.errors || 0),
    }), { imported: 0, updated: 0, skipped: 0, errors: 0 });
    return json({
      ok: true,
      message: "更新完成",
      ...totals,
      sources: sources.length,
      sourceNames: sources.map((source) => source.name),
      totalSources: result.summary.totalSources,
      nextSourceIndex: result.summary.rotation?.nextIndex,
      cycle: result.summary.rotation?.cycle,
      fetchCalls: result.summary.fetchCalls,
    }, 200, "no-store");
  } catch (error) {
    console.error("manual sync failed", error);
    return json({ error: "更新失败，请稍后再试" }, 500, "no-store");
  }
}
