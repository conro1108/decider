"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Card } from "@/components/Card";
import { Confetti } from "@/components/Confetti";
import { Logo } from "@/components/Logo";
import { pop, slam } from "@/lib/motion";
import {
  roomMascot,
  supabase,
  type Option,
  type Player,
  type Room,
} from "@/lib/supabase";

type SwipeRow = {
  player_id: string;
  option_id: string;
  verdict: "yes" | "no" | "super";
  latency_ms: number | null;
};

type OptStat = {
  opt: Option;
  votes: number;
  yes: number;
  supers: number;
  avgYesMs: number | null;
};

/**
 * The reveal (VISION.md): never just render the winner. A "votes are in"
 * beat, runner-ups counting up from the bottom, then the winner huge with
 * confetti — followed by the fun stats, one card each, swipeable.
 */
export function RevealScreen({
  room,
  players,
  options,
}: {
  room: Room;
  players: Player[];
  options: Option[];
}) {
  // Everyone's swipes go room-readable the moment phase hits 'revealed'.
  const [swipes, setSwipes] = useState<SwipeRow[] | null>(null);
  const [stage, setStage] = useState<"drum" | "podium" | "winner">("drum");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("swipes")
        .select("player_id, option_id, verdict, latency_ms")
        .in("option_id", options.map((o) => o.id));
      if (!cancelled) setSwipes(data ?? []);
    })();
    return () => {
      cancelled = true;
    };
  }, [options]);

  const loaded = swipes !== null;

  // Hold the drumroll until the numbers are actually in hand.
  useEffect(() => {
    if (!loaded) return;
    const runners = Math.max(0, options.length - 1);
    const t1 = setTimeout(() => setStage("podium"), 1600);
    const t2 = setTimeout(
      () => setStage("winner"),
      1600 + Math.min(runners, 8) * 300 + 500,
    );
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const stats = useMemo<OptStat[]>(() => {
    if (!swipes) return [];
    return options.map((opt) => {
      const mine = swipes.filter((s) => s.option_id === opt.id);
      const yesish = mine.filter((s) => s.verdict !== "no");
      const lats = yesish
        .map((s) => s.latency_ms)
        .filter((l): l is number => l !== null);
      return {
        opt,
        votes: mine.length,
        yes: yesish.length,
        supers: mine.filter((s) => s.verdict === "super").length,
        avgYesMs: lats.length
          ? lats.reduce((a, b) => a + b, 0) / lats.length
          : null,
      };
    });
  }, [swipes, options]);

  // Mirror the server's winner math for display order, but trust the
  // server's actual pick — ties broke there, not here.
  const ranked = useMemo(() => {
    const sorted = [...stats].sort(
      (a, b) =>
        b.yes - a.yes ||
        b.supers - a.supers ||
        (a.avgYesMs ?? Infinity) - (b.avgYesMs ?? Infinity) ||
        a.opt.created_at.localeCompare(b.opt.created_at),
    );
    const w =
      sorted.find((s) => s.opt.id === room.winner_option) ?? sorted[0];
    return w ? [w, ...sorted.filter((s) => s !== w)] : sorted;
  }, [stats, room.winner_option]);

  const winner = ranked[0];
  const runnerUps = ranked.slice(1);
  const nameOf = (playerId: string | null) =>
    players.find((p) => p.id === playerId)?.name;
  const approval = (s: OptStat) =>
    s.votes > 0 ? Math.round((s.yes / s.votes) * 100) : null;

  if (!loaded || !winner || stage === "drum") {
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
          The votes are in
        </motion.h1>
        <p className="animate-pulse text-muted">drumroll…</p>
      </main>
    );
  }

  const winnerApproval = approval(winner);
  const pitcher = nameOf(winner.opt.submitted_by);

  return (
    <main
      data-accent={room.accent}
      className="accent-wash mx-auto flex min-h-dvh w-full max-w-md flex-col gap-8 px-5 pb-16 pt-10"
    >
      {stage === "winner" && <Confetti />}

      {/* The winner slot — empty air while the podium counts up to it. */}
      <section className="flex min-h-[46dvh] flex-col justify-end">
        {stage === "winner" ? (
          <motion.div
            initial={{ scale: 0.6, y: 40, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            transition={slam}
          >
            <Card className="relative flex flex-col items-center gap-3 overflow-hidden px-6 py-10 text-center ring-1 ring-[var(--accent)]/60">
              <span className="text-xs font-semibold uppercase tracking-[0.3em] text-[var(--accent)]">
                The winner
              </span>
              <span className="display text-[clamp(2.5rem,11vw,3.75rem)] font-bold leading-[1.02]">
                {winner.opt.label}
              </span>
              {winner.opt.pitch && (
                <span className="text-sm text-muted">“{winner.opt.pitch}”</span>
              )}
              <div className="mt-2 flex items-center gap-3 text-sm text-muted">
                {winnerApproval !== null && (
                  <span className="font-semibold text-[var(--color-yes)]">
                    {winnerApproval}% said yes
                  </span>
                )}
                {winner.supers > 0 && (
                  <span className="font-semibold text-[var(--accent)]">
                    {winner.supers}× superliked
                  </span>
                )}
              </div>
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
        ) : (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="pb-6 text-center text-xs font-semibold uppercase tracking-[0.3em] text-muted"
          >
            counting up…
          </motion.p>
        )}
      </section>

      {/* Runner-ups, last place first — tension builds upward. */}
      {runnerUps.length > 0 && (
        <section className="flex flex-col gap-2">
          {runnerUps.map((s, i) => (
            <motion.div
              key={s.opt.id}
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                ...pop,
                delay:
                  stage === "winner"
                    ? 0
                    : Math.min(runnerUps.length - 1 - i, 8) * 0.3,
              }}
              className="flex items-baseline gap-3 rounded-[var(--radius-chip)] border border-line bg-surface px-4 py-2.5"
            >
              <span className="display text-sm font-bold text-muted">
                {i + 2}
              </span>
              <span className="display min-w-0 flex-1 truncate text-lg font-semibold">
                {s.opt.label}
              </span>
              {approval(s) !== null && (
                <span className="text-sm text-muted">{approval(s)}%</span>
              )}
            </motion.div>
          ))}
        </section>
      )}

      {stage === "winner" && (
        <motion.section
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...pop, delay: 0.5 }}
          className="flex flex-col gap-4"
        >
          <StatRail
            room={room}
            stats={stats}
            swipes={swipes ?? []}
            options={options}
            nameOf={nameOf}
          />
          <Link
            href="/"
            className="text-center text-sm font-semibold text-[var(--accent)]"
          >
            Settle something else →
          </Link>
        </motion.section>
      )}
    </main>
  );
}

