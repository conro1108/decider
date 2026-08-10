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
    "display inline-flex items-center justify-center font-bold select-none cursor-pointer rounded-[var(--radius-chip)] border-2 transition-colors";
  const sizes = {
    md: "px-5 py-2.5 text-base",
    lg: "px-7 py-4 text-xl rounded-[18px]",
  };
  const variants = {
    primary:
      "bg-[var(--accent)] text-[var(--accent-ink)] border-ink print-shadow-hard",
    ghost: "bg-surface text-ink border-ink/25 hover:border-ink",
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
