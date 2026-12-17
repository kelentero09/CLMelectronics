import { headers } from "next/headers";
import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * Fixed-window rate limiter. Counters are kept, in order of preference:
 *
 * 1. Upstash Redis, if UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN are set.
 * 2. The D1 table `rate_limits` (migrations/0003_add_rate_limits.sql). This is
 *    the normal production path: Workers isolates are short-lived and there are
 *    many of them, so an in-memory counter alone barely limits anything.
 * 3. A per-instance in-memory map: last resort if D1 is unreachable or the
 *    migration hasn't been applied yet (best effort only).
 */
type Result = { ok: boolean; remaining: number; retryAfterSec: number };

const memory = new Map<string, { count: number; resetAt: number }>();

async function upstashIncr(key: string, windowSec: number): Promise<number | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify([
        ["INCR", key],
        ["EXPIRE", key, String(windowSec), "NX"],
      ]),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ result?: number }>;
    return typeof data[0]?.result === "number" ? data[0].result : null;
  } catch {
    return null;
  }
}

let d1Warned = false;

/** Atomic increment in D1. Returns null (caller falls back to memory) on any failure. */
async function d1Incr(key: string, windowSec: number): Promise<number | null> {
  try {
    const { env, ctx } = await getCloudflareContext({ async: true });
    if (!env.DB) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    const row = await env.DB.prepare(
      `INSERT INTO rate_limits ("key", "count", "expiresAt") VALUES (?1, 1, ?2)
       ON CONFLICT("key") DO UPDATE SET "count" = "count" + 1
       RETURNING "count"`
    )
      .bind(key, nowSec + windowSec)
      .first<{ count: number }>();
    // Occasionally clear expired rows so the table stays tiny.
    if (Math.random() < 0.02) {
      const cleanup = env.DB.prepare(`DELETE FROM rate_limits WHERE "expiresAt" < ?1`).bind(nowSec).run();
      if (ctx?.waitUntil) ctx.waitUntil(cleanup.catch(() => {}));
      else await cleanup.catch(() => {});
    }
    return typeof row?.count === "number" ? row.count : null;
  } catch (e) {
    if (!d1Warned) {
      d1Warned = true;
      console.warn(
        "[rate-limit] D1 counter unavailable, using in-memory limits (run `pnpm db:migrate`?):",
        e instanceof Error ? e.message : e
      );
    }
    return null;
  }
}

export async function rateLimit(
  bucket: string,
  identifier: string,
  { limit, windowSec }: { limit: number; windowSec: number }
): Promise<Result> {
  const windowId = Math.floor(Date.now() / (windowSec * 1000));
  const key = `rl:${bucket}:${identifier.slice(0, 300)}:${windowId}`;
  const retryAfterSec = windowSec - (Math.floor(Date.now() / 1000) % windowSec);

  const shared = (await upstashIncr(key, windowSec)) ?? (await d1Incr(key, windowSec));
  if (shared !== null) {
    return { ok: shared <= limit, remaining: Math.max(0, limit - shared), retryAfterSec };
  }

  const now = Date.now();
  // Opportunistic cleanup so the map can't grow without bound.
  if (memory.size > 5000) {
    for (const [k, v] of memory) if (v.resetAt <= now) memory.delete(k);
  }
  const entry = memory.get(key);
  if (!entry || entry.resetAt <= now) {
    memory.set(key, { count: 1, resetAt: now + windowSec * 1000 });
    return { ok: true, remaining: limit - 1, retryAfterSec };
  }
  entry.count += 1;
  return { ok: entry.count <= limit, remaining: Math.max(0, limit - entry.count), retryAfterSec };
}

/**
 * Client IP. On Cloudflare, `cf-connecting-ip` is set by the edge and can't be
 * spoofed, so it is checked first. Other headers (e.g. x-vercel-forwarded-for,
 * x-real-ip) pass through from the client unchanged on Workers and must not
 * take priority. Fallback for local dev: the LAST `x-forwarded-for` hop.
 */
export async function getClientIp(): Promise<string> {
  const h = await headers();
  const cf = h.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const xff = h.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return "unknown";
}
