"use client";

import { useEffect } from "react";

type Props = { message: string | null; onDone: () => void };

export default function Toast({ message, onDone }: Props) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onDone, 4500);
    return () => clearTimeout(t);
  }, [message, onDone]);

  return (
    <div className="toast toast-center z-50" role="status" aria-live="polite">
      {message && (
        <div className="alert border border-line bg-neutral text-neutral-content shadow-none">
          <span>{message}</span>
          <button type="button" className="btn btn-ghost btn-sm min-h-11 text-neutral-content underline" onClick={onDone}>
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
