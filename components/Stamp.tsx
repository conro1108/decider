"use client";

/**
 * The vote stamp that slams onto a card mid-swipe. An actual rubber stamp:
 * inked border, multiply blend so it soaks into the paper, always crooked.
 * The parent controls opacity/scale from drag distance.
 */
const LOOKS = {
  yes: { text: "YES", color: "var(--color-yes)", tilt: -12 },
  no: { text: "NOPE", color: "var(--color-no)", tilt: 12 },
  super: { text: "OH YES", color: "var(--accent)", tilt: -6 },
} as const;

export type Verdict = keyof typeof LOOKS;

export function Stamp({ verdict }: { verdict: Verdict }) {
  const { text, color, tilt } = LOOKS[verdict];
  return (
    <span
      className="display inline-block rounded-lg border-4 px-4 py-1 text-4xl font-bold tracking-wide mix-blend-multiply"
      style={{
        color,
        borderColor: color,
        rotate: `${tilt}deg`,
        boxShadow: `inset 0 0 0 1.5px ${color}`,
      }}
    >
      {text}
    </span>
  );
}
