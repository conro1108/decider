"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  animate,
  motion,
  useMotionValue,
  useTransform,
  type PanInfo,
} from "framer-motion";
import { Card, OptionCard } from "./Card";
import { Stamp, type Verdict } from "./Stamp";
import { pop, slam, snap } from "@/lib/motion";

export type DeckCard = { id: string; label: string; pitch?: string | null };

/** Where the card was and how fast it was moving when the verdict landed. */
type Grab = { x: number; y: number; vx: number; vy: number };

type Flying = { card: DeckCard; verdict: Verdict; from: Grab };

/** A release commits when distance plus same-direction speed clears this. */
const COMMIT = 130;
const drive = (offset: number, velocity: number) => {
  const dir = Math.sign(offset) || 1;
  return Math.abs(offset) + velocity * dir * 0.25;
};

const ROTATE_RANGE = [-280, 280];
const ROTATE_OUTPUT = [-15, 15];

const STAMP_POS: Record<Verdict, string> = {
  yes: "left-5 top-7",
  no: "right-5 top-7",
  super: "inset-x-0 top-14 flex justify-center",
};

const VERDICT_COLOR: Record<Verdict, string> = {
  yes: "var(--color-yes)",
  no: "var(--color-no)",
  super: "var(--accent)",
};

/**
 * The deck. Top card is live — drag right for yes, left for no, up to spend
 * the superlike — with face-down cards stacked behind and committed cards
 * flying off on their own momentum. Pure UI: hand it the remaining cards,
 * it hands back verdicts (with per-card think time).
 */
export function SwipeDeck({
  cards,
  superAvailable,
  onVerdict,
  empty,
}: {
  cards: DeckCard[];
  superAvailable: boolean;
  onVerdict: (id: string, verdict: Verdict, latencyMs: number) => void;
  empty?: ReactNode;
}) {
  const [flyers, setFlyers] = useState<Flying[]>([]);
  const shownAt = useRef(Date.now());
  const top = cards[0];
  const topId = top?.id;
  useEffect(() => {
    shownAt.current = Date.now();
  }, [topId]);

  function commit(card: DeckCard, verdict: Verdict, from: Grab) {
    if (flyers.some((f) => f.card.id === card.id)) return;
    setFlyers((f) => [...f, { card, verdict, from }]);
    onVerdict(card.id, verdict, Math.max(0, Date.now() - shownAt.current));
  }

  return (
    <div className="flex w-full flex-col items-center gap-7">
      <div className="relative w-full" style={{ aspectRatio: "3 / 4" }}>
        {cards.length === 0 && empty}
        {cards
          .slice(0, 3)
          .map((card, i) =>
            i === 0 ? (
              <TopCard
                key={card.id}
                card={card}
                superAvailable={superAvailable}
                onCommit={(verdict, grab) => commit(card, verdict, grab)}
              />
            ) : (
              // Face down until it's your turn — one card at a time means it.
              <motion.div
                key={card.id}
                initial={{ scale: 0.9 - i * 0.05, y: 24 + i * 12, opacity: 0 }}
                animate={{ scale: 1 - i * 0.05, y: i * 12, opacity: 1 }}
                transition={snap}
                className="pointer-events-none absolute inset-0"
                style={{ zIndex: 10 - i }}
              >
                <Card className="flex h-full w-full items-center justify-center">
                  <span className="display text-3xl font-bold text-ink/10">?</span>
                </Card>
              </motion.div>
            ),
          )
          .reverse()}
        {flyers.map((f) => (
          <Flyer
            key={f.card.id}
            {...f}
            onDone={() =>
              setFlyers((fs) => fs.filter((x) => x.card.id !== f.card.id))
            }
          />
        ))}
      </div>

      {top && (
        <div className="flex items-center gap-3">
          <VerdictButton
            verdict="no"
            onClick={() => commit(top, "no", { x: 0, y: 0, vx: -900, vy: 0 })}
          />
          {superAvailable && (
            <VerdictButton
              verdict="super"
              onClick={() => commit(top, "super", { x: 0, y: 0, vx: 0, vy: -900 })}
            />
          )}
          <VerdictButton
            verdict="yes"
            onClick={() => commit(top, "yes", { x: 0, y: 0, vx: 900, vy: 0 })}
          />
        </div>
      )}
    </div>
  );
}

