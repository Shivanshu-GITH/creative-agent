// Spending protection for the public demo. Every new task can start a paid
// generation, so new tasks are limited per visitor and for the whole site.
//
// The counters live in this server instance's memory. On a serverless host
// each instance counts separately, so these are best-effort limits; the fal
// account's own balance is the hard limit. A shared store (e.g. Redis) is the
// production answer and is listed in Version 2.

export class RateLimitedError extends Error {
  name = "RateLimitedError";
}

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const perVisitor = new Map<string, number[]>();
let siteWindowStart = Date.now();
let siteCount = 0;

function limit(name: string, fallback: number) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/** Throws RateLimitedError when this visitor or the site is over its limit. */
export function checkNewTask(visitor: string, now = Date.now()) {
  const perHour = limit("TASKS_PER_VISITOR_PER_HOUR", 10);
  const perDay = limit("TASKS_PER_DAY", 60);

  if (now - siteWindowStart > DAY) {
    siteWindowStart = now;
    siteCount = 0;
  }
  if (siteCount >= perDay) {
    throw new RateLimitedError(
      "This demo has reached its generation limit for today. Please try again tomorrow.",
    );
  }

  const recent = (perVisitor.get(visitor) ?? []).filter((t) => now - t < HOUR);
  if (recent.length >= perHour) {
    const minutes = Math.ceil((HOUR - (now - recent[0])) / 60000);
    throw new RateLimitedError(
      `You've sent ${perHour} requests in the last hour. You can send another in about ${minutes} minute${minutes === 1 ? "" : "s"}.`,
    );
  }

  recent.push(now);
  perVisitor.set(visitor, recent);
  siteCount += 1;
}

const uploads = new Map<string, number[]>();

/** Uploads cost storage, not generations, but are still capped per visitor. */
export function checkUpload(visitor: string, now = Date.now()) {
  const perHour = limit("UPLOADS_PER_VISITOR_PER_HOUR", 20);
  const recent = (uploads.get(visitor) ?? []).filter((t) => now - t < HOUR);
  if (recent.length >= perHour) {
    throw new RateLimitedError("Too many uploads in the last hour. Please try again later.");
  }
  recent.push(now);
  uploads.set(visitor, recent);
}

/** Test helper: forget all counters. */
export function resetLimits() {
  uploads.clear();
  perVisitor.clear();
  siteCount = 0;
  siteWindowStart = Date.now();
}

/** Best-effort visitor identity from the proxy headers. */
export function visitorId(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
}
