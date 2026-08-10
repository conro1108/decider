"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { BracketOverview } from "@/components/Bracket";
import { Card } from "@/components/Card";
import { Confetti } from "@/components/Confetti";
import { Logo } from "@/components/Logo";
import { pop, slam } from "@/lib/motion";
import {
  roomMascot,
  type Matchup,
  type Option,
  type Player,
  type Room,
} from "@/lib/supabase";
import { StatCard } from "./RevealScreen";

/**
 * The bracket's reveal: drumroll beat, champion slams in with confetti,
 * then the full bracket path and the fun stats (VISION.md — biggest
 * blowout, closest call, plus the whodunit payoff in anonymous rooms).
 */
export function BracketRevealScreen({
  room,
  players,
  options,
  matchups,
}: {
  room: Room;
  players: Player[];
  options: Option[];
  matchups: Matchup[];
}) {
  const [stage, setStage] = useState<"drum" | "winner">("drum");
  useEffect(() => {
    const t = setTimeout(() => setStage("winner"), 1600);
    return () => clearTimeout(t);
  }, []);

  const winner = options.find((o) => o.id === room.winner_option);
  const nameOf = (playerId: string | null) =>
    players.find((p) => p.id === playerId)?.name;

  // Real matches only — byes prove nothing.
  const fought = matchups.filter(
    (m) =>
      m.status === "done" && m.option_b !== null && m.votes_a + m.votes_b > 0,
  );
  const winsByChampion = fought.filter((m) => m.winner === room.winner_option);

  if (stage === "drum" || !winner) {
    return (
      <main
        data-accent={room.accent}
        className="accent-wash flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center"
      >
        <motion.span
          initial={{ scale: 0 }}
          animate={{ scale: [0, 1.15, 1], rotate: [0, -6, 4, 0] }}
          transition={{ duration: 0.7 }}
          className="text-6xl"
        >
          {roomMascot(room.code)}
        </motion.span>
        <motion.h1
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={pop}
          className="display text-[clamp(2.5rem,10vw,3.5rem)] font-bold leading-none"
        >
          We have a champion
        </motion.h1>
        <p className="animate-pulse text-muted">drumroll…</p>
      </main>
    );
  }

  const pitcher = nameOf(winner.submitted_by);

  return (
    <main
      data-accent={room.accent}
      className="accent-wash mx-auto flex min-h-dvh w-full max-w-md flex-col gap-8 px-5 pb-16 pt-10"
    >
      <Confetti />

      <section className="flex min-h-[42dvh] flex-col justify-end">
        <motion.div
          initial={{ scale: 0.6, y: 40, opacity: 0 }}
          animate={{ scale: 1, y: 0, opacity: 1 }}
          transition={slam}
        >
          <Card className="relative flex flex-col items-center gap-3 overflow-hidden px-6 py-10 text-center ring-1 ring-[var(--accent)]/60">
            <span className="text-xs font-semibold uppercase tracking-[0.3em] text-[var(--accent)]">
              The champion
            </span>
            <span className="display text-[clamp(2.5rem,11vw,3.75rem)] font-bold leading-[1.02]">
              {winner.label}
            </span>
            {winner.pitch && (
              <span className="text-sm text-muted">“{winner.pitch}”</span>
            )}
            {winsByChampion.length > 0 && (
              <span className="text-sm font-semibold text-[var(--color-yes)]">
                {winsByChampion.length} head-to-head
                {winsByChampion.length === 1 ? "" : "s"} won
              </span>
            )}
            {pitcher && (
              <p className="text-xs text-muted">
                pitched by <span className="text-ink">{pitcher}</span> 🎤
              </p>
            )}
            <div className="mt-1 text-lg">
              <Logo className="text-base" />
            </div>
          </Card>
        </motion.div>
      </section>

      <motion.section
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...pop, delay: 0.5 }}
        className="flex flex-col gap-3"
      >
        <p className="text-center text-xs font-semibold uppercase tracking-widest text-muted">
          The road to the crown
        </p>
        <BracketOverview matchups={matchups} options={options} />
      </motion.section>

      <motion.section
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...pop, delay: 0.7 }}
        className="flex flex-col gap-4"
      >
        <BracketStatRail
          room={room}
          options={options}
          fought={fought}
          nameOf={nameOf}
        />
        <Link
          href="/"
          className="text-center text-sm font-semibold text-[var(--accent)]"
        >
          Settle something else →
        </Link>
      </motion.section>
    </main>
  );
}

