import "server-only";

// Checks that run before any parsing: same origin, JSON only, small body.

export const MAX_BODY_BYTES = 10 * 1024;

export type GuardFailure = { status: number; code: string; message: string };

/**
 * Same-origin only. Browsers always send Origin on a fetch POST and cannot fake it,
 * so a missing or different Origin means the call did not come from this page.
 */
export function checkOrigin(request: Request): GuardFailure | null {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const site = request.headers.get("sec-fetch-site");
  let originHost: string | null = null;
  try {
    originHost = origin ? new URL(origin).host : null;
  } catch {
    originHost = null;
  }
  const sameOrigin = Boolean(originHost && host && originHost === host);
  const siteOk = !site || site === "same-origin";
  if (!sameOrigin || !siteOk) {
    return { status: 403, code: "forbidden", message: "Requests are only accepted from this site." };
  }
  return null;
}

export function checkContentType(request: Request): GuardFailure | null {
  const type = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (type !== "application/json") {
    return { status: 415, code: "unsupported_type", message: "Send the request as JSON." };
  }
  return null;
}

/** Reads the body as text, stopping as soon as it passes the byte limit. */
export async function readLimitedBody(request: Request): Promise<{ text: string } | GuardFailure> {
  const tooBig = { status: 413, code: "too_large", message: "That request is too large." };
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return tooBig;
  if (!request.body) return { text: "" };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => {});
      return tooBig;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.byteLength;
  }
  return { text: new TextDecoder().decode(bytes) };
}
