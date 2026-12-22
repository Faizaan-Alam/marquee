"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RequestFailed, requestPackage, requestTitle } from "@/lib/api-client";
import { EXAMPLE_INPUT, EXAMPLE_RESULT } from "@/lib/example";
import type { CleanInput, GenerateResult } from "@/lib/schema";
import { buildCopyAll } from "@/lib/text";
import CopyButton from "./CopyButton";
import DescriptionEditor from "./DescriptionEditor";
import HashtagChips from "./HashtagChips";
import InputPanel from "./InputPanel";
import Logo from "./Logo";
import { type SignState } from "./MarqueeSign";
import PreviewCards from "./PreviewCards";
import SavedTitles from "./SavedTitles";
import SignStage from "./SignStage";
import ThemeMenu from "./ThemeMenu";
import TitleBoard, { keyOf, type Selection } from "./TitleBoard";
import Toast from "./Toast";

type Result = { data: GenerateResult; input: CleanInput; source: "example" | "generated" };

const EMPTY_FORM: CleanInput = { topic: "", type: "song", language: "en", mood: "romantic", artist: "" };
const SLOW_AFTER_MS = 8000;
const FIRST: Selection = { group: "searchable", index: 0 };
const SAVED_KEY = "marquee-saved";

const LANGUAGE_NAME: Record<CleanInput["language"], string> = { en: "English", hi: "Hindi", hinglish: "Hinglish" };
const TYPE_NAME: Record<CleanInput["type"], string> = { song: "Song", short_film: "Short film" };

function loadSaved(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVED_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((t): t is string => typeof t === "string").slice(0, 50) : [];
  } catch {
    return [];
  }
}

