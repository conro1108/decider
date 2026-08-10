"use client";

/**
 * The vote stamp that slams onto a card mid-swipe. Rendered rotated and
 * oversized; the parent controls opacity/scale from drag distance.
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
      className="display inline-block rounded-xl border-4 px-4 py-1 text-4xl font-bold tracking-wide"
      style={{
        color,
        borderColor: color,
        rotate: `${tilt}deg`,
        textShadow: `0 0 24px ${color}`,
        boxShadow: `0 0 24px color-mix(in srgb, ${color} 25%, transparent)`,
      }}
    >
      {text}
    </span>
  );
}
