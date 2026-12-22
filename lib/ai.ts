import "server-only";

import OpenAI from "openai";
import { createHash } from "node:crypto";
import { z } from "zod";
import { SYSTEM_PROMPT, fillEmptyCredits, fullPrompt, tidyText, titlePrompt } from "./prompt";
import {
  ResultSchema,
  SingleTitleSchema,
  type CleanInput,
  type GenerateResult,
  type TitleGroup,
} from "./schema";

// Everything that talks to the AI provider lives here. Fixed on the server: the browser
// never picks the provider, model, base URL, prompt or token limit.
//
// Two providers, both through their OpenAI-compatible endpoints:
//   gemini  Google AI Studio (used when GEMINI_API_KEY is set, or AI_PROVIDER=gemini)
//   nvidia  NVIDIA's free development API (the original brief)

type ProviderName = "gemini" | "nvidia";

type Provider = {
  name: ProviderName;
  baseURL: string;
  apiKey: string;
  maxTokensFull: number;
  /** Provider-specific switches, mostly to keep reasoning short. */
  extra: Record<string, unknown>;
};

const BASE_URLS: Record<ProviderName, string> = {
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai/",
  nvidia: "https://integrate.api.nvidia.com/v1",
};

const ATTEMPT_TIMEOUT_MS = 20_000;
const MAX_TOKENS_TITLE = 300;

export class AiError extends Error {
  constructor(
    public code: "not_configured" | "timeout" | "rate_limited" | "upstream" | "bad_output",
    public retryable: boolean,
  ) {
    super(code);
    this.name = "AiError";
  }
}

/**
 * Reads a server variable, forgiving common paste mistakes in hosting dashboards:
 * the whole "NAME=value" line pasted as the value, or quotes around it.
 */
const env = (name: string) => {
  const raw = process.env[name]?.trim() ?? "";
  return raw
    .replace(new RegExp(`^(export\\s+)?${name}\\s*=\\s*`), "")
    .replace(/^["']|["']$/g, "")
    .trim();
};

/**
 * Failure tests point the server at scripts/mock-nvidia.mjs. Only a loopback address
 * is accepted, so this can't redirect traffic (or the key) anywhere else.
 */
function testBaseUrl(): string | null {
  const override = env("MARQUEE_TEST_BASE_URL");
  if (!override) return null;
  try {
    const { hostname, protocol } = new URL(override);
    if (protocol === "http:" && (hostname === "127.0.0.1" || hostname === "localhost")) return override;
  } catch {
    // ignore
  }
  return null;
}

function geminiProvider(): Provider | null {
  const apiKey = env("GEMINI_API_KEY");
  if (!apiKey) return null;
  return {
    name: "gemini",
    baseURL: testBaseUrl() ?? BASE_URLS.gemini,
    apiKey,
    // Gemini counts thinking tokens against the output budget.
    maxTokensFull: 4000,
    extra: { reasoning_effort: env("GEMINI_REASONING") || "low" },
  };
}

function nvidiaProvider(): Provider | null {
  const apiKey = env("NVIDIA_API_KEY");
  if (!apiKey) return null;
  return {
    name: "nvidia",
    baseURL: testBaseUrl() ?? BASE_URLS.nvidia,
    apiKey,
    maxTokensFull: 1600,
    extra: { chat_template_kwargs: { enable_thinking: false } },
  };
}

type Attempt = { provider: Provider; model: string };

// Used when a model variable is left empty, so a key alone is enough to work.
const DEFAULT_MODELS = {
  gemini: "gemini-3.5-flash-lite",
  nvidia: "nvidia/nemotron-3-ultra-550b-a55b",
} as const;

/**
 * Exactly two attempts at most: the main model, then one fallback.
 * Gemini is main when its key is set (unless AI_PROVIDER=nvidia). The fallback is
 * GEMINI_FALLBACK_MODEL if set, otherwise NVIDIA's main model, which runs on separate
 * infrastructure (useful when Google's free tier is overloaded). With only an NVIDIA
 * key, NVIDIA runs alone. Missing model names fall back to the defaults above.
 */
function getAttempts(): Attempt[] {
  const wanted = env("AI_PROVIDER").toLowerCase();
  const gemini = wanted === "nvidia" ? null : geminiProvider();
  const nvidia = wanted === "gemini" ? null : nvidiaProvider();
  const geminiModel = env("GEMINI_MODEL") || DEFAULT_MODELS.gemini;
  const nvidiaModel = env("NVIDIA_MODEL") || DEFAULT_MODELS.nvidia;

  if (gemini) {
    const main: Attempt = { provider: gemini, model: geminiModel };
    const fb = env("GEMINI_FALLBACK_MODEL");
    if (fb && fb !== main.model) return [main, { provider: gemini, model: fb }];
    if (nvidia) return [main, { provider: nvidia, model: nvidiaModel }];
    return [main];
  }

  if (!nvidia) throw new AiError("not_configured", false);
  const main: Attempt = { provider: nvidia, model: nvidiaModel };
  const fb = env("NVIDIA_FALLBACK_MODEL");
  return fb && fb !== main.model ? [main, { provider: nvidia, model: fb }] : [main];
}

const clients = new Map<string, OpenAI>();
function clientFor(p: Provider): OpenAI {
  const key = `${p.name}|${p.baseURL}`;
  let client = clients.get(key);
  if (!client) {
    client = new OpenAI({ apiKey: p.apiKey, baseURL: p.baseURL, maxRetries: 0, timeout: ATTEMPT_TIMEOUT_MS });
    clients.set(key, client);
  }
  return client;
}

function strArray(n: number) {
  return { type: "array", items: { type: "string" }, minItems: n, maxItems: n };
}

const FULL_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["titles", "description", "hashtags"],
  properties: {
    titles: {
      type: "object",
      additionalProperties: false,
      required: ["searchable", "emotional", "curiosity"],
      properties: { searchable: strArray(3), emotional: strArray(3), curiosity: strArray(3) },
    },
    description: { type: "string" },
    hashtags: { type: "array", items: { type: "string" }, minItems: 8, maxItems: 12 },
  },
};

const TITLE_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title"],
  properties: { title: { type: "string" } },
};

