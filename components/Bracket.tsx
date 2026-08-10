"use client";

import { motion } from "framer-motion";
import { pop } from "@/lib/motion";
import type { Matchup, Option } from "@/lib/supabase";

/** "Round 1" reads fine early, but the last two rounds have earned names. */
export function roundName(round: number, totalRounds: number): string {
  if (round === totalRounds) return "The final";
  if (round === totalRounds - 1) return "Semis";
  if (round === totalRounds - 2) return "Quarters";
  return `Round ${round}`;
}

type RowState = "won" | "lost" | "tbd" | "plain";

function Row({ label, state }: { label: string | null; state: RowState }) {
  return (
    <span
      className={`truncate text-xs leading-5 ${
        state === "won"
          ? "font-semibold text-[var(--accent)]"
          : state === "lost"
            ? "text-muted opacity-50"
            : state === "tbd"
              ? "text-muted/50"
              : "text-ink"
      }`}
    >
      {label ?? "…"}
    </span>
  );
}

function MatchupCell({
  m,
  labelOf,
}: {
  m: Matchup;
  labelOf: (id: string | null) => string | null;
}) {
  const active = m.status === "live" || m.status === "tiebreak";
  const isBye = m.option_b === null && m.status === "done";
  const stateOf = (side: string | null): RowState => {
    if (side === null) return "tbd";
    if (m.winner === null) return "plain";
    return m.winner === side ? "won" : "lost";
  };
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={pop}
      className={`relative flex w-32 flex-col rounded-[var(--radius-chip)] border bg-surface px-3 py-1.5 ${
        active ? "border-[var(--accent)]" : "border-line"
      }`}
    >
      {active && (
        <span className="absolute -right-1 -top-1 h-2.5 w-2.5 animate-pulse rounded-full bg-[var(--accent)]" />
      )}
      <Row label={labelOf(m.option_a)} state={stateOf(m.option_a)} />
      {isBye ? (
        <span className="text-[10px] uppercase tracking-widest text-muted/60">
          gets a bye
        </span>
      ) : (
        <Row label={labelOf(m.option_b)} state={stateOf(m.option_b)} />
      )}
    </motion.div>
  );
}

/**
 * The whole tournament at a glance: rounds as columns, the live matchup
 * ringed in accent. Scrolls sideways when the bracket outgrows the phone.
 */
export function BracketOverview({
  matchups,
  options,
  className = "",
}: {
  matchups: Matchup[];
  options: Option[];
  className?: string;
}) {
  const labelOf = (id: string | null) =>
    id === null ? null : (options.find((o) => o.id === id)?.label ?? "?");
  const totalRounds = matchups.reduce((mx, m) => Math.max(mx, m.round), 1);
  const rounds = Array.from({ length: totalRounds }, (_, i) =>
    matchups
      .filter((m) => m.round === i + 1)
      .sort((a, b) => a.slot - b.slot),
  );

  return (
    <div className={`flex gap-3 overflow-x-auto pb-2 ${className}`}>
      {rounds.map((ms, i) => (
        <div key={i} className="flex shrink-0 flex-col">
          <p className="mb-2 text-center text-[10px] font-semibold uppercase tracking-widest text-muted">
            {roundName(i + 1, totalRounds)}
          </p>
          <div className="flex flex-1 flex-col justify-around gap-2">
            {ms.map((m) => (
              <MatchupCell key={m.id} m={m} labelOf={labelOf} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