/** The fun stats — one card each, swipeable sideways (VISION.md). */
function StatRail({
  room,
  stats,
  swipes,
  options,
  nameOf,
}: {
  room: Room;
  stats: OptStat[];
  swipes: SwipeRow[];
  options: Option[];
  nameOf: (id: string | null) => string | undefined;
}) {
  const cards: ReactNode[] = [];

  // Most divisive: mixed verdicts, closest to a 50/50 split.
  const divisive = stats
    .filter((s) => s.yes > 0 && s.yes < s.votes)
    .sort(
      (a, b) =>
        Math.abs(a.yes / a.votes - 0.5) - Math.abs(b.yes / b.votes - 0.5),
    )[0];
  if (divisive) {
    const pct = Math.round((divisive.yes / divisive.votes) * 100);
    cards.push(
      <StatCard key="divisive" title="Most divisive" emoji="⚔️">
        <big>{divisive.opt.label}</big>
        <p>
          {pct}% yes, {100 - pct}% no. Discuss.
        </p>
      </StatCard>,
    );
  }

  // Instant chemistry: the fastest average yes.
  const instant = stats
    .filter((s) => s.avgYesMs !== null && s.yes > 0)
    .sort((a, b) => (a.avgYesMs ?? 0) - (b.avgYesMs ?? 0))[0];
  if (instant) {
    cards.push(
      <StatCard key="instant" title="Instant chemistry" emoji="⚡">
        <big>{instant.opt.label}</big>
        <p>
          Yeses landed in {((instant.avgYesMs ?? 0) / 1000).toFixed(1)}s flat.
        </p>
      </StatCard>,
    );
  }

  // Superlikes: who spent theirs, and where.
  const supers = swipes.filter((s) => s.verdict === "super");
  if (supers.length > 0) {
    cards.push(
      <StatCard key="supers" title="Superlikes" emoji="💘">
        <ul className="flex flex-col gap-1.5">
          {supers.map((s) => (
            <li key={`${s.player_id}-${s.option_id}`}>
              <span className="text-[var(--accent)]">
                {nameOf(s.player_id) ?? "someone"}
              </span>{" "}
              → {options.find((o) => o.id === s.option_id)?.label}
            </li>
          ))}
        </ul>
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

export function StatCard({
  title,
  emoji,
  children,
}: {
  title: string;
  emoji: string;
  children: ReactNode;
}) {
  return (
    <Card className="flex w-64 shrink-0 snap-center flex-col gap-2 p-5 text-sm text-ink [&_big]:display [&_big]:text-xl [&_big]:font-bold [&_p]:text-muted">
      <span className="text-xs font-semibold uppercase tracking-widest text-muted">
        {emoji} {title}
      </span>
      {children}
    </Card>
  );
}