function TopCard({
  card,
  superAvailable,
  onCommit,
}: {
  card: DeckCard;
  superAvailable: boolean;
  onCommit: (verdict: Verdict, grab: Grab) => void;
}) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useTransform(x, ROTATE_RANGE, ROTATE_OUTPUT);

  // An upward pull silences the horizontal stamps, so a diagonal drag always
  // reads as exactly one intent.
  const ramp = (v: number) => Math.min(1, Math.max(0, (v - 28) / 92));
  const upIntent = (xv: number, yv: number) =>
    superAvailable && -yv > Math.abs(xv);
  const yesOpacity = useTransform([x, y], ([xv, yv]: number[]) =>
    upIntent(xv, yv) ? 0 : ramp(xv),
  );
  const noOpacity = useTransform([x, y], ([xv, yv]: number[]) =>
    upIntent(xv, yv) ? 0 : ramp(-xv),
  );
  const superOpacity = useTransform([x, y], ([xv, yv]: number[]) =>
    upIntent(xv, yv) ? ramp(-yv) : 0,
  );

  function onDragEnd(_: unknown, info: PanInfo) {
    const { offset, velocity } = info;
    const grab: Grab = {
      x: x.get(),
      y: y.get(),
      vx: velocity.x,
      vy: velocity.y,
    };
    const upDominant = -offset.y > Math.abs(offset.x);
    if (
      superAvailable &&
      upDominant &&
      -offset.y > 40 &&
      drive(-offset.y, -velocity.y) > COMMIT
    ) {
      return onCommit("super", grab);
    }
    if (
      !upDominant &&
      Math.abs(offset.x) > 40 &&
      drive(offset.x, velocity.x) > COMMIT
    ) {
      return onCommit(offset.x > 0 ? "yes" : "no", grab);
    }
    animate(x, 0, snap);
    animate(y, 0, snap);
  }

  return (
    <motion.div
      initial={{ scale: 0.95, y: 12 }}
      animate={{ scale: 1, y: 0 }}
      transition={pop}
      className="absolute inset-0"
      style={{ zIndex: 20 }}
    >
      <motion.div
        drag
        // Down (and up, once the superlike is spent) is a dead end — let the
        // card pull a little so it feels held, not locked.
        dragConstraints={{
          top: superAvailable ? -9999 : 0,
          bottom: 0,
          left: -9999,
          right: 9999,
        }}
        dragElastic={0.35}
        onDragEnd={onDragEnd}
        style={{ x, y, rotate }}
        className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
      >
        <OptionCard label={card.label} pitch={card.pitch ?? undefined} className="h-full" />
        <motion.div
          style={{ opacity: yesOpacity }}
          className={`pointer-events-none absolute ${STAMP_POS.yes}`}
        >
          <Stamp verdict="yes" />
        </motion.div>
        <motion.div
          style={{ opacity: noOpacity }}
          className={`pointer-events-none absolute ${STAMP_POS.no}`}
        >
          <Stamp verdict="no" />
        </motion.div>
        {superAvailable && (
          <motion.div
            style={{ opacity: superOpacity }}
            className={`pointer-events-none absolute ${STAMP_POS.super}`}
          >
            <Stamp verdict="super" />
          </motion.div>
        )}
      </motion.div>
    </motion.div>
  );
}

/**
 * A committed card on its way out. Carries the drag's momentum so release
 * and departure read as one motion; the stamp slams to full size on top.
 */
function Flyer({
  card,
  verdict,
  from,
  onDone,
}: Flying & { onDone: () => void }) {
  const x = useMotionValue(from.x);
  const y = useMotionValue(from.y);
  const rotate = useTransform(x, ROTATE_RANGE, ROTATE_OUTPUT);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const fling = { type: "spring" as const, stiffness: 170, damping: 26 };
    if (verdict === "super") {
      animate(y, -h * 0.9, { ...fling, velocity: from.vy });
      animate(x, from.x * 0.4, fling);
    } else {
      const dir = verdict === "yes" ? 1 : -1;
      animate(x, dir * Math.max(w * 0.75, 420), { ...fling, velocity: from.vx });
      animate(y, from.y + from.vy * 0.12 + 40, { ...fling, velocity: from.vy });
    }
    const t = setTimeout(() => done.current(), 550);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <motion.div
      className="pointer-events-none absolute inset-0"
      style={{ x, y, rotate, zIndex: 30 }}
    >
      <OptionCard label={card.label} pitch={card.pitch ?? undefined} className="h-full" />
      <motion.div
        initial={{ scale: 1.5, opacity: 1 }}
        animate={{ scale: 1 }}
        transition={slam}
        className={`absolute ${STAMP_POS[verdict]}`}
      >
        <Stamp verdict={verdict} />
      </motion.div>
    </motion.div>
  );
}

/** Tap fallback for the gesture-shy (and for laptops). Same flight path. */
function VerdictButton({
  verdict,
  onClick,
}: {
  verdict: Verdict;
  onClick: () => void;
}) {
  const color = VERDICT_COLOR[verdict];
  const label = { yes: "YES", no: "NOPE", super: "OH YES" }[verdict];
  return (
    <motion.button
      whileTap={{ scale: 0.88 }}
      whileHover={{ scale: 1.05 }}
      transition={snap}
      onClick={onClick}
      className="display cursor-pointer rounded-[var(--radius-chip)] border-2 bg-surface px-4 py-2 text-base font-bold tracking-wide"
      style={{ color, borderColor: color, boxShadow: `3px 3px 0 color-mix(in srgb, ${color} 30%, transparent)` }}
    >
      {label}
    </motion.button>
  );
}
