/**
 * The wordmark IS a rubber stamp — the same object the app slams on winning
 * cards. One contained mark: inked border, tilted, the room's ink echoing
 * behind it slightly off register. Scales with font-size; em units keep the
 * frame proportional at every size.
 */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span
      className={`relative inline-block -rotate-2 leading-none ${className}`}
    >
      {/* the room-ink pass, off register */}
      <span
        aria-hidden
        className="absolute inset-0 translate-x-[0.055em] translate-y-[0.055em] rounded-[0.18em] border-[0.055em] border-[var(--accent)]"
      />
      <span className="display relative inline-block rounded-[0.18em] border-[0.055em] border-ink px-[0.3em] pb-[0.12em] pt-[0.08em] font-bold text-ink mix-blend-multiply">
        decider
      </span>
    </span>
  );
}
