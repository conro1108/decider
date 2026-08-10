"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import QRCode from "react-qr-code";
import { Button } from "./Button";
import { snap } from "@/lib/motion";

/**
 * The bottom sheet that gets people in the room: big code, QR, one-tap
 * share/copy. Opens automatically for a fresh host.
 */
export function ShareSheet({
  code,
  question,
  open,
  onClose,
}: {
  code: string;
  question: string;
  open: boolean;
  onClose: () => void;
}) {
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    setUrl(`${window.location.origin}/r/${code}`);
  }, [code]);

  const canShare = typeof navigator !== "undefined" && !!navigator.share;

  async function share() {
    try {
      await navigator.share({ title: "Decider", text: question, url });
    } catch {
      // user closed the sheet; nothing to do
    }
  }

  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-ink/45"
          />
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={snap}
            className="fixed inset-x-0 bottom-0 z-40 mx-auto flex w-full max-w-md flex-col items-center gap-5 rounded-t-[var(--radius-card)] border-2 border-b-0 border-ink bg-surface px-6 pb-8 pt-5"
          >
            <div className="h-1 w-10 rounded-full bg-ink/20" />
            <p className="text-sm text-muted">Get your people in here</p>
            <span className="display text-6xl font-bold tracking-[0.18em] text-[var(--accent)]">
              {code}
            </span>
            {url && (
              <div className="rounded-[var(--radius-chip)] border-2 border-ink bg-white p-3">
                <QRCode value={url} size={144} fgColor="#1c180f" bgColor="#ffffff" />
              </div>
            )}
            <div className="flex w-full gap-2">
              <Button className="flex-1" onClick={canShare ? share : copy}>
                {canShare ? "Share the link" : copied ? "Copied!" : "Copy the link"}
              </Button>
              {canShare && (
                <Button variant="ghost" onClick={copy}>
                  {copied ? "Copied!" : "Copy"}
                </Button>
              )}
            </div>
            <button onClick={onClose} className="text-sm text-muted">
              Done
            </button>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
