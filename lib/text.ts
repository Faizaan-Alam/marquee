// Small text helpers shared by client components.

/** Character count the way people see it (Devanagari clusters count as typed code points). */
export function charCount(text: string): number {
  return Array.from(text).length;
}

export type LengthLevel = "ok" | "long" | "over";
export function lengthLevel(count: number): LengthLevel {
  if (count > 70) return "over";
  if (count > 60) return "long";
  return "ok";
}

/** Title, description and tags, ready to paste into YouTube's upload form. */
export function buildCopyAll(title: string, description: string, hashtags: string[]): string {
  const parts = [title.trim(), description.trim()];
  if (hashtags.length) parts.push(hashtags.join(" "));
  return parts.filter(Boolean).join("\n\n");
}
