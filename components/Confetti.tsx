"use client";

import { useMemo } from "react";
import { motion } from "framer-motion";

/**
 * One celebratory burst in the room's colors — rains once and is gone.
 * This is the reveal's showpiece; don't let it loop and don't reuse it
 * anywhere quieter.
 */
export function Confetti({ count = 44 }: { count?: number }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        id: i,
        x: Math.random() * 100,
        drift: (Math.random() - 0.5) * 26,
        delay: Math.random() * 0.5,
        duration: 2.4 + Math.random() * 1.6,
        size: 6 + Math.random() * 8,
        rotate: Math.random() * 360,
        color:
          i % 5 === 4
            ? "var(--color-ink)"
            : i % 2
              ? "var(--accent)"
              : "var(--accent-2)",
      })),
    [count],
  );

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
    >
      {pieces.map((p) => (
        <motion.span
          key={p.id}
          initial={{ x: `${p.x}vw`, y: "-6vh", rotate: p.rotate, opacity: 1 }}
          animate={{
            x: `${p.x + p.drift}vw`,
            y: "108vh",
            rotate: p.rotate + 620,
            opacity: [1, 1, 0.85],
          }}
          transition={{ duration: p.duration, delay: p.delay, ease: "linear" }}
          className="absolute left-0 top-0 rounded-[2px]"
          style={{
            width: p.size,
            height: p.size * 0.55,
            backgroundColor: p.color,
          }}
        />
      ))}
    </div>
  );
}
