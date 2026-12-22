// The Marquee mark: a small cinema sign (crest, lit board, bulb row) in the brand violet.
export default function Logo() {
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <rect x="1" y="1" width="30" height="30" rx="8" fill="var(--color-primary)" />
      <rect x="11" y="6.5" width="10" height="4" rx="1.2" fill="var(--color-primary-content)" opacity="0.9" />
      <rect x="5.5" y="11.5" width="21" height="13" rx="2.2" fill="none" stroke="var(--color-primary-content)" strokeWidth="1.6" />
      <rect x="9" y="15" width="14" height="1.8" rx="0.9" fill="var(--color-primary-content)" />
      <rect x="11" y="19" width="10" height="1.8" rx="0.9" fill="var(--color-primary-content)" opacity="0.75" />
      {[8, 12, 16, 20, 24].map((x) => (
        <circle key={x} cx={x} cy="27.5" r="0.9" fill="var(--color-primary-content)" opacity="0.85" />
      ))}
    </svg>
  );
}
