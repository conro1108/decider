"use client";

import { motion } from "framer-motion";
import { snap } from "@/lib/motion";
import type { Mode } from "@/lib/supabase";

const MODES: Record<Mode, { title: string; blurb: string; art: React.ReactNode }> = {
  swipe: {
    title: "Swipe",
    blurb: "Everyone judges every option. Fast and merciless.",
    art: (
      // A card mid-swipe, tilting off to a yes.
      <svg viewBox="0 0 64 44" className="h-11 w-16" fill="none" aria-hidden>
        <rect
          x="20" y="4" width="26" height="36" rx="6"
          transform="rotate(9 33 22)"
          fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth="2.5"
        />
        <path
          d="M50 14 l5 5 l8 -9"
          stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
        />
        <rect x="8" y="8" width="22" height="30" rx="5" stroke="var(--color-line)" strokeWidth="2" />
      </svg>
    ),
  },
  bracket: {
    title: "Bracket",
    blurb: "Head-to-head knockout. Live, loud, one champion.",
    art: (
      <svg viewBox="0 0 64 44" className="h-11 w-16" fill="none" aria-hidden>
        <path
          d="M8 8 h12 v8 h-12 M8 28 h12 v8 h-12 M20 12 h8 v20 h-8 M28 22 h10"
          stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round"
        />
        <circle cx="49" cy="22" r="9" fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth="2.5" />
        <path d="M45 22 l3 3 l5 -6" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
};

/** The two big mode pickers on the create form. */
export function ModeCard({
  mode,
  selected,
  onSelect,
}: {
  mode: Mode;
  selected: boolean;
  onSelect: () => void;
}) {
  const m = MODES[mode];
  return (
    <motion.button
      type="button"
      onClick={onSelect}
      whileTap={{ scale: 0.97 }}
      animate={{ scale: selected ? 1 : 0.98 }}
      transition={snap}
      aria-pressed={selected}
      className={`flex flex-col items-start gap-2 rounded-[var(--radius-card)] border-2 p-4 text-left transition-colors ${
        selected
          ? "border-[var(--accent)] bg-surface shadow-[inset_0_0_40px_var(--accent-soft)]"
          : "border-line bg-surface/60 opacity-70"
      }`}
    >
      {m.art}
      <span className="display text-xl font-bold">{m.title}</span>
      <span className="text-xs leading-snug text-muted">{m.blurb}</span>
    </motion.button>
  );
}
