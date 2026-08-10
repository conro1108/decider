"use client";

import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Button } from "@/components/Button";
import { pop } from "@/lib/motion";
import {
  roomMascot,
  supabase,
  type Option,
  type Player,
  type Room,
} from "@/lib/supabase";

/** Deterministic little tilt per card, so the stack reads hand-dealt. */
function tilt(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 1009;
  return ((h % 9) - 4) * 0.6;
}

/**
 * The submission phase: pitch an idea, make your case, watch everyone
 * else's cards stack up live (VISION.md, "Submission phase").
 */
export function SubmitScreen({
  room,
  me,
  players,
  options,
  onHostAction,
  hostError,
}: {
  room: Room;
  me: Player;
  players: Player[];
  options: Option[];
  onHostAction: (action: string) => Promise<void>;
  hostError: string | null;
}) {
  const [label, setLabel] = useState("");
  const [pitch, setPitch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const labelRef = useRef<HTMLInputElement>(null);

  const isHost = me.user_id === room.host_id;
  const host = players.find((p) => p.user_id === room.host_id);
  const anonymous = room.settings.anonymous !== false;
  const enough = options.length >= (room.mode === "bracket" ? 2 : 1);
  const nameOf = (playerId: string | null) =>
    players.find((p) => p.id === playerId)?.name;

  async function submit() {
    if (!label.trim() || busy) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.from("options").insert({
      room_id: room.id,
      label: label.trim().slice(0, 80),
      pitch: pitch.trim().slice(0, 140) || null,
      submitted_by: me.id,
    });
    if (error) {
      setError("That one didn't land — try again?");
    } else {
      // The realtime echo adds it to the stack; just reset the form.
      setLabel("");
      setPitch("");
      labelRef.current?.focus();
    }
    setBusy(false);
  }

  return (
    <main
      data-accent={room.accent}
      className="accent-wash mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-5 pb-40 pt-10"
    >
      <header className="flex flex-col items-center gap-1.5 text-center">
        <span className="text-3xl">{roomMascot(room.code)}</span>
        <h1 className="display text-2xl font-bold leading-tight">
          {room.question}
        </h1>
        <p className="text-sm text-muted">
          {anonymous
            ? "Pitches are secret till the reveal 🤫"
            : "Names on pitches — own it"}
        </p>
      </header>

      <section className="flex flex-col gap-2 rounded-[var(--radius-card)] border border-line bg-surface p-4 shadow-[inset_0_0_40px_var(--accent-soft)]">
        <input
          ref={labelRef}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          maxLength={80}
          autoFocus
          placeholder="Pitch an idea"
          className="display w-full bg-transparent text-2xl font-bold text-ink outline-none placeholder:text-muted/50"
        />
        <input
          value={pitch}
          onChange={(e) => setPitch(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          maxLength={140}
          placeholder="why though? (optional)"
          className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-muted/40"
        />
        {error && <p className="text-sm text-no">{error}</p>}
        <Button
          onClick={submit}
          disabled={busy || !label.trim()}
          className="mt-1 self-end"
        >
          Pitch it →
        </Button>
      </section>

      <section className="flex flex-col gap-3">
        <p className="text-center text-xs font-semibold uppercase tracking-widest text-muted">
          {options.length === 0
            ? "No pitches yet — someone go first"
            : `${options.length} pitch${options.length === 1 ? "" : "es"} on the table`}
        </p>
        <AnimatePresence initial={false}>
          {[...options].reverse().map((o) => {
            const mine = o.submitted_by === me.id;
            const byline = mine
              ? "you"
              : !anonymous
                ? nameOf(o.submitted_by)
                : undefined;
            return (
              <motion.div
                key={o.id}
                layout
                initial={{ opacity: 0, y: -18, scale: 0.92, rotate: 0 }}
                animate={{ opacity: 1, y: 0, scale: 1, rotate: tilt(o.id) }}
                transition={pop}
                className="rounded-[var(--radius-chip)] border border-line bg-surface px-5 py-3.5"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="display text-xl font-bold leading-snug">
                    {o.label}
                  </span>
                  {byline && (
                    <span className="shrink-0 text-xs text-[var(--accent)]">
                      {byline}
                    </span>
                  )}
                </div>
                {o.pitch && (
                  <p className="mt-0.5 text-sm text-muted">“{o.pitch}”</p>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>
      </section>

      <div className="fixed inset-x-0 bottom-0 mx-auto flex w-full max-w-md flex-col gap-2 px-5 pb-6 pt-3">
        {hostError && <p className="text-center text-sm text-no">{hostError}</p>}
        {isHost ? (
          <>
            <Button
              size="lg"
              className="w-full"
              disabled={!enough}
              onClick={() => onHostAction("start_voting")}
            >
              Close submissions — vote! →
            </Button>
            {!enough && (
              <p className="text-center text-xs text-muted">
                {room.mode === "bracket"
                  ? "A bracket needs at least two pitches."
                  : "Need at least one pitch to vote on."}
              </p>
            )}
          </>
        ) : (
          <p className="animate-pulse text-center text-sm text-muted">
            {host ? host.name : "The host"} closes the floor when everyone’s in…
          </p>
        )}
      </div>
    </main>
  );
}
