"use client";

import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { EXAMPLE_TOPICS } from "@/lib/example";
import { ARTIST_MAX, TOPIC_MAX, type CleanInput, type ContentType, type Language, type Mood } from "@/lib/schema";
import { charCount } from "@/lib/text";
import { FilmIcon, MusicIcon } from "./icons";

type Props = {
  value: CleanInput;
  onChange: (next: CleanInput) => void;
  onSubmit: () => void;
  onClear: () => void;
  loading: boolean;
  slow: boolean;
  error: string | null;
};

const TYPES: { value: ContentType; label: string; icon: ReactNode }[] = [
  { value: "song", label: "Song", icon: <MusicIcon /> },
  { value: "short_film", label: "Short film", icon: <FilmIcon /> },
];

const LANGS: { value: Language; label: string; name: string }[] = [
  { value: "en", label: "English", name: "English" },
  { value: "hi", label: "हिन्दी", name: "Hindi, Devanagari script" },
  { value: "hinglish", label: "Hinglish", name: "Hinglish, Roman script" },
];

const MOOD_LIST: { value: Mood; label: string }[] = [
  { value: "romantic", label: "Romantic" },
  { value: "melancholic", label: "Melancholic" },
  { value: "epic", label: "Epic" },
  { value: "dark", label: "Dark" },
  { value: "uplifting", label: "Uplifting" },
  { value: "playful", label: "Playful" },
];