function BracketStatRail({
  room,
  options,
  fought,
  nameOf,
}: {
  room: Room;
  options: Option[];
  fought: Matchup[];
  nameOf: (id: string | null) => string | undefined;
}) {
  const labelOf = (id: string | null) =>
    options.find((o) => o.id === id)?.label ?? "?";
  const cards: ReactNode[] = [];

  const margin = (m: Matchup) => Math.abs(m.votes_a - m.votes_b);
  const scoreline = (m: Matchup) => {
    const [hi, lo] = [m.votes_a, m.votes_b].sort((a, b) => b - a);
    const winnerLabel = labelOf(m.winner);
    const loserLabel = labelOf(m.winner === m.option_a ? m.option_b : m.option_a);
    return { hi, lo, winnerLabel, loserLabel };
  };

  // Biggest blowout: the widest margin of the night.
  const blowout = [...fought].sort((a, b) => margin(b) - margin(a))[0];
  if (blowout && margin(blowout) >= 2) {
    const s = scoreline(blowout);
    cards.push(
      <StatCard key="blowout" title="Biggest blowout" emoji="💥">
        <big>{s.winnerLabel}</big>
        <p>
          Flattened {s.loserLabel}, {s.hi}–{s.lo}. Brutal.
        </p>
      </StatCard>,
    );
  }

  // Closest call: captain's calls and sudden deaths trump a 1-vote squeak.
  const captains = fought.find((m) => m.votes_a === m.votes_b);
  const sudden = fought.find((m) => m.revoted);
  const nailbiter = [...fought]
    .filter((m) => margin(m) > 0)
    .sort((a, b) => margin(a) - margin(b))[0];
  if (captains) {
    const s = scoreline(captains);
    cards.push(
      <StatCard key="closest" title="Closest call" emoji="🫡">
        <big>{s.winnerLabel}</big>
        <p>
          Deadlocked twice with {s.loserLabel} — the captain had to call it.
        </p>
      </StatCard>,
    );
  } else if (sudden) {
    const s = scoreline(sudden);
    cards.push(
      <StatCard key="closest" title="Closest call" emoji="😮‍💨">
        <big>{s.winnerLabel}</big>
        <p>
          Needed sudden death to shake off {s.loserLabel}, {s.hi}–{s.lo}.
        </p>
      </StatCard>,
    );
  } else if (nailbiter && margin(nailbiter) === 1) {
    const s = scoreline(nailbiter);
    cards.push(
      <StatCard key="closest" title="Closest call" emoji="😮‍💨">
        <big>{s.winnerLabel}</big>
        <p>
          Edged {s.loserLabel} by a single vote, {s.hi}–{s.lo}.
        </p>
      </StatCard>,
    );
  }

  // The "who submitted THAT" payoff — only where it was a secret.
  const pitched = options.filter((o) => o.submitted_by !== null);
  if (room.settings.anonymous !== false && pitched.length > 0) {
    cards.push(
      <StatCard key="whodunit" title="Who pitched what" emoji="🕵️">
        <ul className="flex max-h-44 flex-col gap-1.5 overflow-y-auto">
          {pitched.map((o) => (
            <li key={o.id}>
              {o.label} —{" "}
              <span className="text-[var(--accent)]">
                {nameOf(o.submitted_by)}
              </span>
            </li>
          ))}
        </ul>
      </StatCard>,
    );
  }

  if (cards.length === 0) return null;

  return (
    <div className="-mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {cards}
    </div>
  );
}
