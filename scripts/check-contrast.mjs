// WCAG contrast check for every text/background pair the UI uses, in all themes.
// Usage: node scripts/check-contrast.mjs
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const themes = {};
for (const block of css.matchAll(/@plugin "daisyui\/theme" \{([\s\S]*?)\n\}/g)) {
  const name = block[1].match(/name: "(\w+)"/)[1];
  themes[name] = Object.fromEntries([...block[1].matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
}

const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

// [text, background, minimum ratio, what it is]
const PAIRS = [
  ["color-base-content", "color-base-100", 4.5, "body text"],
  ["color-base-content", "color-base-200", 4.5, "text in fields"],
  ["color-base-content", "color-base-300", 4.5, "text on thumbnails"],
  ["muted", "color-base-100", 4.5, "hints"],
  ["muted", "color-base-200", 4.5, "hints in fields / menu"],
  ["color-primary-content", "color-primary", 4.5, "primary button"],
  ["color-secondary-content", "color-secondary", 4.5, "selected chip, Copy all"],
  ["color-secondary", "color-base-100", 4.5, "'On the sign' label"],
  ["color-warning", "color-base-100", 4.5, "long title note"],
  ["color-error", "color-base-100", 4.5, "too long note"],
  ["color-neutral-content", "color-neutral", 4.5, "toast"],
  ["color-secondary", "color-base-100", 3, "focus ring (non-text)"],
  ["edge", "color-base-100", 3, "field and button borders"],
  ["edge", "color-base-200", 3, "control border on raised panel"],
  ["edge", "field", 3, "field border vs field fill"],
  ["color-base-content", "field", 4.5, "text in fields"],
  ["muted", "field", 4.5, "placeholder in fields"],
  ["color-secondary", "color-base-200", 3, "selection bar on raised panel"],
  ["sel", "sel-bg", 4.5, "selected choice text"],
  ["sel-border", "color-base-200", 3, "selected choice border"],
  ["color-primary", "color-base-200", 3, "primary button edge on panel"],
  ["line", "color-base-100", 1.3, "dividers (decorative)"],
  ["mq-ink", "mq-face", 7, "sign letters"],
  ["mq-face", "mq-frame-edge", 4.5, "Example tag"],
];

let failed = 0;
for (const [name, t] of Object.entries(themes)) {
  console.log(`\n${name}`);
  for (const [fg, bg, min, what] of PAIRS) {
    const r = ratio(t[fg], t[bg]);
    const ok = r >= min;
    if (!ok) failed++;
    console.log(`  ${ok ? "pass" : "FAIL"}  ${r.toFixed(2).padStart(5)} (need ${min})  ${what}: ${fg} on ${bg}`);
  }
}
console.log(failed ? `\n${failed} failing pair(s)` : "\nAll pairs pass");
process.exit(failed ? 1 : 0);
