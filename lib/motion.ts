/**
 * The three springs. Everything the user touches animates with one of these —
 * no ease curves, no durations (VISION.md, "Motion").
 */
import type { Transition } from "framer-motion";

/** UI state changes: selection, layout shifts. Fast, barely bounces. */
export const snap: Transition = { type: "spring", stiffness: 520, damping: 34 };

/** Things that arrive: cards, avatars, dialogs. One confident overshoot. */
export const pop: Transition = {
  type: "spring",
  stiffness: 560,
  damping: 22,
  mass: 0.9,
};

/** Showpiece moments: stamps, reveals. Bouncy enough to feel physical. */
export const slam: Transition = {
  type: "spring",
  stiffness: 650,
  damping: 16,
  mass: 1,
};
