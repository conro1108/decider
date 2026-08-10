/**
 * The wordmark. Lowercase, tilted, printed slightly off register — the room's
 * ink peeking out from behind the black plate — with a swoosh that underlines
 * the word and flicks up like a checkmark: a decision being made.
 */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`relative inline-block -rotate-2 ${className}`}>
      <span className="relative inline-block leading-none">
        {/* misregistered ink pass */}
        <span
          aria-hidden
          className="display absolute left-[0.05em] top-[0.055em] select-none font-bold text-[var(--accent)]"
        >
          decider
        </span>
        {/* black plate */}
        <span className="display relative font-bold text-ink">decider</span>
      </span>
      <svg
        aria-hidden
        viewBox="0 0 200 36"
        className="absolute -bottom-[0.34em] left-[-2%] w-[104%]"
        fill="none"
      >
        <path
          d="M6 16 C 48 30, 118 30, 158 20 C 178 15, 186 10, 194 2"
          stroke="var(--accent)"
          strokeWidth="7"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
