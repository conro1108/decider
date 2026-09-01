"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Logo } from "@/components/Logo";
import { ShareSheet } from "@/components/ShareSheet";
import { pop, snap } from "@/lib/motion";
import {
  ensureSignedIn,
  roomMascot,
  supabase,
  type Matchup,
  type Option,
  type Player,
  type Room,
  type RoomPeek,
} from "@/lib/supabase";
import { BracketRevealScreen } from "./BracketRevealScreen";
import { BracketScreen } from "./BracketScreen";
import { RevealScreen } from "./RevealScreen";
import { SubmitScreen } from "./SubmitScreen";
import { SwipeScreen } from "./SwipeScreen";

const NAME_IDEAS = [
  "Snack Captain",
  "Chaos Goblin",
  "The Tiebreaker",
  "Vibes Officer",
  "Hungry Ghost",
  "Lil Decider",
  "Fence Sitter",
  "Main Character",
];

type State =
  | { kind: "loading" }
  | { kind: "notfound" }
  | { kind: "join"; peek: RoomPeek; error?: string }
  | { kind: "member"; room: Room; me: Player };

/**
 * Everything at /r/CODE: the join gate if you're not in yet, the lobby once
 * you are. Later phases get placeholder screens until steps 4–6 build them.
 */
export function RoomClient({ code }: { code: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [players, setPlayers] = useState<Player[]>([]);
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [options, setOptions] = useState<Option[]>([]);
  const [matchups, setMatchups] = useState<Matchup[]>([]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [hostError, setHostError] = useState<string | null>(null);
  const autoOpened = useRef(false);

  const refreshPlayers = useCallback(async (roomId: string) => {
    const { data } = await supabase
      .from("players")
      .select("*")
      .eq("room_id", roomId)
      .order("joined_at");
    if (data) setPlayers(data);
  }, []);

  // The whole bracket is at most a few dozen rows, so any matchup event just
  // refetches the lot — no INSERT/UPDATE bookkeeping to get subtly wrong.
  const refreshMatchups = useCallback(async (roomId: string) => {
    const { data } = await supabase
      .from("matchups")
      .select("*")
      .eq("room_id", roomId)
      .order("round")
      .order("slot");
    if (data) setMatchups(data);
  }, []);

  const enter = useCallback(
    async (room: Room, me: Player) => {
      setState({ kind: "member", room, me });
      await refreshPlayers(room.id);
      const { data: opts } = await supabase
        .from("options")
        .select("*")
        .eq("room_id", room.id)
        .order("created_at");
      if (opts) setOptions(opts);
      if (room.mode === "bracket") await refreshMatchups(room.id);
    },
    [refreshPlayers, refreshMatchups],
  );

  // Figure out who we are and whether we're in.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const uid = await ensureSignedIn();
        const { data: rooms } = await supabase
          .from("rooms")
          .select("*")
          .eq("code", code);
        if (cancelled) return;
        const room = rooms?.[0] as Room | undefined;
        if (room) {
          const { data: mine } = await supabase
            .from("players")
            .select("*")
            .eq("room_id", room.id)
            .eq("user_id", uid);
          if (!cancelled && mine?.[0]) return void enter(room, mine[0]);
        }
        const { data: peek } = await supabase.rpc("peek_room", { p_code: code });
        if (cancelled) return;
        setState(peek ? { kind: "join", peek } : { kind: "notfound" });
      } catch {
        if (!cancelled) setState({ kind: "notfound" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, enter]);

  const roomId = state.kind === "member" ? state.room.id : null;
  const meId = state.kind === "member" ? state.me.id : null;
  const meName = state.kind === "member" ? state.me.name : null;

  // Live roster + phase changes + submissions counter.
  useEffect(() => {
    if (!roomId) return;
    const ch = supabase
      .channel(`room-db:${roomId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "decider", table: "players", filter: `room_id=eq.${roomId}` },
        () => refreshPlayers(roomId),
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "decider", table: "rooms", filter: `id=eq.${roomId}` },
        (payload) =>
          setState((s) =>
            s.kind === "member" ? { ...s, room: payload.new as Room } : s,
          ),
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "decider", table: "options", filter: `room_id=eq.${roomId}` },
        (payload) =>
          setOptions((os) =>
            os.some((o) => o.id === (payload.new as Option).id)
              ? os
              : [...os, payload.new as Option],
          ),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "decider", table: "matchups", filter: `room_id=eq.${roomId}` },
        () => refreshMatchups(roomId),
      )
      .subscribe();
    return () => void supabase.removeChannel(ch);
  }, [roomId, refreshPlayers, refreshMatchups]);

  // Presence: who's actually here right now (vs. joined once and left).
  useEffect(() => {
    if (!roomId || !meId) return;
    const ch = supabase.channel(`room-here:${roomId}`, {
      config: { presence: { key: meId } },
    });
    ch.on("presence", { event: "sync" }, () =>
      setOnline(new Set(Object.keys(ch.presenceState()))),
    ).subscribe((status) => {
      if (status === "SUBSCRIBED") ch.track({ name: meName });
    });
    return () => void supabase.removeChannel(ch);
  }, [roomId, meId, meName]);

  // Phones lock, sockets die, realtime misses what it misses. A full refetch
  // heals everything, because every screen re-derives itself from these rows.
  const resync = useCallback(async () => {
    if (!roomId || document.visibilityState !== "visible") return;
    const { data } = await supabase.from("rooms").select("*").eq("id", roomId);
    const room = data?.[0] as Room | undefined;
    if (!room) return; // swept or offline — nothing sensible to show anyway
    setState((s) => (s.kind === "member" ? { ...s, room } : s));
    await refreshPlayers(roomId);
    const { data: opts } = await supabase
      .from("options")
      .select("*")
      .eq("room_id", roomId)
      .order("created_at");
    if (opts) setOptions(opts);
    if (room.mode === "bracket") await refreshMatchups(roomId);
  }, [roomId, refreshPlayers, refreshMatchups]);

  // Wake-up triggers, plus a slow poll while the game's on: the flip to
  // `revealed` is the LAST event of a room, so a quietly-dead channel at that
  // moment has no later event to heal from — only the poll catches it.
  const phase = state.kind === "member" ? state.room.phase : null;
  useEffect(() => {
    if (!roomId) return;
    document.addEventListener("visibilitychange", resync);
    window.addEventListener("focus", resync);
    window.addEventListener("online", resync);
    const iv =
      phase !== "revealed" ? setInterval(resync, 12000) : undefined;
    return () => {
      document.removeEventListener("visibilitychange", resync);
      window.removeEventListener("focus", resync);
      window.removeEventListener("online", resync);
      if (iv) clearInterval(iv);
    };
  }, [roomId, phase, resync]);

  // Host-gone watch: presence says the host's phone left and stayed gone.
  // 20s of absence before anyone gets offered the wheel — a locked phone
  // coming right back shouldn't read as a shipwreck.
  const hostPlayer =
    state.kind === "member"
      ? players.find((p) => p.user_id === state.room.host_id)
      : undefined;
  const hostOnline = hostPlayer ? online.has(hostPlayer.id) : true;
  const [hostGone, setHostGone] = useState(false);
  useEffect(() => {
    if (hostOnline) {
      setHostGone(false);
      return;
    }
    const t = setTimeout(() => setHostGone(true), 20000);
    return () => clearTimeout(t);
  }, [hostOnline]);

  // The host lands here alone with the share sheet already open (VISION.md).
  useEffect(() => {
    if (
      state.kind === "member" &&
      state.me.user_id === state.room.host_id &&
      state.room.phase === "lobby" &&
      players.length === 1 &&
      !autoOpened.current
    ) {
      autoOpened.current = true;
      setSheetOpen(true);
    }
  }, [state, players.length]);

  async function join(name: string) {
    const { data, error } = await supabase.rpc("join_room", {
      p_code: code,
      p_name: name,
    });
    if (error) {
      setState((s) =>
        s.kind === "join"
          ? {
              ...s,
              error: error.message.includes("voting")
                ? "Voting already started — this round's closed."
                : "That didn't work — try again?",
            }
          : s,
      );
      return;
    }
    await enter(data.room, data.player);
  }

  async function hostAction(action: string) {
    if (state.kind !== "member") return;
    setHostError(null);
    const { error } = await supabase.rpc("advance_room", {
      p_room: state.room.id,
      p_action: action,
    });
    if (error) setHostError(error.message);
  }

  if (state.kind === "loading") {
    return (
      <main className="accent-wash flex min-h-dvh items-center justify-center">
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="text-muted"
        >
          One sec…
        </motion.p>
      </main>
    );
  }

  if (state.kind === "notfound") {
    return (
      <main className="accent-wash flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
        <span className="text-5xl">🫥</span>
        <h1 className="display text-3xl font-bold">No room at {code}</h1>
        <p className="text-muted">
          Codes expire after a week — or maybe there's a typo.
        </p>
        <Link href="/" className="font-semibold text-[var(--accent)]">
          Start your own →
        </Link>
      </main>
    );
  }

  if (state.kind === "join") {
    return (
      <JoinScreen code={code} peek={state.peek} error={state.error} onJoin={join} />
    );
  }

  const { room, me } = state;
  const isHost = me.user_id === room.host_id;
  const host = players.find((p) => p.user_id === room.host_id);

  // Everything host-gated stops mattering after the reveal, so the lifeboat
  // only floats before it.
  const rescue = !isHost && hostGone && room.phase !== "revealed" && (
    <HostRescue
      accent={room.accent}
      hostName={host?.name}
      roomId={room.id}
      onClaimed={resync}
    />
  );

  if (room.phase === "submitting") {
    return (
      <>
        <SubmitScreen
          room={room}
          me={me}
          players={players}
          options={options}
          onHostAction={hostAction}
          hostError={hostError}
        />
        {rescue}
      </>
    );
  }

  if (room.phase === "voting" && room.mode === "swipe") {
    return (
      <>
        <SwipeScreen
          room={room}
          me={me}
          players={players}
          options={options}
          online={online}
          onHostAction={hostAction}
          hostError={hostError}
        />
        {rescue}
      </>
    );
  }

  if (room.phase === "revealed" && room.mode === "swipe") {
    return <RevealScreen room={room} players={players} options={options} />;
  }

  if (room.phase === "voting" && room.mode === "bracket") {
    return (
      <>
        <BracketScreen
          room={room}
          me={me}
          players={players}
          options={options}
          matchups={matchups}
          onHostAction={hostAction}
          hostError={hostError}
        />
        {rescue}
      </>
    );
  }

  if (room.phase === "revealed" && room.mode === "bracket") {
    return (
      <BracketRevealScreen
        room={room}
        players={players}
        options={options}
        matchups={matchups}
      />
    );
  }

  const enough = options.length >= (room.mode === "bracket" ? 2 : 1);

  return (
    <main
      data-accent={room.accent}
      className="accent-wash mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-36 pt-10"
    >
      {rescue}
      <header className="flex flex-col items-center gap-3 text-center">
        <span className="text-4xl">{roomMascot(room.code)}</span>
        <h1 className="display text-[clamp(2rem,8vw,2.75rem)] font-bold leading-[1.05]">
          {room.question}
        </h1>
        <button
          onClick={() => setSheetOpen(true)}
          className="display rounded-[var(--radius-chip)] border border-line bg-surface px-4 py-1.5 text-lg font-bold tracking-[0.25em] text-[var(--accent)]"
        >
          {room.code}
        </button>
        <p className="text-sm text-muted">
          {room.mode === "swipe" ? "Swipe mode" : "Bracket mode"} ·{" "}
          {options.length > 0
            ? `${options.length} option${options.length === 1 ? "" : "s"} ready`
            : "no options yet"}
        </p>
      </header>

      <section className="mt-10 flex flex-wrap items-start justify-center gap-x-5 gap-y-6">
        <AnimatePresence>
          {players.map((p, i) => (
            <motion.div
              key={p.id}
              layout
              transition={snap}
              className="flex w-16 flex-col items-center gap-1.5"
            >
              <div className="relative">
                <Avatar name={p.name} delay={i * 0.04} />
                {online.has(p.id) && (
                  <motion.span
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={pop}
                    className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-canvas bg-[var(--accent)]"
                  />
                )}
              </div>
              <span className="max-w-full truncate text-xs text-muted">
                {p.id === me.id ? "you" : p.name}
              </span>
            </motion.div>
          ))}
        </AnimatePresence>
      </section>

      <p className="mt-6 text-center text-sm text-muted">
        {players.length === 1
          ? "Just you so far — get that link out."
          : `${players.length} in the room.`}
      </p>

      <div className="fixed inset-x-0 bottom-0 mx-auto flex w-full max-w-md flex-col gap-2 px-5 pb-6 pt-3">
        {hostError && (
          <p className="text-center text-sm text-no">{hostError}</p>
        )}
        {isHost ? (
          <>
            <Button
              size="lg"
              className="w-full"
              onClick={() =>
                hostAction(enough ? "start_voting" : "open_submissions")
              }
            >
              {enough ? "Start voting →" : "Open for pitches →"}
            </Button>
            {enough && (
              <Button
                variant="ghost"
                className="w-full"
                onClick={() => hostAction("open_submissions")}
              >
                Take more pitches first
              </Button>
            )}
          </>
        ) : (
          <p className="animate-pulse text-center text-sm text-muted">
            Waiting on {host ? host.name : "the host"} to kick things off…
          </p>
        )}
      </div>

      <ShareSheet
        code={room.code}
        question={room.question}
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
      />
    </main>
  );
}

/**
 * The lifeboat: presence says the host left and stayed gone, so anyone can
 * take over. claim_host is any-member on the server; this pill is the only
 * thing rationing it.
 */
function HostRescue({
  accent,
  hostName,
  roomId,
  onClaimed,
}: {
  accent: string;
  hostName?: string;
  roomId: string;
  onClaimed: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <motion.div
      data-accent={accent}
      initial={{ y: -60, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={pop}
      className="fixed inset-x-0 top-4 z-30 flex justify-center px-5"
    >
      <div className="flex items-center gap-3 rounded-[var(--radius-chip)] border border-line bg-raised px-4 py-2.5">
        <span className="text-sm text-muted">
          {hostName ?? "The host"}’s gone quiet…
        </span>
        <Button
          className="text-sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const { error } = await supabase.rpc("claim_host", {
              p_room: roomId,
            });
            if (error) console.error("claim_host:", error.message);
            // Don't trust the realtime echo to deliver the crown — the room
            // is already in a "somebody's channel died" situation.
            else await onClaimed();
            setBusy(false);
          }}
        >
          Take the wheel
        </Button>
      </div>
    </motion.div>
  );
}

function JoinScreen({
  code,
  peek,
  error,
  onJoin,
}: {
  code: string;
  peek: RoomPeek;
  error?: string;
  onJoin: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  // Random placeholder picked post-mount — the step-1 hydration trap.
  const [idea, setIdea] = useState(NAME_IDEAS[0]);
  useEffect(() => {
    setIdea(NAME_IDEAS[Math.floor(Math.random() * NAME_IDEAS.length)]);
  }, []);

  // The peek is a snapshot; the server is the truth. A join refused for
  // "voting" means the round closed under us — show the closed screen, not
  // an error under a name box that can't do anything.
  const closed =
    peek.phase === "voting" ||
    peek.phase === "revealed" ||
    error?.includes("closed");

  async function submit() {
    if (!name.trim() || busy) return;
    setBusy(true);
    await onJoin(name.trim());
    setBusy(false);
  }

  return (
    <main
      data-accent={peek.accent}
      className="accent-wash mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-6 px-6 text-center"
    >
      <motion.h2
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={pop}
        className="text-3xl"
      >
        <Logo />
      </motion.h2>
      <div className="flex flex-col gap-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-muted">
          {peek.phase === "revealed"
            ? "This one's settled"
            : "You’ve been summoned to settle"}
        </p>
        <h1 className="display text-[clamp(2.25rem,9vw,3rem)] font-bold leading-[1.05]">
          {peek.question}
        </h1>
        {!closed && (
          <p className="text-sm text-muted">
            {peek.players === 1
              ? "1 friend is already in"
              : `${peek.players} friends are already in`}
          </p>
        )}
      </div>

      {closed ? (
        <>
          {peek.phase === "revealed" && peek.winner ? (
            <p className="text-lg text-ink">
              The winner: <strong className="display">{peek.winner}</strong>
            </p>
          ) : (
            <p className="text-muted">
              Voting’s already underway, so this round is closed to newcomers.
            </p>
          )}
          <Link href="/" className="font-semibold text-[var(--accent)]">
            Start your own →
          </Link>
        </>
      ) : (
        <>
          <label className="flex w-full max-w-xs flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-widest text-muted">
              Your name
            </span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              maxLength={40}
              autoFocus
              placeholder={`e.g. ${idea}`}
              className="w-full rounded-[var(--radius-chip)] border-2 border-ink/30 bg-surface px-4 py-3 text-center text-lg text-ink outline-none placeholder:text-muted/50 focus:border-ink"
            />
          </label>
          {error && <p className="text-sm text-no">{error}</p>}
          <Button
            size="lg"
            className="w-full max-w-xs"
            onClick={submit}
            disabled={busy || !name.trim()}
          >
            {busy ? "Getting you in…" : "I’m in"}
          </Button>
        </>
      )}
    </main>
  );
}
