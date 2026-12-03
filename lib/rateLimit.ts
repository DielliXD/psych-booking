// Server only. At most `limit` hits per `windowMs` per key, counted in the database
// (migration 011) so it holds across serverless instances. Keys are HMAC hashes.
// If the database check fails, it falls back to counting in memory.
import { createHmac } from "crypto";
import { supabaseAdmin } from "./supabaseAdmin";

const SECRET = process.env.RATE_LIMIT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "dev-only";

function hashKey(key: string): string {
  return createHmac("sha256", SECRET).update(key).digest("hex");
}

export async function rateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const { data, error } = await supabaseAdmin.rpc("rate_limit_hit", {
    p_key: hashKey(key),
    p_limit: limit,
    p_window_seconds: Math.ceil(windowMs / 1000),
  });
  if (error || typeof data !== "boolean") {
    console.error("Shared rate limit failed, using in-memory fallback:", error?.message);
    return memoryRateLimit(key, limit, windowMs);
  }
  return data;
}

// In-memory fallback (per instance)
const hits = new Map<string, number[]>();

function memoryRateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);

  // Keep the map from growing forever.
  if (hits.size > 5000) {
    for (const [k, times] of Array.from(hits.entries())) {
      if (times.every((t) => now - t >= windowMs)) hits.delete(k);
    }
  }
  return true;
}

/** Best-effort client IP from the usual proxy headers. */
export function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "unknown";
}
