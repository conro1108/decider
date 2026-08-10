"use client";

import { motion } from "framer-motion";
import { pop } from "@/lib/motion";

/**
 * A player in the room. Initial on an accent-tinted disc; pops in on a
 * spring because presence is the entertainment (VISION.md, "Joining").
 */
export function Avatar({
  name,
  size = 48,
  delay = 0,
}: {
  name: string;
  size?: number;
  delay?: number;
}) {
  return (
    <motion.div
      initial={{ scale: 0, y: 12 }}
      animate={{ scale: 1, y: 0 }}
      transition={{ ...pop, delay }}
      title={name}
      className="display flex items-center justify-center rounded-full border border-line bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      {name.trim().charAt(0).toUpperCase()}
    </motion.div>
  );
}
