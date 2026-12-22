"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { THEMES, THEME_STORAGE_KEY, isThemeId, type ThemeId } from "@/lib/theme";
import { CheckIcon } from "./icons";

// The <head> script sets data-theme before paint; this reads it back from the DOM.
function subscribe(onChange: () => void) {
  const obs = new MutationObserver(onChange);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => obs.disconnect();
}
const getTheme = (): ThemeId | null => {
  const t = document.documentElement.getAttribute("data-theme");
  return isThemeId(t) ? t : null;
};

/** Mini sign in the theme's own colours: each swatch sets data-theme on itself. */
function Swatch({ id }: { id: ThemeId }) {
  return (
    <span data-theme={id} className="inline-grid size-7 shrink-0 place-items-center rounded bg-[var(--mq-frame)]" aria-hidden="true">
      <span className="h-3 w-4.5 rounded-[2px] bg-[var(--mq-face)]" />
    </span>
  );
}

export default function ThemeMenu() {
  const current = useSyncExternalStore(subscribe, getTheme, () => null);
  const details = useRef<HTMLDetailsElement>(null);

  // <details> stays open on outside clicks; close it like a normal menu.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const el = details.current;
      if (el?.open && !el.contains(e.target as Node)) el.removeAttribute("open");
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, []);

  function choose(id: ThemeId) {
    document.documentElement.setAttribute("data-theme", id);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, id);
    } catch {
      // Private mode: the choice lasts for this visit only.
    }
    details.current?.removeAttribute("open");
    details.current?.querySelector("summary")?.focus();
  }

  const label = THEMES.find((t) => t.id === current)?.name ?? "Theme";

  return (
    <details
      ref={details}
      className="dropdown dropdown-end"
      onKeyDown={(e) => {
        if (e.key === "Escape" && details.current?.open) {
          details.current.removeAttribute("open");
          details.current.querySelector("summary")?.focus();
        }
      }}
    >
      <summary className="btn btn-quiet min-h-11 gap-2 rounded-full px-3 text-[13px] font-medium" aria-label={`Theme: ${label}`}>
        {current && <Swatch id={current} />}
        <span>{label}</span>
      </summary>
      <ul className="dropdown-content menu z-30 mt-2 w-60 rounded-box border border-line bg-base-200 p-1.5">
        {THEMES.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => choose(t.id)}
              aria-current={current === t.id ? "true" : undefined}
              className="min-h-11 gap-3"
            >
              <Swatch id={t.id} />
              <span className="flex flex-1 flex-col items-start leading-tight">
                <span className="font-medium">{t.name}</span>
                <span className="text-xs opacity-80">{t.note}</span>
              </span>
              {current === t.id && <CheckIcon />}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
