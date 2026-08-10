"use client";

import { motion, type HTMLMotionProps } from "framer-motion";
import { snap } from "@/lib/motion";

type Props = HTMLMotionProps<"button"> & {
  variant?: "primary" | "ghost";
  size?: "md" | "lg";
};

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  ...rest
}: Props) {
  const base =
    "display inline-flex items-center justify-center font-semibold select-none cursor-pointer rounded-[var(--radius-chip)] transition-colors";
  const sizes = {
    md: "px-5 py-2.5 text-base",
    lg: "px-7 py-4 text-xl rounded-[20px]",
  };
  const variants = {
    primary:
      "bg-[var(--accent)] text-[var(--accent-ink)] shadow-[0_0_24px_var(--accent-soft)]",
    ghost:
      "bg-surface text-ink border border-line hover:border-[var(--accent)]",
  };
  return (
    <motion.button
      whileTap={{ scale: 0.96 }}
      whileHover={{ scale: 1.02 }}
      transition={snap}
      className={`${base} ${sizes[size]} ${variants[variant]} ${className}`}
      {...rest}
    />
  );
}
