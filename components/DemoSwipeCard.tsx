"use client";

import {
  motion,
  useMotionValue,
  useTransform,
  animate,
} from "framer-motion";
import { OptionCard } from "./Card";
import { Stamp } from "./Stamp";
import { snap } from "@/lib/motion";

/**
 * Kit demo of the swipe gesture: drag to tilt the card and fade in the
 * stamp, release inside the threshold to spring back. The real deck
 * (step 5) owns commit/fly-off; this exists so the physics have a home
 * to be tuned in from day one.
 */
export function DemoSwipeCard({
  label,
  pitch,
}: {
  label: string;
  pitch?: string;
}) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-200, 200], [-12, 12]);
  const yesOpacity = useTransform(x, [40, 140], [0, 1]);
  const noOpacity = useTransform(x, [-40, -140], [0, 1]);

  return (
    <motion.div
      drag="x"
      style={{ x, rotate }}
      dragElastic={0.8}
      onDragEnd={() => animate(x, 0, snap)}
      className="relative w-64 cursor-grab touch-none active:cursor-grabbing"
    >
      <OptionCard label={label} pitch={pitch} />
      <motion.div
        style={{ opacity: yesOpacity }}
        className="pointer-events-none absolute left-4 top-6"
      >
        <Stamp verdict="yes" />
      </motion.div>
      <motion.div
        style={{ opacity: noOpacity }}
        className="pointer-events-none absolute right-4 top-6"
      >
        <Stamp verdict="no" />
      </motion.div>
    </motion.div>
  );
}
