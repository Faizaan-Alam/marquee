"use client";

import { useEffect, useRef, useState } from "react";
import MarqueeSign, { type SignState } from "./MarqueeSign";
import type { FallbackReason, SignEngine } from "@/lib/marquee3d/engine";

type Props = { title: string; state: SignState; isExample: boolean; variant: "song" | "film"; compact?: boolean };

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * The flat HTML sign always renders: it sets the layout box, carries the real text for
 * screen readers, and is the fallback. When the browser can handle it, the 3D sign
 * loads after the page is idle and draws over the same box.
 */
export default function SignStage({ title, state, isExample, variant, compact = false }: Props) {
  const header = isExample ? "Example" : variant === "song" ? "Now playing" : "Now showing";
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<SignEngine | null>(null);
  const latest = useRef({ title, state, header, variant });
  const [mode, setMode] = useState<"flat" | "3d">("flat");
  const [fallbackReason, setFallbackReason] = useState<FallbackReason | null>(null);

  useEffect(() => {
    latest.current = { title, state, header, variant };
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduce.matches || !webglAvailable()) return;

    let cancelled = false;
    const fallback = (reason: FallbackReason) => {
      engineRef.current?.dispose();
      engineRef.current = null;
      if (!cancelled) {
        setMode("flat");
        setFallbackReason(reason);
      }
    };

    const start = async () => {
      try {
        // Family name as next/font registered it, read from the flat sign.
        const family = getComputedStyle(host.parentElement!.querySelector(".mq-text")!).fontFamily;
        // Load only the real face: the generated "Fallback" face can reject on systems
        // without its local() font, which would fail the whole stack.
        const primary = family.split(",")[0].trim();
        await Promise.allSettled([
          document.fonts.load(`600 64px ${primary}`, "Marquee"),
          document.fonts.load(`600 64px ${primary}`, "क्षितिज"),
        ]);
        if (!document.fonts.check(`600 64px ${primary}`, "क्षितिज")) throw new Error("font not ready");
        const { SignEngine } = await import("@/lib/marquee3d/engine");
        if (cancelled) return;
        const engine = new SignEngine(host, family);
        engine.onFallback = fallback;
        engine.setVariant(latest.current.variant);
        engine.setHeader(latest.current.header);
        engine.setTitle(latest.current.title, false);
        engine.setState(latest.current.state);
        engineRef.current = engine;
        // Development only: lets checks inspect the sign. Stripped from production builds.
        if (process.env.NODE_ENV === "development") (window as unknown as { __sign?: SignEngine }).__sign = engine;
        setMode("3d");
      } catch {
        fallback("error");
      }
    };

    const idle = window.requestIdleCallback
      ? window.requestIdleCallback(() => void start(), { timeout: 2500 })
      : window.setTimeout(() => void start(), 1200);
    const onReduce = () => reduce.matches && fallback("reduced-motion");
    reduce.addEventListener("change", onReduce);

    return () => {
      cancelled = true;
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle as number);
      else clearTimeout(idle);
      reduce.removeEventListener("change", onReduce);
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setTitle(title);
  }, [title]);

  useEffect(() => {
    engineRef.current?.setState(state);
  }, [state]);

  useEffect(() => {
    engineRef.current?.setVariant(variant);
    engineRef.current?.setHeader(header);
  }, [header, variant, mode]);

  return (
    <div className="relative" data-sign-mode={mode} data-sign-fallback={fallbackReason ?? undefined}>
      <div className={mode === "3d" ? "opacity-0" : undefined}>
        <MarqueeSign title={title} state={state} isExample={isExample} header={header} variant={variant} compact={compact} animate={mode === "flat"} />
      </div>
      <div ref={hostRef} className={`absolute inset-0 ${mode === "3d" ? "" : "pointer-events-none"}`} aria-hidden="true" />
    </div>
  );
}
