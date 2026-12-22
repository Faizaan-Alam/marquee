"use client";

import { useId } from "react";
import CopyButton from "./CopyButton";
import { CloseIcon } from "./icons";

type Props = {
  tags: string[];
  onRemove: (tag: string) => void;
  onRestore: () => void;
  canRestore: boolean;
  onCopyError: () => void;
  onCopied?: () => void;
};

export default function HashtagChips({ tags, onRemove, onRestore, canRestore, onCopyError, onCopied }: Props) {
  const id = useId();
  return (
    <section className="panel" aria-labelledby={`${id}-h`}>
      <div className="panel-head">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h3 id={`${id}-h`} className="panel-title">
            Hashtags
          </h3>
          <p className="truncate text-[12px] text-muted">Click a tag to remove it</p>
        </div>
        <CopyButton
          getText={() => tags.join(" ")}
          label="Copy tags"
          className="btn-quiet btn-sm min-h-11 rounded-full px-4 text-[13px]"
          onCopied={onCopied} onError={onCopyError}
        />
      </div>
      <div className="p-4">
        {tags.length ? (
          <ul className="flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <li key={tag}>
                <button
                  type="button"
                  onClick={() => onRemove(tag)}
                  className="btn btn-quiet btn-sm min-h-11 gap-1.5 rounded-md px-2.5 text-[13px] font-normal"
                  aria-label={`Remove ${tag}`}
                >
                  {tag}
                  <CloseIcon className="opacity-50" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-muted">No tags left.</p>
        )}
        {canRestore && (
          <button type="button" className="btn btn-ghost btn-sm mt-2 min-h-11 px-1 text-[13px] font-normal underline" onClick={onRestore}>
            Bring back removed tags
          </button>
        )}
      </div>
    </section>
  );
}
