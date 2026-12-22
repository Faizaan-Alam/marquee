"use client";

import { useEffect, useRef, useState } from "react";
import { GROUPS, TITLE_HARD_MAX, type GenerateResult, type TitleGroup } from "@/lib/schema";
import { charCount, lengthLevel } from "@/lib/text";
import CopyButton from "./CopyButton";
import { CheckIcon, CloseIcon, PencilIcon, RefreshIcon, StarIcon } from "./icons";

export type Selection = { group: TitleGroup; index: number };

type Props = {
  titles: GenerateResult["titles"];
  selected: Selection;
  onSelect: (s: Selection) => void;
  onRegenerate: (s: Selection) => void;
  onEdit: (s: Selection, title: string) => void;
  saved: Set<string>;
  onToggleSave: (title: string) => void;
  regenerating: Set<string>;
  busy: boolean;
  onCopied: () => void;
  onCopyError: () => void;
};

const GROUP_COPY: Record<TitleGroup, { name: string; note: string }> = {
  searchable: { name: "Searchable", note: "Words people type into search" },
  emotional: { name: "Emotional", note: "Leads with the feeling" },
  curiosity: { name: "Curiosity", note: "Leaves a question open" },
};

export const keyOf = (s: Selection) => `${s.group}:${s.index}`;

function LengthMeta({ count }: { count: number }) {
  const level = lengthLevel(count);
  const tone = level === "over" ? "text-error" : level === "long" ? "text-warning" : "text-muted";
  const note = level === "over" ? "Too long" : level === "long" ? "May be cut off" : null;
  return (
    <span className={`flex shrink-0 items-center gap-1.5 text-[11px] tabular-nums ${tone}`}>
      {note && <span className="hidden sm:inline">{note}</span>}
      <span>
        {count}
        <span className="sr-only"> characters{note ? `, ${note.toLowerCase()}` : ""}</span>
      </span>
    </span>
  );
}

/** Icon button with a visible tooltip and the same text as its accessible name. */
function IconAction({
  label,
  onClick,
  disabled,
  pressed,
  side = "top",
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
  side?: "top" | "left";
  children: React.ReactNode;
}) {
  return (
    <div className={`tooltip ${side === "left" ? "tooltip-left" : "tooltip-top"}`} data-tip={label}>
      <button
        type="button"
        className={`btn btn-ghost btn-square btn-sm min-h-11 min-w-11 ${pressed ? "text-[var(--sel)]" : ""}`}
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        aria-pressed={pressed}
      >
        {children}
      </button>
    </div>
  );
}

function EditRow({ initial, onSave, onCancel }: { initial: string; onSave: (v: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const trimmed = value.trim();
  const valid = trimmed.length > 0 && charCount(trimmed) <= TITLE_HARD_MAX;
  return (
    <div className="flex flex-1 items-center gap-1 py-1.5 pl-2">
      <label className="sr-only" htmlFor="edit-title">
        Edit title
      </label>
      <input
        id="edit-title"
        ref={ref}
        className="input field min-h-11 min-w-0 flex-1 text-[15px]"
        value={value}
        maxLength={TITLE_HARD_MAX}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && valid) onSave(trimmed);
          if (e.key === "Escape") onCancel();
        }}
      />
      <LengthMeta count={charCount(value)} />
      <IconAction label="Save edit" onClick={() => valid && onSave(trimmed)} disabled={!valid}>
        <CheckIcon />
      </IconAction>
      <IconAction label="Cancel edit" onClick={onCancel}>
        <CloseIcon />
      </IconAction>
    </div>
  );
}

export default function TitleBoard({
  titles,
  selected,
  onSelect,
  onRegenerate,
  onEdit,
  saved,
  onToggleSave,
  regenerating,
  busy,
  onCopied,
  onCopyError,
}: Props) {
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-2 py-2">
      {GROUPS.map((group) => (
        <section key={group} aria-labelledby={`group-${group}`}>
          <div className="flex items-baseline gap-2.5 px-5 pt-3 pb-2">
            <h3 id={`group-${group}`} className="text-[14px] font-semibold">
              {GROUP_COPY[group].name}
            </h3>
            <p className="text-[13px] text-muted">{GROUP_COPY[group].note}</p>
          </div>
          <ul className="flex flex-col gap-1 px-3">
            {titles[group].map((title, index) => {
              const sel = { group, index };
              const key = keyOf(sel);
              const isSelected = selected.group === group && selected.index === index;
              const isRegen = regenerating.has(key);
              const isSaved = saved.has(title);
              return (
                <li
                  key={index}
                  className={`group relative flex flex-wrap items-center gap-x-1 rounded-lg border transition-colors sm:flex-nowrap ${
                    isSelected
                      ? "border-[var(--sel-border)] bg-[var(--sel-bg)]"
                      : "border-transparent hover:border-line hover:bg-base-100"
                  }`}
                >
                  {editing === key ? (
                    <EditRow
                      initial={title}
                      onCancel={() => setEditing(null)}
                      onSave={(v) => {
                        onEdit(sel, v);
                        setEditing(null);
                      }}
                    />
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onSelect(sel)}
                        aria-pressed={isSelected}
                        disabled={isRegen}
                        className="flex min-h-11 min-w-0 flex-1 basis-full items-center justify-between gap-3 rounded-lg py-2.5 pr-3 pl-3 text-left disabled:opacity-50 sm:basis-auto sm:pr-1"
                      >
                        <span
                          className={`min-w-0 text-[15px] leading-snug break-words ${isSelected ? "font-semibold text-[var(--sel)]" : ""}`}
                        >
                          {title}
                        </span>
                        <LengthMeta count={charCount(title)} />
                      </button>
                      <div className="ml-auto flex shrink-0 items-center pr-1 max-sm:-mt-2">
                        <div className="tooltip tooltip-top" data-tip="Copy">
                          <CopyButton
                            getText={() => title}
                            iconOnly
                            srLabel="Copy title"
                            className="btn-ghost btn-square btn-sm min-h-11 min-w-11"
                            onCopied={onCopied}
                            onError={onCopyError}
                          />
                        </div>
                        <IconAction label="Edit" onClick={() => setEditing(key)} disabled={isRegen}>
                          <PencilIcon />
                        </IconAction>
                        <IconAction label={isSaved ? "Remove from saved" : "Save"} onClick={() => onToggleSave(title)} pressed={isSaved}>
                          <StarIcon filled={isSaved} />
                        </IconAction>
                        <IconAction label="Regenerate this title" side="left" onClick={() => onRegenerate(sel)} disabled={isRegen || busy}>
                          {isRegen ? <span className="loading loading-spinner loading-xs" /> : <RefreshIcon />}
                        </IconAction>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
