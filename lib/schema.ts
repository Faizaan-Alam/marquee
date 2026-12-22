import { z } from "zod";

// Shared between the API route (validation) and the client (types only).

export const CONTENT_TYPES = ["song", "short_film"] as const;
export const LANGUAGES = ["en", "hi", "hinglish"] as const;
export const MOODS = ["romantic", "melancholic", "epic", "dark", "uplifting", "playful"] as const;
export const GROUPS = ["searchable", "emotional", "curiosity"] as const;

export const TOPIC_MAX = 500;
export const ARTIST_MAX = 80;
export const TITLE_HARD_MAX = 100;

export type ContentType = (typeof CONTENT_TYPES)[number];
export type Language = (typeof LANGUAGES)[number];
export type Mood = (typeof MOODS)[number];
export type TitleGroup = (typeof GROUPS)[number];

const trimmed = (max: number) =>
  z
    .string()
    .transform((s) => s.replace(/\r\n?/g, "\n").trim())
    .pipe(z.string().max(max));

export const InputSchema = z.strictObject({
  topic: trimmed(TOPIC_MAX).pipe(z.string().min(1, "Add a topic first.")),
  type: z.enum(CONTENT_TYPES),
  language: z.enum(LANGUAGES),
  mood: z.enum(MOODS),
  artist: trimmed(ARTIST_MAX).optional().default(""),
});
export type GenerateInput = z.input<typeof InputSchema>;
export type CleanInput = z.output<typeof InputSchema>;

const titleText = z.string().trim().min(1).max(TITLE_HARD_MAX);

export const RequestSchema = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("full"), input: InputSchema }),
  z.strictObject({
    mode: z.literal("title"),
    input: InputSchema,
    group: z.enum(GROUPS),
    existing: z.array(titleText).max(9),
  }),
]);
export type GenerateRequest = z.input<typeof RequestSchema>;

// What the model must return for a full generation.
const hashtag = z
  .string()
  .transform((t) => "#" + t.replace(/^#+/, "").replace(/[\s#]+/g, ""))
  .pipe(z.string().min(2).max(60));

export const ResultSchema = z.object({
  titles: z.object({
    searchable: z.array(titleText).length(3),
    emotional: z.array(titleText).length(3),
    curiosity: z.array(titleText).length(3),
  }),
  description: z.string().trim().min(40).max(3000),
  hashtags: z.array(hashtag).min(8).max(14),
});
export type GenerateResult = z.output<typeof ResultSchema>;

export const SingleTitleSchema = z.object({ title: titleText });

export type ApiError = { error: { code: string; message: string } };
