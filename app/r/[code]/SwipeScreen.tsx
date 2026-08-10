"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { SwipeDeck } from "@/components/SwipeDeck";
import type { Verdict } from "@/components/Stamp";
import { pop } from "@/lib/motion";
import {
  supabase,
  type Option,
  type Player,
  type Room,
} from "@/lib/supabase";

/**
 * Swipe voting (VISION.md): one card at a time, drag to judge, one superlike
 * to spend, and a spectator state once you're through the deck. Verdicts are
 * written as they land; reloading resumes exactly where you left off.
 */
export function SwipeScreen({
  room,
  me,
  players,
  options,
  online,
  onHostAction,
  hostError,
}: {
  room: Room;
  me: Player;
  players: Player[];
  options: Option[];
  online: Set<string>;
  onHostAction: (action: string) => Promise<void>;
  hostError: string | null;
}) {
  // null while loading past swipes — the deck can't deal till we know
  // which cards are already gone.
  const [verdicts, setVerdicts] = useState<Record<string, Verdict> | null>(null);
  const markedDone = useRef(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("swipes")
        .select("option_id, verdict")
        .eq("player_id", me.id);
      if (!cancelled)
        setVerdicts(
          Object.fromEntries((data ?? []).map((s) => [s.option_id, s.verdict])),
        );
    })();
    return () => {
      cancelled = true;
    };
  }, [me.id]);

  const remaining = verdicts
    ? options.filter((o) => !(o.id in verdicts))
    : [];
  const superAvailable =
    verdicts !== null && !Object.values(verdicts).includes("super");
  const finished = verdicts !== null && options.length > 0 && remaining.length === 0;

  function handleVerdict(id: string, verdict: Verdict, latencyMs: number) {
    setVerdicts((v) => ({ ...v, [id]: verdict }));
    void supabase
      .from("swipes")
      .insert({
        player_id: me.id,
        option_id: id,
        verdict,
        latency_ms: Math.round(latencyMs),
      })
      .then(({ error }) => {
        if (error) console.error("swipe didn't save:", error.message);
      });
  }

  // Deck's empty → tell the room. Last player through flips the reveal, so
  // a dropped call here can strand everyone — retry before giving up.
  useEffect(() => {
    if (!finished || markedDone.current) return;
    markedDone.current = true;
    let cancelled = false;
    const attempt = (triesLeft: number) => {
      void supabase.rpc("mark_done", { p_room: room.id }).then(({ error }) => {
        if (!error || cancelled) return;
        if (triesLeft > 0) setTimeout(() => attempt(triesLeft - 1), 1500);
        else console.error("mark_done failed:", error.message);
      });
    };
    attempt(3);
    return () => {
      cancelled = true;
    };
  }, [finished, room.id]);

  return (
    <main
      data-accent={room.accent}
      className="accent-wash mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-8 pt-6"
    >
      <header className="flex flex-col items-center gap-3 text-center">
        <div className="flex max-w-xs flex-wrap justify-center gap-1.5">
          {verdicts &&
            options.map((o) => (
              <span
                key={o.id}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  o.id in verdicts
                    ? "w-4 bg-[var(--accent)]"
                    : remaining[0]?.id === o.id
                      ? "w-1.5 bg-ink"
                      : "w-1.5 bg-ink/15"
                }`}
              />
            ))}
        </div>
        <p className="display text-lg font-semibold text-muted">
          {room.question}
        </p>
      </header>

      {verdicts === null ? (
        <div className="flex flex-1 items-center justify-center">
          <p className="animate-pulse text-muted">Shuffling the deck…</p>
        </div>
      ) : finished ? (
        <DoneState
          room={room}
          me={me}
          players={players}
          online={online}
          verdicts={verdicts}
          total={options.length}
          onHostAction={onHostAction}
          hostError={hostError}
        />
      ) : (
        <div className="flex flex-1 flex-col justify-center gap-6 py-6">
          <div className="mx-auto w-full max-w-xs">
            <SwipeDeck
              cards={remaining}
              superAvailable={superAvailable}
              onVerdict={handleVerdict}
            />
          </div>
          <p className="text-center text-xs text-muted">
            {superAvailable
              ? "Drag to judge — swipe up to play your one superlike"
              : "Superlike spent. Regular yeses from here."}
          </p>
        </div>
      )}
    </main>
  );
}

/**
 * "You're done" — waiting as spectator sport. Live avatars of who's still
 * in their deck, and the host can call it early.
 */
function DoneState({
  room,
  me,
  players,
  online,
  verdicts,
  total,
  onHostAction,
  hostError,
}: {
  room: Room;
  me: Player;
  players: Player[];
  online: Set<string>;
  verdicts: Record<string, Verdict>;
  total: number;
  onHostAction: (action: string) => Promise<void>;
  hostError: string | null;
}) {
  const isHost = me.user_id === room.host_id;
  const still = players.filter((p) => p.id !== me.id && !p.done_voting);
  const yeses = Object.values(verdicts).filter((v) => v !== "no").length;

  return (
    <motion.div
      initial={{ scale: 0.92, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={pop}
      className="flex flex-1 flex-col items-center justify-center gap-8 text-center"
    >
      <div className="flex flex-col gap-2">
        <span className="text-5xl">🎬</span>
        <h2 className="display text-4xl font-bold">That’s your deck</h2>
        <p className="text-muted">
          You said yes to {yeses} of {total}.
        </p>
      </div>

      {still.length > 0 ? (
        <div className="flex flex-col items-center gap-4">
          <div className="flex flex-wrap justify-center gap-3">
            {still.map((p, i) => (
              <motion.div
                key={p.id}
                animate={{ y: [0, -5, 0] }}
                transition={{
                  repeat: Infinity,
                  duration: 1.4,
                  delay: i * 0.18,
                  ease: "easeInOut",
                }}
                className="relative"
              >
                <Avatar name={p.name} size={44} delay={i * 0.05} />
                {online.has(p.id) && (
                  <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-canvas bg-[var(--accent)]" />
                )}
              </motion.div>
            ))}
          </div>
          <p className="text-sm text-muted">
            {still.length === 1
              ? `${still[0].name} is still deciding…`
              : `${still.length} friends are still deciding…`}
          </p>
        </div>
      ) : (
        <p className="animate-pulse text-sm text-muted">
          Everyone’s in — drumroll…
        </p>
      )}

      {hostError && <p className="text-sm text-no">{hostError}</p>}
      {isHost && still.length > 0 && (
        <Button variant="ghost" onClick={() => onHostAction("finish_voting")}>
          Call it — reveal now
        </Button>
      )}
    </motion.div>
  );
}
