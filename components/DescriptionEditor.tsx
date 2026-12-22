"use client";

import { useId } from "react";
import { charCount } from "@/lib/text";
import CopyButton from "./CopyButton";

type Props = { value: string; onChange: (v: string) => void; onCopyError: () => void; onCopied?: () => void };

const YT_DESCRIPTION_MAX = 5000;

export default function DescriptionEditor({ value, onChange, onCopyError, onCopied }: Props) {
  const id = useId();
  const count = charCount(value);
  return (
    <section className="panel" aria-labelledby={`${id}-h`}>
      <div className="panel-head">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h3 id={`${id}-h`} className="panel-title">
            Description
          </h3>
          <p className="truncate text-[12px] text-muted">{'The first two lines show before "more"'}</p>
        </div>
        <CopyButton getText={() => value} className="btn-quiet btn-sm min-h-11 rounded-full px-4 text-[13px]" onCopied={onCopied} onError={onCopyError} />
      </div>
      <label htmlFor={id} className="sr-only">
        Description, editable
      </label>
      <textarea
        id={id}
        className="block min-h-80 w-full resize-y bg-transparent px-4 py-3.5 text-[14px] leading-relaxed outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-secondary"
        value={value}
        maxLength={YT_DESCRIPTION_MAX}
        onChange={(e) => onChange(e.target.value)}
        spellCheck
      />
      <p className="border-t border-line px-4 py-2 text-right text-[12px] text-muted tabular-nums">
        {count} / {YT_DESCRIPTION_MAX}
      </p>
    </section>
  );
}
