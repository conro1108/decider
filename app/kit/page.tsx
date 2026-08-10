"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ACCENTS, type Accent } from "@/lib/accents";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Stamp } from "@/components/Stamp";
import { Avatar } from "@/components/Avatar";
import { Confetti } from "@/components/Confetti";
import { SwipeDeck, type DeckCard } from "@/components/SwipeDeck";
import type { Verdict } from "@/components/Stamp";
import { BracketOverview } from "@/components/Bracket";
import { Logo } from "@/components/Logo";
import type { Matchup, Option } from "@/lib/supabase";
import { snap, pop, slam } from "@/lib/motion";

const PLAYERS = ["Maya", "Jules", "Sam", "Priya", "Theo"];

const DECK_SAMPLES: DeckCard[] = [
  { id: "d1", label: "Karaoke night", pitch: "you, a mic, and ABBA. think about it." },
  { id: "d2", label: "Tacos, obviously" },
  { id: "d3", label: "Movie marathon", pitch: "pajamas mandatory" },
  { id: "d4", label: "Bowling" },
];

// A settled semifinal bracket so the overview shows every cell state:
// winners, losers, a bye, the live matchup, and a still-empty final.
const opt = (id: string, label: string): Option => ({
  id,
  room_id: "kit",
  label,
  pitch: null,
  submitted_by: null,
  created_at: "",
});
const BRACKET_OPTIONS: Option[] = [
  opt("o1", "Karaoke night"),
  opt("o2", "Tacos, obviously"),
  opt("o3", "Movie marathon"),
  opt("o4", "Bowling"),
  opt("o5", "Escape room"),
];
const mu = (
  round: number,
  slot: number,
  rest: Partial<Matchup>,
): Matchup => ({
  id: `m${round}-${slot}`,
  room_id: "kit",
  round,
  slot,
  option_a: null,
  option_b: null,
  winner: null,
  status: "pending",
  ends_at: null,
  revoted: false,
  votes_a: 0,
  votes_b: 0,
  votes_count: 0,
  ...rest,
});
const BRACKET_MATCHUPS: Matchup[] = [
  mu(1, 0, { option_a: "o1", option_b: "o2", winner: "o2", status: "done", votes_a: 1, votes_b: 4 }),
  mu(1, 1, { option_a: "o3", option_b: "o4", winner: "o3", status: "done", votes_a: 3, votes_b: 2 }),
  mu(1, 2, { option_a: "o5", status: "done", winner: "o5" }),
  mu(1, 3, {}),
  mu(2, 0, { option_a: "o2", option_b: "o3", status: "live" }),
  mu(2, 1, { option_a: "o5" }),
  mu(3, 0, {}),
];

function ConfettiDemo() {
  const [burst, setBurst] = useState(0);
  return (
    <div>
      {burst > 0 && <Confetti key={burst} />}
      <Button variant="ghost" onClick={() => setBurst((b) => b + 1)}>
        Pop it off
      </Button>
    </div>
  );
}

/** The real deck (step 5), dealt with sample cards so physics tune here. */
function DeckDemo() {
  const [gone, setGone] = useState<Record<string, Verdict>>({});
  const cards = DECK_SAMPLES.filter((c) => !(c.id in gone));
  return (
    <div className="mx-auto w-72 py-4">
      <SwipeDeck
        cards={cards}
        superAvailable={!Object.values(gone).includes("super")}
        onVerdict={(id, v) => setGone((g) => ({ ...g, [id]: v }))}
        empty={
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4">
            <p className="text-muted">That’s the deck.</p>
            <Button variant="ghost" onClick={() => setGone({})}>
              Deal again
            </Button>
          </div>
        }
      />
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-5">
      <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-muted">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function Kit() {
  const [accent, setAccent] = useState<Accent>("lime");

  // ?accent=violet lets tools/shot.mjs capture each accent without clicks.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("accent");
    if (ACCENTS.includes(q as Accent)) setAccent(q as Accent);
  }, []);
  const [springKey, setSpringKey] = useState(0);

  return (
    <main
      data-accent={accent}
      className="accent-wash min-h-dvh px-6 py-14 sm:px-12"
    >
      <div className="mx-auto max-w-3xl space-y-16">
        <header className="space-y-2">
          <h1 className="display text-6xl font-bold">Kit</h1>
          <p className="text-muted">
            The pieces everything else is made of. If it looks wrong here, it
            is wrong everywhere.
          </p>
        </header>

        <Section title="Room accent">
          <div className="flex gap-3">
            {ACCENTS.map((a) => (
              <button
                key={a}
                data-accent={a}
                onClick={() => setAccent(a)}
                className={`h-12 w-12 cursor-pointer rounded-full bg-[var(--accent)] transition-transform hover:scale-110 ${
                  a === accent
                    ? "ring-2 ring-ink ring-offset-4 ring-offset-canvas"
                    : ""
                }`}
                aria-label={a}
              />
            ))}
          </div>
        </Section>

        <Section title="Logo">
          <div className="py-6 text-6xl">
            <Logo />
          </div>
        </Section>

        <Section title="Type">
          <div className="space-y-3">
            <p className="display text-[clamp(3rem,8vw,5rem)] font-bold leading-none">
              Tacos, obviously
            </p>
            <p className="display text-3xl font-semibold">
              Where are we eating?
            </p>
            <p className="text-base text-ink">
              Body text is Inter. Short, warm, a little cheeky.
            </p>
            <p className="text-sm text-muted">
              3 friends are still deciding…
            </p>
          </div>
        </Section>

        <Section title="Buttons">
          <div className="flex flex-wrap items-center gap-4">
            <Button size="lg">Start a room</Button>
            <Button>Close submissions</Button>
            <Button variant="ghost">Nudge them</Button>
          </div>
        </Section>

        <Section title="Swipe deck — deal yourself in">
          <DeckDemo />
        </Section>

        <Section title="Stamps">
          <div className="flex flex-wrap items-center gap-8 py-2">
            <Stamp verdict="yes" />
            <Stamp verdict="no" />
            <Stamp verdict="super" />
          </div>
        </Section>

        <Section title="Bracket overview">
          <BracketOverview
            matchups={BRACKET_MATCHUPS}
            options={BRACKET_OPTIONS}
          />
        </Section>

        <Section title="Presence">
          <Card className="flex items-center gap-3 p-6">
            {PLAYERS.map((name, i) => (
              <Avatar key={name} name={name} delay={i * 0.12} />
            ))}
            <span className="ml-2 text-sm text-muted">
              Maya and 4 friends are here
            </span>
          </Card>
        </Section>

        <Section title="Confetti — the reveal's showpiece">
          <ConfettiDemo />
        </Section>

        <Section title="Springs">
          <div className="flex items-center gap-6">
            {(
              [
                ["snap", snap],
                ["pop", pop],
                ["slam", slam],
              ] as const
            ).map(([name, spring]) => (
              <div key={name} className="space-y-2 text-center">
                <motion.div
                  key={springKey}
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={spring}
                  className="h-16 w-16 rounded-[var(--radius-chip)] bg-[var(--accent)]"
                />
                <p className="text-xs text-muted">{name}</p>
              </div>
            ))}
            <Button variant="ghost" onClick={() => setSpringKey((k) => k + 1)}>
              Replay
            </Button>
          </div>
        </Section>
      </div>
    </main>
  );
}
