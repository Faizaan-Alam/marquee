import "server-only";

import { createHash } from "node:crypto";

/**
 * One small interface so the in-memory limiter can be swapped for a shared store
 * (Upstash Redis, Vercel KV, a database) without touching the route.
 *
 * The in-memory version below lives inside one server process. On serverless hosts
 * each instance has its own memory and instances come and go, so these limits are
 * best-effort there. See the README.
 */
export type LimitResult =
  | { ok: true }
  | { ok: false; scope: "ip" | "daily"; retryAfterSeconds: number };

export interface RateLimiter {
  check(clientKey: string): Promise<LimitResult>;
}

const PER_IP_LIMIT = 5;
const PER_IP_WINDOW_MS = 60_000;
const DEFAULT_DAILY_CAP = 500;
const MAX_TRACKED_CLIENTS = 10_000;

class MemoryRateLimiter implements RateLimiter {
  private hits = new Map<string, number[]>();
  private day = "";
  private dayCount = 0;

  constructor(
    private perIp: number,
    private windowMs: number,
    private dailyCap: number,
  ) {}

  async check(clientKey: string): Promise<LimitResult> {
    const now = Date.now();

    const today = new Date(now).toISOString().slice(0, 10);
    if (today !== this.day) {
      this.day = today;
      this.dayCount = 0;
    }
    if (this.dayCount >= this.dailyCap) {
      const midnight = Date.parse(`${today}T00:00:00Z`) + 86_400_000;
      return { ok: false, scope: "daily", retryAfterSeconds: Math.ceil((midnight - now) / 1000) };
    }

    const recent = (this.hits.get(clientKey) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length >= this.perIp) {
      this.hits.set(clientKey, recent);
      return { ok: false, scope: "ip", retryAfterSeconds: Math.ceil((recent[0] + this.windowMs - now) / 1000) };
    }

    recent.push(now);
    this.hits.set(clientKey, recent);
    this.dayCount++;
    if (this.hits.size > MAX_TRACKED_CLIENTS) this.prune(now);
    return { ok: true };
  }

  private prune(now: number) {
    for (const [key, times] of this.hits) {
      if (times.every((t) => now - t >= this.windowMs)) this.hits.delete(key);
    }
  }
}

function dailyCapFromEnv(): number {
  const n = Number(process.env.MARQUEE_DAILY_CAP);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_DAILY_CAP;
}

export const rateLimiter: RateLimiter = new MemoryRateLimiter(PER_IP_LIMIT, PER_IP_WINDOW_MS, dailyCapFromEnv());

/** Hash the client IP so raw addresses are never stored or logged. */
export function clientKeyFrom(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || headers.get("x-real-ip")?.trim() || "unknown";
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}