export default function Studio() {
  // The form starts with the example's own brief, so the example output always matches it.
  const [form, setForm] = useState<CleanInput>(EXAMPLE_INPUT);
  const [result, setResult] = useState<Result>({ data: EXAMPLE_RESULT, input: EXAMPLE_INPUT, source: "example" });
  const [selected, setSelected] = useState<Selection>(FIRST);
  const [description, setDescription] = useState(EXAMPLE_RESULT.description);
  const [tags, setTags] = useState(EXAMPLE_RESULT.hashtags);
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signState, setSignState] = useState<SignState>("idle");
  const [regenerating, setRegenerating] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  useEffect(() => () => abortRef.current?.abort(), []);
  // Saved titles live in this browser only. Read after mount so server and client HTML match.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSaved(loadSaved());
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify(saved));
    } catch {
      // Private mode: saved titles last for this visit only.
    }
  }, [saved]);

  const showToast = useCallback((msg: string) => setToast(msg), []);
  // Stable, so the toast's auto-hide timer isn't restarted by every render.
  const hideToast = useCallback(() => setToast(null), []);
  const copied = useCallback(() => showToast("Copied"), [showToast]);
  const copyFailed = useCallback(() => showToast("Couldn't copy. Select the text and copy it by hand."), [showToast]);

  const selectedTitle = result.data.titles[selected.group][selected.index];

  async function generate() {
    if (!form.topic.trim() || loading) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    setSlow(false);
    setSignState("loading");
    const slowTimer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    try {
      const data = await requestPackage(form, controller.signal);
      setResult({ data, input: { ...form }, source: "generated" });
      setSelected(FIRST);
      setDescription(data.description);
      setTags(data.hashtags);
      setSignState("lit");
      showToast("Titles ready");
      // On one-column layouts, bring the new results into view.
      if (window.matchMedia("(max-width: 1023px)").matches) {
        resultsRef.current?.scrollIntoView({
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
          block: "start",
        });
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      const message = err instanceof RequestFailed ? err.message : "Something went wrong. Try again.";
      setError(message);
      showToast(message);
      setSignState("idle");
    } finally {
      clearTimeout(slowTimer);
      if (abortRef.current === controller) {
        setLoading(false);
        setSlow(false);
      }
    }
  }

  async function regenerate(sel: Selection) {
    const key = keyOf(sel);
    if (regenerating.has(key)) return;
    setRegenerating((s) => new Set(s).add(key));
    const snapshot = result;
    const existing = [...snapshot.data.titles.searchable, ...snapshot.data.titles.emotional, ...snapshot.data.titles.curiosity];
    try {
      const title = await requestTitle(snapshot.input, sel.group, existing);
      setResult((prev) => {
        // Ignore if a new full generation replaced these titles meanwhile.
        if (prev.input !== snapshot.input) return prev;
        const group = [...prev.data.titles[sel.group]];
        group[sel.index] = title;
        return { ...prev, data: { ...prev.data, titles: { ...prev.data.titles, [sel.group]: group } } };
      });
      showToast("New title written");
    } catch (err) {
      showToast(err instanceof RequestFailed ? err.message : "Couldn't write a new title. Try again.");
    } finally {
      setRegenerating((s) => {
        const next = new Set(s);
        next.delete(key);
        return next;
      });
    }
  }

  function editTitle(sel: Selection, title: string) {
    setResult((prev) => {
      const group = [...prev.data.titles[sel.group]];
      group[sel.index] = title;
      return { ...prev, data: { ...prev.data, titles: { ...prev.data.titles, [sel.group]: group } } };
    });
    showToast("Title updated");
  }

  function toggleSave(title: string) {
    setSaved((all) => (all.includes(title) ? all.filter((t) => t !== title) : [title, ...all].slice(0, 50)));
  }

  const channel = result.input.artist || form.artist || "Your channel";
  const removedCount = result.data.hashtags.filter((t) => !tags.includes(t)).length;
  const compactSign = result.source === "generated";
  const variant = result.input.type === "song" ? "song" : "film";
  const topicLine = result.input.topic.length > 90 ? `${result.input.topic.slice(0, 88).trim()}…` : result.input.topic;

  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-base-100">
        <div className="mx-auto flex h-16 w-full max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Logo />
            <div className="flex min-w-0 items-baseline gap-3">
              <h1 className="text-[18px] leading-none font-bold tracking-tight">Marquee</h1>
              <p className="hidden truncate text-[13px] leading-none text-muted sm:block">YouTube packaging for songs and short films</p>
            </div>
          </div>
          <ThemeMenu />
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1280px] px-4 pt-6 pb-16 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[372px_minmax(0,1fr)]">
          {/* Brief first on every layout. On desktop it stays in view and scrolls on its own if the window is short. */}
          <aside className="thin-scroll lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto lg:rounded-[12px]">
            <InputPanel
              value={form}
              onChange={setForm}
              onSubmit={generate}
              onClear={() => {
                setForm(EMPTY_FORM);
                setError(null);
              }}
              loading={loading}
              slow={slow}
              error={error}
            />
          </aside>

          <div ref={resultsRef} className="grid min-w-0 scroll-mt-4 grid-cols-1 gap-6">
            <div className={`z-20 bg-base-100 ${compactSign ? "max-lg:sticky max-lg:top-0 max-lg:-mx-4 max-lg:px-4 max-lg:py-2" : ""}`}>
              <div className="mb-2 flex items-center justify-between gap-3 max-lg:hidden">
                <p className="text-[13px] font-medium text-muted">Sign preview</p>
                <p className="text-[12px] text-muted">{loading ? "Generating…" : variant === "song" ? "Song style" : "Film style"}</p>
              </div>
              <div className="stage">
                <SignStage
                  title={selectedTitle}
                  state={signState}
                  isExample={result.source === "example"}
                  variant={variant}
                  compact={compactSign}
                />
              </div>
            </div>

            <section className={`panel transition-opacity ${loading ? "opacity-60" : ""}`} aria-labelledby="titles-heading" aria-busy={loading}>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
                <div className="min-w-0 flex-1 basis-full sm:basis-auto">
                  <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                    {result.source === "example" && (
                      <span className="badge badge-sm border-[var(--sel-border)] bg-[var(--sel-bg)] font-semibold text-[var(--sel)]">Example</span>
                    )}
                    <span className="badge badge-sm border-line bg-base-100 text-muted">{TYPE_NAME[result.input.type]}</span>
                    <span className="badge badge-sm border-line bg-base-100 text-muted">{LANGUAGE_NAME[result.input.language]}</span>
                    <span className="badge badge-sm border-line bg-base-100 text-muted capitalize">{result.input.mood}</span>
                  </div>
                  <h2 id="titles-heading" className="text-[17px] leading-snug sm:text-[20px]">
                    Titles for “{topicLine}”
                  </h2>
                  <p className="mt-1 text-[13px] text-muted">
                    {result.source === "example"
                      ? "A finished example. Change the brief and generate to replace it."
                      : "Pick a title to put it on the sign and in the previews."}
                  </p>
                </div>
                <CopyButton
                  getText={() => buildCopyAll(selectedTitle, description, tags)}
                  label="Copy all"
                  className="btn-quiet btn-sm min-h-11 rounded-full px-4 text-[13px]"
                  onCopied={copied}
                  onError={copyFailed}
                />
              </div>
              <TitleBoard
                titles={result.data.titles}
                selected={selected}
                onSelect={setSelected}
                onRegenerate={regenerate}
                onEdit={editTitle}
                saved={new Set(saved)}
                onToggleSave={toggleSave}
                regenerating={regenerating}
                busy={loading}
                onCopied={copied}
                onCopyError={copyFailed}
              />
            </section>

            <PreviewCards title={selectedTitle} channel={channel} />

            <DescriptionEditor value={description} onChange={setDescription} onCopied={copied} onCopyError={copyFailed} />

            <HashtagChips
              tags={tags}
              onRemove={(t) => setTags((all) => all.filter((x) => x !== t))}
              onRestore={() => setTags(result.data.hashtags)}
              canRestore={removedCount > 0}
              onCopied={copied}
              onCopyError={copyFailed}
            />

            <SavedTitles titles={saved} onRemove={(t) => setSaved((all) => all.filter((x) => x !== t))} onCopied={copied} onCopyError={copyFailed} />
          </div>
        </div>
      </main>

      <Toast message={toast} onDone={hideToast} />
    </div>
  );
}
