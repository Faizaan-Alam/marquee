"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon, CopyIcon } from "./icons";

type Props = {
  getText: () => string;
  label?: string;
  /** Accessible name when the button shows only an icon. */
  srLabel?: string;
  iconOnly?: boolean;
  className?: string;
  onError?: () => void;
  /** Called after a successful copy, e.g. to show a toast. */
  onCopied?: () => void;
};

export default function CopyButton({ getText, label = "Copy", srLabel, iconOnly, className = "", onError, onCopied }: Props) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(getText());
      setCopied(true);
      onCopied?.();
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      onError?.();
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      className={`btn ${className}`}
      aria-label={iconOnly ? (copied ? "Copied" : srLabel ?? label) : undefined}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
      {!iconOnly && <span>{copied ? "Copied" : label}</span>}
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied" : ""}
      </span>
    </button>
  );
}
