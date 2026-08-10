import type { ReactNode } from "react";

/**
 * The surface everything sits on: a fresh sheet on the stack. Ink border,
 * hard offset shadow in the room ink — printed, not lit (VISION.md, "Shape").
 */
export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-[var(--radius-card)] border-2 border-ink bg-surface print-shadow ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * An option, rendered the way options render everywhere: label HUGE,
 * and — if the proposer made their case — the pitch small beneath it.
 */
export function OptionCard({
  label,
  pitch,
  className = "",
}: {
  label: string;
  pitch?: string;
  className?: string;
}) {
  return (
    <Card
      className={`flex aspect-[3/4] w-full flex-col items-center justify-center gap-4 p-8 text-center ${className}`}
    >
      <span className="display text-[clamp(2rem,9vw,3.5rem)] font-bold leading-[1.05]">
        {label}
      </span>
      {pitch && (
        <span className="text-sm leading-snug text-muted">“{pitch}”</span>
      )}
    </Card>
  );
}
