/**
 * The wordmark. Lowercase, tilted, with a hard extrude for depth and a
 * gradient swoosh that underlines the word and flicks up like a checkmark —
 * a decision being made.
 */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`relative inline-block -rotate-2 ${className}`}>
      <span className="relative inline-block leading-none">
        {/* extrude layer */}
        <span
          aria-hidden
          className="display absolute left-[0.045em] top-[0.06em] select-none font-bold text-[var(--accent-2)] opacity-60"
        >
          decider
        </span>
        {/* face layer */}
        <span className="display gradient-text relative font-bold">
          decider
        </span>
      </span>
      <svg
        aria-hidden
        viewBox="0 0 200 36"
        className="absolute -bottom-[0.34em] left-[-2%] w-[104%]"
        fill="none"
      >
        <defs>
          <linearGradient id="swoosh" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="var(--accent)" />
            <stop offset="1" stopColor="var(--accent-2)" />
          </linearGradient>
        </defs>
        <path
          d="M6 16 C 48 30, 118 30, 158 20 C 178 15, 186 10, 194 2"
          stroke="url(#swoosh)"
          strokeWidth="7"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