/** Radio group drawn as buttons: real radios underneath, so arrow keys and screen readers work. */
function Choice<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
  columns,
}: {
  legend: string;
  name: string;
  options: { value: T; label: string; name?: string; icon?: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  columns: 2 | 3;
}) {
  return (
    <fieldset>
      <legend className="field-label">{legend}</legend>
      <div className={`grid gap-2 ${columns === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
        {options.map((o) => (
          <label
            key={o.value}
            className={`btn btn-choice min-h-11 gap-2 px-2 text-[14px] ${value === o.value ? "is-checked" : ""}`}
            title={o.name}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            {o.icon}
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default function InputPanel({ value, onChange, onSubmit, onClear, loading, slow, error }: Props) {
  const id = useId();
  const [tried, setTried] = useState(false);
  const topicCount = charCount(value.topic);
  const empty = value.topic.trim().length === 0;
  const nearLimit = topicCount > TOPIC_MAX * 0.9;
  const set = <K extends keyof CleanInput>(key: K, v: CleanInput[K]) => onChange({ ...value, [key]: v });
  const showEmptyError = tried && empty;
  const canClear = !empty || value.artist.length > 0;

  function submit() {
    setTried(true);
    if (!loading && !empty) onSubmit();
  }

  function onKeyDown(e: KeyboardEvent<HTMLFormElement>) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      submit();
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onKeyDown={onKeyDown}
      className="panel flex flex-col"
      aria-describedby={`${id}-shortcut`}
      noValidate
    >
      <div className="panel-head">
        <h2 className="panel-title">Brief</h2>
        <button
          type="button"
          className="btn btn-ghost btn-sm min-h-11 px-3 text-[13px] font-medium text-muted hover:text-base-content"
          onClick={() => {
            setTried(false);
            onClear();
          }}
          disabled={!canClear || loading}
        >
          Clear
        </button>
      </div>

      <div className="flex flex-col gap-5 p-5">
        <Choice legend="Type" name={`${id}-type`} options={TYPES} value={value.type} onChange={(v) => set("type", v)} columns={2} />

        <div>
          <label htmlFor={`${id}-topic`} className="field-label">
            What’s it about?
          </label>
          <textarea
            id={`${id}-topic`}
            className="textarea field w-full min-h-28 resize-y text-[15px] leading-relaxed"
            placeholder={
              value.type === "song"
                ? "Describe the song in a sentence or two. For example: two friends meet on an old rooftop the night before one of them moves away."
                : "Describe the film in a sentence or two. For example: an old projectionist runs the last show at a cinema that closes tomorrow."
            }
            value={value.topic}
            maxLength={TOPIC_MAX}
            required
            aria-invalid={showEmptyError || undefined}
            aria-describedby={`${id}-topic-meta${showEmptyError ? ` ${id}-topic-err` : ""}`}
            onChange={(e) => set("topic", e.target.value)}
          />
          {/* Limit made visible: a thin meter plus the count. */}
          <div id={`${id}-topic-meta`} className="mt-2 flex items-center gap-3">
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--line)]" aria-hidden="true">
              <div
                className={`h-full rounded-full transition-[width] ${nearLimit ? "bg-warning" : "bg-[var(--sel-border)]"}`}
                style={{ width: `${Math.min(100, (topicCount / TOPIC_MAX) * 100)}%` }}
              />
            </div>
            <span className={`text-[12px] tabular-nums ${nearLimit ? "text-warning" : "text-muted"}`}>
              {topicCount} / {TOPIC_MAX}
            </span>
          </div>
          {showEmptyError && (
            <p id={`${id}-topic-err`} className="mt-1.5 text-[13px] text-error" role="alert">
              Add a sentence or two about the {value.type === "song" ? "song" : "film"} to generate titles.
            </p>
          )}

          <div className="mt-3">
            <p className="mb-1.5 text-[12px] text-muted">Or start from an example</p>
            {/* One row; scrolls sideways on narrow screens instead of wrapping unevenly. */}
            <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
              {EXAMPLE_TOPICS.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  className="btn btn-quiet btn-sm min-h-11 shrink-0 rounded-full px-3 text-[13px] font-medium whitespace-nowrap"
                  onClick={() => {
                    setTried(false);
                    // Fill topic, type, language and mood; keep any artist the user typed.
                    onChange({ topic: ex.topic, type: ex.type, language: ex.language, mood: ex.mood, artist: value.artist });
                  }}
                >
                  {ex.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <Choice legend="Language" name={`${id}-lang`} options={LANGS} value={value.language} onChange={(v) => set("language", v)} columns={3} />
        <Choice legend="Mood" name={`${id}-mood`} options={MOOD_LIST} value={value.mood} onChange={(v) => set("mood", v)} columns={3} />

        <div>
          <div className="flex items-baseline justify-between">
            <label htmlFor={`${id}-artist`} className="field-label">
              Artist or studio name
            </label>
            <span className="text-[12px] text-muted">Optional</span>
          </div>
          <input
            id={`${id}-artist`}
            className="input field w-full min-h-11 text-[15px]"
            placeholder={value.type === "song" ? "For example: Lantern Records" : "For example: Lantern Films"}
            value={value.artist}
            maxLength={ARTIST_MAX}
            autoComplete="off"
            aria-describedby={`${id}-artist-help`}
            onChange={(e) => set("artist", e.target.value)}
          />
          <p id={`${id}-artist-help`} className="mt-1.5 text-[12px] text-muted">
            Used in titles and the credits. Leave it empty to get placeholders.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-2.5 border-t border-line p-5">
        <button type="submit" className="btn btn-primary w-full min-h-12 text-[15px] font-semibold" disabled={loading || empty}>
          {loading && <span className="loading loading-spinner loading-sm" aria-hidden="true" />}
          {loading ? "Generating titles" : "Generate titles"}
        </button>
        <p id={`${id}-shortcut`} className="text-center text-[12px] text-muted">
          <kbd className="kbd kbd-xs">Ctrl</kbd> + <kbd className="kbd kbd-xs">Enter</kbd> also generates (⌘ on Mac)
        </p>
        <div aria-live="polite">
          {loading && slow && <p className="text-center text-[13px] text-muted">Still working. This can take up to 20 seconds.</p>}
        </div>
        {error && (
          <div role="alert" className="rounded-lg border border-error/40 bg-error/10 p-3.5 text-[14px]">
            <p className="font-medium">{error}</p>
            <p className="mt-1 text-[13px] text-muted">Your brief is still here.</p>
            <button type="submit" className="btn btn-quiet btn-sm mt-3 min-h-11 rounded-full px-4" disabled={loading}>
              Try again
            </button>
          </div>
        )}
      </div>
    </form>
  );
}
