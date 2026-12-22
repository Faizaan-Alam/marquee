// Word layout for the 3D sign: wraps whole words into at most 3 rows and shrinks
// to fit. Words are never split. Measurement uses Canvas 2D with the real font.

export type FontMetrics = { ascent: number; descent: number; space: number };
export type PlacedWord = { text: string; x: number; y: number; w: number; row: number };
export type Layout = { size: number; rows: number; words: PlacedWord[]; rowY: number[]; lineH: number; metrics: FontMetrics };

export const MEASURE_PX = 100;
const MAX_ROWS = 3;
// Covers tall Latin capitals, descenders and Devanagari matras above and below the headline.
const METRIC_SAMPLE = "ÁHgjyक्षितिजश्रृंगारप्रेमूँ";

export function fontString(px: number, family: string) {
  return `600 ${px}px ${family}`;
}

export function measureFont(ctx: CanvasRenderingContext2D, family: string): FontMetrics {
  ctx.font = fontString(MEASURE_PX, family);
  const m = ctx.measureText(METRIC_SAMPLE);
  return {
    ascent: m.actualBoundingBoxAscent,
    descent: m.actualBoundingBoxDescent,
    space: ctx.measureText(" ").width,
  };
}

export function measureWord(ctx: CanvasRenderingContext2D, family: string, word: string): number {
  ctx.font = fontString(MEASURE_PX, family);
  const m = ctx.measureText(word);
  return Math.max(m.width, m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
}

/** Marks a word that must start a new row (the part after a " | " in a title). */
export const ROW_BREAK = "\u2063";

let breakBefore: boolean[] = [];

function wrap(widths: number[], spaceW: number, maxW: number): number[][] {
  const rows: number[][] = [];
  let current: number[] = [];
  let used = 0;
  widths.forEach((w, i) => {
    const add = current.length ? spaceW + w : w;
    if (current.length && (breakBefore[i] || used + add > maxW)) {
      rows.push(current);
      current = [i];
      used = w;
    } else {
      current.push(i);
      used += add;
    }
  });
  if (current.length) rows.push(current);
  return rows;
}

/**
 * Finds the largest letter size (world units per MEASURE_PX font) that fits the face.
 * `widths` are word widths measured at MEASURE_PX.
 */
export function layoutWords(
  rawWords: string[],
  widths: number[],
  metrics: FontMetrics,
  faceW: number,
  faceH: number,
): Layout {
  breakBefore = rawWords.map((w) => w.startsWith(ROW_BREAK));
  const words = rawWords.map((w) => w.replace(ROW_BREAK, ""));
  const availW = faceW * 0.92;
  const availH = faceH * 0.84;
  const lineFactor = (metrics.ascent + metrics.descent) * 1.12; // at scale 1
  const maxScale = (availH * 0.56) / (metrics.ascent + metrics.descent);

  const fits = (s: number) => {
    const ws = widths.map((w) => w * s);
    if (Math.max(...ws) > availW) return null;
    const rows = wrap(ws, metrics.space * s, availW);
    if (rows.length > MAX_ROWS || rows.length * lineFactor * s > availH) return null;
    return rows;
  };

  let lo = 0.0005;
  let hi = maxScale;
  let best = fits(hi) ? hi : 0;
  if (!best) {
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
    best = lo;
  }
  const s = best;
  let rows = fits(s) ?? [widths.map((_, i) => i)];
  // Balance the rows: the narrowest wrap width that keeps the same row count.
  if (rows.length > 1) {
    const ws = widths.map((w) => w * s);
    let a = Math.max(...ws);
    let b = availW;
    for (let i = 0; i < 20; i++) {
      const mid = (a + b) / 2;
      if (wrap(ws, metrics.space * s, mid).length <= rows.length) b = mid;
      else a = mid;
    }
    rows = wrap(ws, metrics.space * s, b);
  }
  const lineH = lineFactor * s;
  const top = (rows.length * lineH) / 2;
  const rowY = rows.map((_, r) => top - lineH * (r + 0.5));

  const placed: PlacedWord[] = [];
  rows.forEach((row, r) => {
    const ws = row.map((i) => widths[i] * s);
    const total = ws.reduce((a, b) => a + b, 0) + metrics.space * s * (row.length - 1);
    let x = -total / 2;
    row.forEach((i, k) => {
      placed.push({ text: words[i], x: x + ws[k] / 2, y: rowY[r], w: ws[k], row: r });
      x += ws[k] + metrics.space * s;
    });
  });

  return { size: s, rows: rows.length, words: placed, rowY, lineH, metrics };
}