/** Strip <think> blocks and code fences, then take the outermost JSON object. */
export function extractJson(raw: string): unknown {
  let text = raw.replace(/<think>[\s\S]*?<\/think>/gi, "");
  text = text.replace(/^[\s\S]*?<\/think>/i, "");
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1];
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new AiError("bad_output", true);
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new AiError("bad_output", true);
  }
}

function classify(err: unknown): AiError {
  if (err instanceof AiError) return err;
  if (err instanceof OpenAI.APIConnectionTimeoutError) return new AiError("timeout", true);
  if (err instanceof OpenAI.APIError) {
    const status = err.status ?? 0;
    if (status === 429) return new AiError("rate_limited", true);
    if (status === 404 || status >= 500 || status === 0) return new AiError("upstream", true);
    return new AiError("upstream", false);
  }
  return new AiError("upstream", true);
}

type Call = {
  user: string;
  schemaName: string;
  jsonSchema: object;
  maxTokens: number;
  temperature: number;
};

async function complete(p: Provider, model: string, call: Call): Promise<string> {
  const client = clientFor(p);
  const base = {
    model,
    max_tokens: call.maxTokens,
    temperature: call.temperature,
    messages: [
      { role: "system" as const, content: SYSTEM_PROMPT },
      { role: "user" as const, content: call.user },
    ],
    ...p.extra,
  };
  try {
    const res = await client.chat.completions.create({
      ...base,
      response_format: {
        type: "json_schema",
        json_schema: { name: call.schemaName, schema: call.jsonSchema as Record<string, unknown>, strict: true },
      },
    } as OpenAI.Chat.ChatCompletionCreateParamsNonStreaming);
    return res.choices[0]?.message?.content ?? "";
  } catch (err) {
    // Some models reject json_schema. Retry the same model once with plain JSON mode.
    if (err instanceof OpenAI.APIError && (err.status === 400 || err.status === 422)) {
      const res = await client.chat.completions.create({
        ...base,
        response_format: { type: "json_object" },
      } as OpenAI.Chat.ChatCompletionCreateParamsNonStreaming);
      return res.choices[0]?.message?.content ?? "";
    }
    throw err;
  }
}

