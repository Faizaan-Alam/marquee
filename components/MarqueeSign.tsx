"use client";

import { Fragment, useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

export type SignState = "idle" | "loading" | "lit";

type Props = {
  title: string;
  state: SignState;
  isExample: boolean;
  /** Crest lettering, e.g. "Now playing". */
  header: string;
  variant: "song" | "film";
  compact?: boolean;
  /** Off while the 3D sign is drawn on top, so hidden letters don't animate. */
  animate?: boolean;
};

const TOP = 22; // bulbs along top and bottom
const SIDE = 5; // bulbs down each side, corners excluded

type Bulb = { x: number; y: number; g: number };

function buildBulbs(): Bulb[] {
  const bulbs: Bulb[] = [];
  const edge = 2.6; // % inset from the frame edge
  let i = 0;
  for (let n = 0; n < TOP; n++) bulbs.push({ x: edge + (n * (100 - 2 * edge)) / (TOP - 1), y: edge * 1.8, g: i++ % 3 });
  for (let n = 1; n <= SIDE; n++) bulbs.push({ x: 100 - edge, y: (n * 100) / (SIDE + 1), g: i++ % 3 });
  for (let n = TOP - 1; n >= 0; n--) bulbs.push({ x: edge + (n * (100 - 2 * edge)) / (TOP - 1), y: 100 - edge * 1.8, g: i++ % 3 });
  for (let n = SIDE; n >= 1; n--) bulbs.push({ x: edge, y: (n * 100) / (SIDE + 1), g: i++ % 3 });
  return bulbs;
}
const BULBS = buildBulbs();

/**
 * Font size in container units so a title wraps to at most 3 rows and the longest
 * word always fits on one row. Khand averages about 0.46em per character.
 */
function fitSize(title: string): string {
  const chars = Array.from(title).length;
  const longest = Math.max(1, ...title.split(/\s+/).map((w) => Array.from(w).length));
  const byLength = chars <= 16 ? 11 : chars <= 28 ? 9.4 : chars <= 44 ? 8 : chars <= 64 ? 6.6 : 5.4;
  const byWord = 84 / (longest * 0.5);
  const size = Math.min(byLength, byWord);
  return `${size.toFixed(2)}cqi`;
}

export default function MarqueeSign({ title, state, header, variant, compact = false, animate = true }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const prevState = useRef<SignState>(state);

  // New title: letters drop onto the rails, word by word.
  useGSAP(
    () => {
      if (!animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      gsap.fromTo(
        ".mq-word",
        { yPercent: -35, opacity: 0 },
        { yPercent: 0, opacity: 1, duration: 0.34, ease: "back.out(1.6)", stagger: 0.035, overwrite: true },
      );
    },
    { scope: root, dependencies: [title], revertOnUpdate: true },
  );

  // Finished generating: the sign comes up to full brightness.
  useGSAP(
    () => {
      const was = prevState.current;
      prevState.current = state;
      if (!animate || was !== "loading" || state !== "lit") return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      gsap.fromTo(".mq-face", { filter: "brightness(0.7)" }, { filter: "brightness(1)", duration: 0.7, ease: "power2.out", clearProps: "filter" });
      gsap.fromTo(".mq-bulb", { opacity: 0.3 }, { opacity: 1, duration: 0.5, stagger: { each: 0.008, from: "start" }, clearProps: "opacity" });
    },
    { scope: root, dependencies: [state] },
  );

  // " | " separates parts of a title; on the sign each part starts its own row.
  const parts = title.split(/\s*\|\s*/).filter(Boolean);

  return (
    <div ref={root} className={`mq-wrap ${compact ? "mq-compact" : ""}`} data-variant={variant}>
      {/* Crest: part of the sign, so it stays in the flat version too. */}
      <span className="mq-crest" aria-hidden="true">
        {header}
      </span>
      <div className="mq" data-state={state}>
        <div className="mq-bulbs" aria-hidden="true">
          {BULBS.map((b, i) => (
            <span
              key={i}
              className="mq-bulb"
              style={{ left: `${b.x}%`, top: `${b.y}%`, ["--g" as string]: b.g }}
            />
          ))}
        </div>
        <div className="mq-face">
          <p className="mq-text" style={{ ["--fs" as string]: fitSize(title) }} aria-live="polite">
            <span aria-hidden="true">
            {parts.map((part, p) => (
              <Fragment key={`${title}-${p}`}>
                {p > 0 && <br />}
                {part
                  .split(/\s+/)
                  .filter(Boolean)
                  .map((w, i) => (
                    <Fragment key={i}>
                      {i > 0 && " "}
                      <span className="mq-word">{w}</span>
                    </Fragment>
                  ))}
              </Fragment>
            ))}
            </span>
            <span className="sr-only">{title}</span>
          </p>
        </div>
      </div>
    </div>
  );
}
