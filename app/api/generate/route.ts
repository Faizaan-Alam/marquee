import { NextResponse } from "next/server";
import { AiError, generatePackage, regenerateTitle } from "@/lib/ai";
import { clientKeyFrom, rateLimiter } from "@/lib/rate-limit";
import { checkContentType, checkOrigin, readLimitedBody } from "@/lib/request-guard";
import { RequestSchema, type ApiError } from "@/lib/schema";

export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };

function fail(status: number, code: string, message: string, extra: Record<string, string> = {}) {
  return NextResponse.json<ApiError>({ error: { code, message } }, { status, headers: { ...NO_STORE, ...extra } });
}

// Short, generic messages only. Provider errors and stack traces never reach the browser.
const AI_ERRORS: Record<AiError["code"], [number, string]> = {
  not_configured: [503, "Generation isn't set up on this server yet."],
  timeout: [504, "The AI took too long to answer. Try again."],
  rate_limited: [503, "The AI service is busy right now. Try again in a minute."],
  upstream: [502, "The AI service didn't respond properly. Try again."],
  bad_output: [502, "The AI sent back something unusable. Try again."],
};

export async function POST(request: Request) {
  const guard = checkOrigin(request) ?? checkContentType(request);
  if (guard) return fail(guard.status, guard.code, guard.message);

  const body = await readLimitedBody(request);
  if ("status" in body) return fail(body.status, body.code, body.message);

  let json: unknown;
  try {
    json = JSON.parse(body.text);
  } catch {
    return fail(400, "bad_json", "The request wasn't valid JSON.");
  }

  const parsed = RequestSchema.safeParse(json);
  if (!parsed.success) {
    return fail(400, "invalid_input", "Some of the details weren't valid. Check the form and try again.");
  }

  // Counted only for well-formed requests, so a broken client can't burn a user's quota.
  const limit = await rateLimiter.check(clientKeyFrom(request.headers));
  if (!limit.ok) {
    const message =
      limit.scope === "daily"
        ? "Marquee has hit its daily limit. Try again tomorrow."
        : "That's a lot of requests in a minute. Wait a moment and try again.";
    return fail(429, "too_many_requests", message, { "Retry-After": String(limit.retryAfterSeconds) });
  }

  const req = parsed.data;
  try {
    if (req.mode === "full") {
      return NextResponse.json(await generatePackage(req.input), { headers: NO_STORE });
    }
    const title = await regenerateTitle(req.input, req.group, req.existing);
    return NextResponse.json({ title }, { headers: NO_STORE });
  } catch (err) {
    const code = err instanceof AiError ? err.code : "upstream";
    const [status, message] = AI_ERRORS[code];
    // Log the failure class only: no topic, no IP, no provider message.
    console.warn(`[generate] ${req.mode} failed: ${code}`);
    return fail(status, code, message);
  }
}