/** Main model first; on a retryable failure, the fallback once. */
async function withFallback<T>(call: Omit<Call, "maxTokens"> & { maxTokens?: number }, parse: (raw: string) => T): Promise<T> {
  let lastError: AiError = new AiError("upstream", true);
  const attempts = getAttempts();
  for (const { provider, model } of attempts) {
    // Gemini spends part of the budget on thinking, so short calls still get room.
    const maxTokens = call.maxTokens
      ? provider.name === "gemini"
        ? Math.max(call.maxTokens, 1500)
        : call.maxTokens
      : provider.maxTokensFull;
    try {
      return parse(await complete(provider, model, { ...call, maxTokens }));
    } catch (err) {
      lastError = classify(err);
      // Status number and provider only: no topic, key or provider message.
      const status = err instanceof OpenAI.APIError ? (err.status ?? "network") : lastError.code;
      console.warn(`[ai] ${provider.name} ${model} failed: ${lastError.code} (${status})`);
      // TEMPORARY deploy diagnostic: key length and an 8-char hash prefix, never the key.
      const fp = createHash("sha256").update(provider.apiKey).digest("hex").slice(0, 8);
      console.warn(`[ai-diag] ${provider.name} key len=${provider.apiKey.length} sha256=${fp}`);
      // A rejected key or request on one provider says nothing about the other, so a
      // cross-provider fallback is always worth one try.
      const crossProvider = attempts.length > 1 && attempts[attempts.length - 1].provider.name !== provider.name;
      if (!lastError.retryable && !crossProvider) break;
    }
  }
  throw lastError;
}

function parseWith<S extends z.ZodType>(schema: S) {
  return (raw: string): z.output<S> => {
    const result = schema.safeParse(extractJson(raw));
    if (!result.success) throw new AiError("bad_output", true);
    return result.data;
  };
}

function tidyHashtags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of tags) {
    const key = tag.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(tag);
    }
  }
  return out.slice(0, 12);
}

/** Drops years the model invented: a 4-digit year in a title must come from the topic. */
function stripInventedYears(title: string, topic: string): string {
  const cleaned = title.replace(/\s*\b(19|20)\d{2}\b/g, (match) => (topic.includes(match.trim()) ? match : ""));
  return cleaned.replace(/\s*\|\s*$/, "").replace(/\s{2,}/g, " ").trim() || title;
}

const cleanTitle = (title: string, topic: string) => stripInventedYears(tidyText(title), topic);

export async function generatePackage(input: CleanInput): Promise<GenerateResult> {
  const result = await withFallback(
    { user: fullPrompt(input), schemaName: "upload_package", jsonSchema: FULL_JSON_SCHEMA, temperature: 0.8 },
    parseWith(ResultSchema),
  );
  const fix = (list: string[]) => list.map((t) => cleanTitle(t, input.topic));
  return {
    titles: { searchable: fix(result.titles.searchable), emotional: fix(result.titles.emotional), curiosity: fix(result.titles.curiosity) },
    description: fillEmptyCredits(tidyText(result.description)),
    hashtags: tidyHashtags(result.hashtags),
  };
}

export async function regenerateTitle(input: CleanInput, group: TitleGroup, existing: string[]): Promise<string> {
  const taken = new Set(existing.map((t) => t.trim().toLowerCase()));
  const { title } = await withFallback(
    {
      user: titlePrompt(input, group, existing),
      schemaName: "single_title",
      jsonSchema: TITLE_JSON_SCHEMA,
      maxTokens: MAX_TOKENS_TITLE,
      temperature: 0.95,
    },
    (raw) => {
      const parsed = parseWith(SingleTitleSchema)(raw);
      if (taken.has(parsed.title.trim().toLowerCase())) throw new AiError("bad_output", true);
      return parsed;
    },
  );
  return cleanTitle(title, input.topic);
}
