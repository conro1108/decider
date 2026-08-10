"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/Button";
import { ModeCard } from "@/components/ModeCard";
import { snap } from "@/lib/motion";
import { ACCENTS, type Accent } from "@/lib/accents";
import { ensureSignedIn, supabase, type Mode } from "@/lib/supabase";

/**
 * The landing page IS the create form (VISION.md: "no marketing page in
 * front of it"). Host does the work here so participants do none.
 */
export default function Home() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("swipe");
  const [question, setQuestion] = useState("");
  const [name, setName] = useState("");
  const [seeds, setSeeds] = useState("");
  const [seeding, setSeeding] = useState(false);
  const [anonymous, setAnonymous] = useState(true);
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Random in useState would hydration-mismatch (step-1 trap) — pick post-mount.
  const [accent, setAccent] = useState<Accent>("lime");
  useEffect(() => {
    setAccent(ACCENTS[Math.floor(Math.random() * ACCENTS.length)]);
  }, []);

  async function create() {
    if (!question.trim() || !name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await ensureSignedIn();
      const options = seeds
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 40)
        .map((label) => ({ label: label.slice(0, 80) }));
      const { data, error } = await supabase.rpc("create_room", {
        p_mode: mode,
        p_question: question.trim(),
        p_name: name.trim(),
        p_accent: accent,
        p_options: options,
        p_settings: { anonymous },
      });
      if (error) throw error;
      router.push(`/r/${data.room.code}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn't work — try again?");
      setBusy(false);
    }
  }

  return (
    <main
      data-accent={accent}
      className="accent-wash mx-auto flex min-h-dvh w-full max-w-md flex-col gap-7 px-5 pb-16 pt-12"
    >
      <div className="flex flex-col items-center gap-3">
        <h1 className="text-5xl">
          <Logo />
        </h1>
        <p className="text-sm text-muted">
          Your group can’t decide. Decider can.
        </p>
      </div>

      <label className="flex flex-col gap-2">
        <span className="text-xs font-semibold uppercase tracking-widest text-muted">
          The question
        </span>
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={200}
          placeholder="Where are we eating?"
          className="display w-full rounded-[var(--radius-card)] border border-line bg-surface px-5 py-4 text-2xl font-bold text-ink outline-none placeholder:text-muted/50 focus:border-[var(--accent)]"
        />
      </label>

      <div className="grid grid-cols-2 gap-3">
        <ModeCard
          mode="swipe"
          selected={mode === "swipe"}
          onSelect={() => setMode("swipe")}
        />
        <ModeCard
          mode="bracket"
          selected={mode === "bracket"}
          onSelect={() => setMode("bracket")}
        />
      </div>

      <label className="flex flex-col gap-2">
        <span className="text-xs font-semibold uppercase tracking-widest text-muted">
          Your name
        </span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={40}
          placeholder="Snack Captain"
          className="w-full rounded-[var(--radius-chip)] border border-line bg-surface px-4 py-3 text-ink outline-none placeholder:text-muted/50 focus:border-[var(--accent)]"
        />
      </label>

      {seeding ? (
        <motion.label
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={snap}
          className="flex flex-col gap-2"
        >
          <span className="text-xs font-semibold uppercase tracking-widest text-muted">
            Options — one per line
          </span>
          <textarea
            value={seeds}
            onChange={(e) => setSeeds(e.target.value)}
            rows={4}
            placeholder={"Thai\nPizza\nThat weird soup place"}
            className="w-full rounded-[var(--radius-chip)] border border-line bg-surface px-4 py-3 text-ink outline-none placeholder:text-muted/50 focus:border-[var(--accent)]"
          />
        </motion.label>
      ) : (
        <button
          onClick={() => setSeeding(true)}
          className="self-start text-sm text-muted underline decoration-line underline-offset-4 hover:text-ink"
        >
          + seed some options now (or let everyone pitch)
        </button>
      )}

      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-widest text-muted">
          Who pitched what?
        </span>
        <div className="flex rounded-[var(--radius-chip)] border border-line bg-surface p-1">
          {(
            [
              [true, "Secret till reveal"],
              [false, "Shown"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={label}
              type="button"
              onClick={() => setAnonymous(value)}
              className={`rounded-[10px] px-3 py-1.5 text-xs font-semibold transition-colors ${
                anonymous === value
                  ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                  : "text-muted"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="text-sm text-no">{error}</p>}

      <Button size="lg" onClick={create} disabled={busy} className="w-full">
        {busy ? "Making your room…" : "Create the room"}
      </Button>

      <form
        className="mt-2 flex items-center justify-center gap-2 text-sm text-muted"
        onSubmit={(e) => {
          e.preventDefault();
          if (joinCode.trim()) router.push(`/r/${joinCode.trim().toUpperCase()}`);
        }}
      >
        <span>Got a code?</span>
        <input
          value={joinCode}
          onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
          maxLength={4}
          placeholder="ABCD"
          className="display w-24 rounded-[var(--radius-chip)] border border-line bg-surface px-3 py-1.5 text-center text-lg font-bold tracking-[0.2em] text-ink outline-none placeholder:text-muted/40 focus:border-[var(--accent)]"
        />
        <button type="submit" className="font-semibold text-[var(--accent)]">
          Go →
        </button>
      </form>
    </main>
  );
}
