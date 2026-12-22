// Neutral video cards at phone and desktop sizes, so truncation is visible.
// Deliberately unbranded: no platform logo, colours or real view counts.

type Props = { title: string; channel: string };

function Thumb({ className = "" }: { className?: string }) {
  return (
    <div className={`relative aspect-video overflow-hidden rounded-md bg-base-300 ${className}`} aria-hidden="true">
      {/* A dim frame-within-frame: reads as a video still without inventing an image. */}
      <div className="absolute inset-[14%_22%_24%] rounded-[2px] border border-line" />
      <span className="absolute right-1.5 bottom-1.5 rounded-[3px] bg-base-100/90 px-1 text-[11px] leading-4 font-medium tabular-nums">
        3:42
      </span>
    </div>
  );
}

function Avatar() {
  return <div className="size-9 shrink-0 rounded-full bg-neutral" aria-hidden="true" />;
}

export default function PreviewCards({ title, channel }: Props) {
  return (
    <section className="panel" aria-labelledby="preview-h">
      <div className="panel-head">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h3 id="preview-h" className="panel-title">
            Preview
          </h3>
          <p className="truncate text-[12px] text-muted">Where the title gets cut off</p>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-6 p-4 md:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <figure className="min-w-0">
          <figcaption className="mb-2 text-[12px] text-muted">Phone feed</figcaption>
          <Thumb />
          <div className="mt-3 flex gap-3">
            <Avatar />
            <div className="min-w-0">
              <p className="line-clamp-2 text-[15px] leading-snug font-medium" title={title}>
                {title}
              </p>
              <p className="mt-1 text-[13px] text-muted">{channel}</p>
            </div>
          </div>
        </figure>

        <figure className="min-w-0">
          <figcaption className="mb-2 text-[12px] text-muted">Desktop, up next</figcaption>
          <div className="flex max-w-[400px] gap-2">
            <Thumb className="w-[168px] shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-[14px] leading-snug font-medium" title={title}>
                {title}
              </p>
              <p className="mt-1 text-[12px] text-muted">{channel}</p>
            </div>
          </div>
        </figure>
      </div>
    </section>
  );
}
