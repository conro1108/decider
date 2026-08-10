"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BracketOverview, roundName } from "@/components/Bracket";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { pop, slam, snap } from "@/lib/motion";
import {
  supabase,
  type Matchup,
  type Option,
  type Player,
  type Room,
} from "@/lib/supabase";

type View =
  | { kind: "boot" }
  | { kind: "intro" }
  | { kind: "matchup"; id: string }
  | { kind: "result"; id: string }
  | { kind: "overview" };

/**
 * Bracket voting (VISION.md): synchronous, one matchup at a time, everyone
 * on the same screen. Seeding shuffle → matchup → tally beat → bracket
 * overview → next matchup, until the final crowns a winner and the room
 * flips to revealed.
 */
export function BracketScreen({
  room,
  me,
  players,
  options,
  matchups,
  onHostAction,
  hostError,
}: {
  room: Room;
  me: Player;
  players: Player[];
  options: Option[];
  matchups: Matchup[];
  onHostAction: (action: string) => Promise<void>;
  hostError: string | null;
}) {
  const [view, setView] = useState<View>({ kind: "boot" });
  const matchupsRef = useRef(matchups);
  matchupsRef.current = matchups;

  const active = matchups.find(
    (m) => m.status === "live" || m.status === "tiebreak",
  );
  const totalRounds = matchups.reduce((mx, m) => Math.max(mx, m.round), 1);

  // Boot: play the seeding shuffle only when voting just started — judged by
  // the first live matchup still holding (nearly) its full clock. Rejoins
  // mid-bracket land straight on the action.
  useEffect(() => {
    if (view.kind !== "boot" || !active) return;
    const fresh =
      active.round === 1 &&
      !active.revoted &&
      active.votes_count === 0 &&
      active.ends_at !== null &&
      new Date(active.ends_at).getTime() - Date.now() >
        (room.settings.timer_seconds - 4) * 1000;
    setView(fresh ? { kind: "intro" } : { kind: "matchup", id: active.id });
  }, [view.kind, active, room.settings.timer_seconds]);

  // The matchup we're showing resolved → hold on the tally.
  useEffect(() => {
    if (view.kind !== "matchup") return;
    const m = matchups.find((x) => x.id === view.id);
    if (m?.status === "done") setView({ kind: "result", id: m.id });
  }, [matchups, view]);

  // Timed beats: intro → matchup, result → overview → next matchup.
  useEffect(() => {
    const next = () => {
      const l = matchupsRef.current.find(
        (m) => m.status === "live" || m.status === "tiebreak",
      );
      // No live matchup means the final just resolved; the room row is about
      // to flip to revealed and unmount us. Stay put till it does.
      if (l) setView({ kind: "matchup", id: l.id });
    };
    if (view.kind === "intro") {
      const t = setTimeout(next, 3400);
      return () => clearTimeout(t);
    }
    if (view.kind === "result") {
      const t = setTimeout(() => setView({ kind: "overview" }), 2600);
      return () => clearTimeout(t);
    }
    if (view.kind === "overview") {
      const t = setTimeout(next, 2400);
      return () => clearTimeout(t);
    }
  }, [view]);

  const shown =
    view.kind === "matchup" || view.kind === "result"
      ? matchups.find((m) => m.id === view.id)
      : undefined;

  return (
    <main
      data-accent={room.accent}
      className="accent-wash mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-8 pt-6"
    >
      <header className="flex flex-col items-center gap-1 text-center">
        <p className="display text-lg font-semibold text-muted">
          {room.question}
        </p>
      </header>

      <AnimatePresence mode="wait">
        {view.kind === "intro" && (
          <SeedingIntro key="intro" options={options} matchups={matchups} />
        )}

        {view.kind === "matchup" && shown && (
          <MatchupView
            key={`m-${shown.id}`}
            room={room}
            me={me}
            players={players}
            options={options}
            m={shown}
            totalRounds={totalRounds}
            onHostAction={onHostAction}
            hostError={hostError}
          />
        )}

        {view.kind === "result" && shown && (
          <ResultView
            key={`r-${shown.id}`}
            options={options}
            m={shown}
            totalRounds={totalRounds}
          />
        )}

        {view.kind === "overview" && (
          <motion.div
            key="overview"
            initial={{ opacity: 0, scale: 1.06 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={snap}
            className="flex flex-1 flex-col justify-center gap-4 py-6"
          >
            <p className="text-center text-xs font-semibold uppercase tracking-[0.3em] text-muted">
              The bracket so far
            </p>
            <BracketOverview matchups={matchups} options={options} />
            <p className="animate-pulse text-center text-sm text-muted">
              Next matchup coming up…
            </p>
          </motion.div>
        )}

        {(view.kind === "boot" ||
          ((view.kind === "matchup" || view.kind === "result") && !shown)) && (
          <motion.div
            key="boot"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex flex-1 items-center justify-center"
          >
            <p className="animate-pulse text-muted">Drawing the bracket…</p>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}

/** Chunk the seeded order into vs-pairs once the shuffle settles. */
function pairs<T>(xs: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += 2) out.push(xs.slice(i, i + 2));
  return out;
}

/**
 * The visible shuffle (VISION.md: "seed randomly, with a visible shuffle
 * animation so it feels fair"). Chips scramble a few times, then snap into
 * the actual round-1 pairings.
 */
function SeedingIntro({
  options,
  matchups,
}: {
  options: Option[];
  matchups: Matchup[];
}) {
  const [order, setOrder] = useState(() => options.map((o) => o.id));
  const [settled, setSettled] = useState(false);

  // Runs once on the mount-time pairings: a votes_count tick mid-shuffle
  // hands `matchups` a fresh identity, and restarting the interval would
  // keep the shuffle from ever settling. Round-1 slots never change anyway.
  useEffect(() => {
    const finalOrder = matchups
      .filter((m) => m.round === 1)
      .sort((a, b) => a.slot - b.slot)
      .flatMap((m) => [m.option_a, m.option_b])
      .filter((id): id is string => id !== null);
    let n = 0;
    const iv = setInterval(() => {
      n += 1;
      if (n >= 4) {
        setOrder(finalOrder);
        setSettled(true);
        clearInterval(iv);
      } else {
        setOrder((o) => [...o].sort(() => Math.random() - 0.5));
      }
    }, 460);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const labelOf = (id: string) => options.find((o) => o.id === id)?.label;
  const chip = (id: string) => (
    <motion.span
      key={id}
      layout
      transition={snap}
      className="max-w-40 truncate rounded-[var(--radius-chip)] border border-line bg-surface px-3 py-1.5 text-sm font-semibold"
    >
      {labelOf(id)}
    </motion.span>
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="flex flex-1 flex-col items-center justify-center gap-6 py-6 text-center"
    >
      <h2 className="display text-3xl font-bold">
        {settled ? "Seeded. No take-backs." : "Shuffling the bracket…"}
      </h2>
      {settled ? (
        <div className="flex flex-col items-center gap-2">
          {pairs(order).map((pair, i) => (
            <div key={i} className="flex items-center gap-2">
              {chip(pair[0])}
              {pair[1] ? (
                <>
                  <span className="text-xs font-bold text-[var(--accent)]">
                    vs
                  </span>
                  {chip(pair[1])}
                </>
              ) : (
                <span className="text-xs uppercase tracking-widest text-muted">
                  gets a bye
                </span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="flex max-w-sm flex-wrap items-center justify-center gap-2">
          {order.map((id) => chip(id))}
        </div>
      )}
    </motion.div>
  );
}

/** One side of the split screen: big label, tap to vote, pulse when picked. */
function SideCard({
  option,
  picked,
  disabled,
  onTap,
}: {
  option: Option | undefined;
  picked: boolean;
  disabled: boolean;
  onTap: () => void;
}) {
  return (
    <motion.button
      onClick={onTap}
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      animate={picked ? { scale: [1, 1.03, 1] } : { scale: 1 }}
      transition={picked ? { duration: 0.35 } : snap}
      className={`w-full cursor-pointer rounded-[var(--radius-card)] border bg-surface px-6 py-7 text-center shadow-[inset_0_0_60px_var(--accent-soft)] transition-colors ${
        picked
          ? "border-[var(--accent)] ring-2 ring-[var(--accent)]"
          : "border-line"
      } ${disabled ? "cursor-default" : ""}`}
    >
      <span className="display block text-[clamp(1.6rem,7vw,2.4rem)] font-bold leading-[1.05]">
        {option?.label ?? "?"}
      </span>
      {option?.pitch && (
        <span className="mt-1 block text-sm text-muted">“{option.pitch}”</span>
      )}
      {picked && (
        <motion.span
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={pop}
          className="mt-2 inline-block rounded-full bg-[var(--accent)] px-3 py-0.5 text-xs font-bold text-[var(--accent-ink)]"
        >
          your vote
        </motion.span>
      )}
    </motion.button>
  );
}

function MatchupView({
  room,
  me,
  players,
  options,
  m,
  totalRounds,
  onHostAction,
  hostError,
}: {
  room: Room;
  me: Player;
  players: Player[];
  options: Option[];
  m: Matchup;
  totalRounds: number;
  onHostAction: (action: string) => Promise<void>;
  hostError: string | null;
}) {
  const isHost = me.user_id === room.host_id;
  const host = players.find((p) => p.user_id === room.host_id);
  const optionOf = (id: string | null) => options.find((o) => o.id === id);

  // A revote wipes the votes server-side, so everything vote-shaped rekeys
  // on (matchup, revoted) and refetches what's mine.
  const voteKey = `${m.id}:${m.revoted}`;
  const [myChoice, setMyChoice] = useState<"a" | "b" | null>(null);
  const [voteLoaded, setVoteLoaded] = useState(false);
  const [voteError, setVoteError] = useState(false);

  useEffect(() => {
    setMyChoice(null);
    setVoteLoaded(false);
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("matchup_votes")
        .select("choice")
        .eq("matchup_id", m.id)
        .eq("player_id", me.id);
      if (cancelled) return;
      setMyChoice((data?.[0]?.choice as "a" | "b" | undefined) ?? null);
      setVoteLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voteKey, me.id]);

  async function breakTie(winner: string | null) {
    if (!winner) return;
    const { error } = await supabase.rpc("break_tie", {
      p_matchup: m.id,
      p_winner: winner,
    });
    if (error) console.error("break_tie:", error.message);
  }

  async function vote(choice: "a" | "b") {
    if (m.status !== "live" || !voteLoaded || choice === myChoice) return;
    const prev = myChoice;
    setMyChoice(choice);
    setVoteError(false);
    const { error } = await supabase.from("matchup_votes").upsert(
      { matchup_id: m.id, player_id: me.id, choice },
      { onConflict: "matchup_id,player_id" },
    );
    if (error) {
      setMyChoice(prev);
      setVoteError(true);
    }
  }

  // The soft timer, client-rendered from ends_at (PLAN.md).
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(iv);
  }, []);
  const endsAt = m.ends_at ? new Date(m.ends_at).getTime() : null;
  const secondsLeft =
    endsAt === null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000));

  // Nudge the tally along whenever everyone's in or the clock's done.
  // advance_matchup is idempotent and any member may spam it — that IS the
  // protocol. Keep retrying while it stays live (clock skew, dropped calls).
  const allIn = m.votes_count >= players.length;
  const overtime = secondsLeft !== null && secondsLeft <= 0;
  useEffect(() => {
    if (m.status !== "live" || !(allIn || overtime)) return;
    // NB: the rpc builder is lazy — nothing fires without .then().
    const call = () =>
      void supabase
        .rpc("advance_matchup", { p_matchup: m.id })
        .then(({ error }) => {
          if (error) console.error("advance_matchup:", error.message);
        });
    call();
    const iv = setInterval(call, 2000);
    return () => clearInterval(iv);
  }, [m.status, m.id, m.revoted, allIn, overtime]);

  const tallying = m.status === "live" && (allIn || overtime);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={pop}
      className="flex flex-1 flex-col gap-4 py-4"
    >
      <div className="flex items-center justify-between">
        <span className="display text-xl font-bold">
          {roundName(m.round, totalRounds)}
        </span>
        {m.status === "live" && secondsLeft !== null && (
          <span
            className={`display rounded-full border px-3 py-1 text-lg font-bold tabular-nums ${
              secondsLeft <= 5
                ? "border-no text-no"
                : "border-line text-ink"
            }`}
          >
            {secondsLeft}s
          </span>
        )}
      </div>

      <AnimatePresence>
        {m.revoted && m.status === "live" && (
          <motion.p
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={slam}
            className="rounded-[var(--radius-chip)] border border-[var(--accent)] bg-surface px-4 py-2 text-center text-sm font-semibold text-[var(--accent)]"
          >
            Dead even. Sudden death — vote again!
          </motion.p>
        )}
        {m.status === "tiebreak" && (
          <motion.p
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={slam}
            className="rounded-[var(--radius-chip)] border border-[var(--accent)] bg-surface px-4 py-2 text-center text-sm font-semibold text-[var(--accent)]"
          >
            Deadlocked. Twice.{" "}
            {isHost
              ? "Captain's call — tap the winner."
              : `${host?.name ?? "The host"} makes the captain's call…`}
          </motion.p>
        )}
      </AnimatePresence>

      <div className="flex flex-1 flex-col justify-center gap-3">
        <SideCard
          option={optionOf(m.option_a)}
          picked={m.status === "live" && myChoice === "a"}
          disabled={m.status !== "live" && !(m.status === "tiebreak" && isHost)}
          onTap={() =>
            m.status === "tiebreak" && isHost
              ? breakTie(m.option_a)
              : vote("a")
          }
        />
        <div className="flex items-center gap-3">
          <span className="h-px flex-1 bg-line" />
          <span className="display text-lg font-bold text-[var(--accent)]">
            VS
          </span>
          <span className="h-px flex-1 bg-line" />
        </div>
        <SideCard
          option={optionOf(m.option_b)}
          picked={m.status === "live" && myChoice === "b"}
          disabled={m.status !== "live" && !(m.status === "tiebreak" && isHost)}
          onTap={() =>
            m.status === "tiebreak" && isHost
              ? breakTie(m.option_b)
              : vote("b")
          }
        />
      </div>

      <div className="flex min-h-10 flex-col items-center gap-2">
        {voteError && (
          <p className="text-sm text-no">That vote bounced — tap again?</p>
        )}
        {hostError && <p className="text-sm text-no">{hostError}</p>}
        {m.status === "live" &&
          (tallying ? (
            <p className="animate-pulse text-sm text-muted">Tallying…</p>
          ) : (
            <p className="text-sm text-muted">
              {m.votes_count} of {players.length} votes in
            </p>
          ))}
        {isHost && m.status === "live" && !tallying && (
          <Button
            variant="ghost"
            className="text-sm"
            onClick={() => onHostAction("extend_timer")}
          >
            +15 seconds
          </Button>
        )}
      </div>
    </motion.div>
  );
}

/**
 * The tally beat: bars slide out, the loser crumples away, the winner takes
 * the whoosh into the next round.
 */
function ResultView({
  options,
  m,
  totalRounds,
}: {
  options: Option[];
  m: Matchup;
  totalRounds: number;
}) {
  const optionOf = (id: string | null) => options.find((o) => o.id === id);
  const total = m.votes_a + m.votes_b;
  // Equal votes on a decided matchup can only mean the captain called it —
  // including the fully-idle 0–0 room, where it's the only explanation.
  const captains = m.winner !== null && m.votes_a === m.votes_b;
  const sides = [
    { opt: optionOf(m.option_a), votes: m.votes_a, id: m.option_a },
    { opt: optionOf(m.option_b), votes: m.votes_b, id: m.option_b },
  ];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="flex flex-1 flex-col justify-center gap-4 py-4"
    >
      <p className="text-center text-xs font-semibold uppercase tracking-[0.3em] text-muted">
        {roundName(m.round, totalRounds)} — decided
      </p>
      {sides.map((side, i) => {
        const won = side.id !== null && side.id === m.winner;
        const pct = total > 0 ? (side.votes / total) * 100 : 50;
        return (
          <motion.div
            key={i}
            animate={
              won
                ? { scale: 1.02 }
                : { scale: 0.94, rotate: i === 0 ? -2 : 2, opacity: 0.45, y: 8 }
            }
            transition={{ ...slam, delay: 0.9 }}
          >
            <Card
              className={`flex flex-col gap-2 px-5 py-4 ${
                won ? "ring-1 ring-[var(--accent)]/60" : ""
              }`}
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="display min-w-0 flex-1 truncate text-2xl font-bold">
                  {side.opt?.label ?? "?"}
                </span>
                <span className="display text-xl font-bold tabular-nums text-muted">
                  {side.votes}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-ink/10">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={{ ...snap, delay: 0.15 }}
                  className={`h-full rounded-full ${
                    won ? "gradient-accent" : "bg-ink/30"
                  }`}
                />
              </div>
              {won && (
                <motion.span
                  initial={{ scale: 0, rotate: -10 }}
                  animate={{ scale: 1, rotate: -4 }}
                  transition={{ ...slam, delay: 0.9 }}
                  className="display self-start text-lg font-bold text-[var(--accent)]"
                >
                  ADVANCES →
                </motion.span>
              )}
            </Card>
          </motion.div>
        );
      })}
      {captains && (
        <p className="text-center text-sm text-muted">
          Settled by captain&rsquo;s call 🫡
        </p>
      )}
    </motion.div>
  );
}
