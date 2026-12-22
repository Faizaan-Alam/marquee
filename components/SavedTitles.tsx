"use client";

import { useState } from "react";
import CopyButton from "./CopyButton";
import { TrashIcon } from "./icons";

type Props = {
  titles: string[];
  onRemove: (title: string) => void;
  onCopied: () => void;
  onCopyError: () => void;
};

/** Titles the user starred. Kept in this browser only; removing one asks first. */
export default function SavedTitles({ titles, onRemove, onCopied, onCopyError }: Props) {
  const [confirming, setConfirming] = useState<string | null>(null);

  return (
    <section className="panel" aria-labelledby="saved-h">
      <div className="panel-head">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h3 id="saved-h" className="panel-title">
            Saved titles
          </h3>
          <p className="truncate text-[13px] text-muted">Kept in this browser</p>
        </div>
        <span className="text-[13px] text-muted tabular-nums">{titles.length}</span>
      </div>
      {titles.length === 0 ? (
        <p className="px-5 py-4 text-[14px] text-muted">Star a title to keep it here while you try other briefs.</p>
      ) : (
        <ul className="flex flex-col gap-1 p-3">
          {titles.map((title) => (
            <li key={title} className="flex flex-wrap items-center gap-x-1 rounded-lg px-2 hover:bg-base-100 sm:flex-nowrap">
              <span className="min-w-0 flex-1 basis-full py-2.5 pl-1 text-[15px] leading-snug break-words sm:basis-auto">{title}</span>
              <div className="ml-auto flex shrink-0 items-center">
                {confirming === title ? (
                  <>
                    <span className="mr-1 text-[13px] text-muted">Remove?</span>
                    <button
                      type="button"
                      className="btn btn-sm min-h-11 rounded-full border-error/50 bg-error/10 px-3 text-[13px] text-error"
                      onClick={() => {
                        onRemove(title);
                        setConfirming(null);
                      }}
                    >
                      Remove
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm min-h-11 px-3 text-[13px]" onClick={() => setConfirming(null)}>
                      Keep
                    </button>
                  </>
                ) : (
                  <>
                    <div className="tooltip tooltip-top" data-tip="Copy">
                      <CopyButton
                        getText={() => title}
                        iconOnly
                        srLabel="Copy saved title"
                        className="btn-ghost btn-square btn-sm min-h-11 min-w-11"
                        onCopied={onCopied}
                        onError={onCopyError}
                      />
                    </div>
                    <div className="tooltip tooltip-top" data-tip="Remove">
                      <button
                        type="button"
                        className="btn btn-ghost btn-square btn-sm min-h-11 min-w-11"
                        aria-label={`Remove saved title: ${title}`}
                        onClick={() => setConfirming(title)}
                      >
                        <TrashIcon />
                      </button>
                    </div>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
