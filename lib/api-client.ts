import type { ApiError, CleanInput, GenerateResult, TitleGroup } from "./schema";

// Browser-side calls to /api/generate. Only user content is sent; the server owns everything else.

export class RequestFailed extends Error {}

const FALLBACK_MESSAGE = "Couldn't reach the server. Check your connection and try again.";

async function post<T>(body: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new RequestFailed(FALLBACK_MESSAGE);
  }
  const data = (await res.json().catch(() => null)) as T | ApiError | null;
  if (!res.ok || !data) {
    const message = data && "error" in (data as ApiError) ? (data as ApiError).error.message : FALLBACK_MESSAGE;
    throw new RequestFailed(message);
  }
  return data as T;
}

export function requestPackage(input: CleanInput, signal?: AbortSignal) {
  return post<GenerateResult>({ mode: "full", input }, signal);
}

export async function requestTitle(input: CleanInput, group: TitleGroup, existing: string[]) {
  const { title } = await post<{ title: string }>({ mode: "title", input, group, existing });
  return title;
}
