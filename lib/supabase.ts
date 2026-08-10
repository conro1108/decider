import { createClient } from "@supabase/supabase-js";
import type { Accent } from "./accents";

/**
 * The browser client, pointed at the `decider` schema. The publishable key
 * ships to every visitor by design; RLS is the actual security boundary.
 */
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  { db: { schema: "decider" } },
);

/**
 * Invisible auth (VISION.md: "Anonymous Supabase auth happens invisibly
 * underneath"). Returns the user id; safe to call repeatedly.
 */
export async function ensureSignedIn(): Promise<string> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (session) return session.user.id;
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error || !data.user) throw error ?? new Error("anonymous sign-in failed");
  return data.user.id;
}

export type Mode = "swipe" | "bracket";
export type Phase = "lobby" | "submitting" | "voting" | "revealed";

export type Room = {
  id: string;
  code: string;
  mode: Mode;
  question: string;
  phase: Phase;
  accent: Accent;
  host_id: string;
  settings: { anonymous: boolean; timer_seconds: number };
  winner_option: string | null;
  created_at: string;
};

export type Player = {
  id: string;
  room_id: string;
  user_id: string;
  name: string;
  done_voting: boolean;
  joined_at: string;
};

export type Option = {
  id: string;
  room_id: string;
  label: string;
  pitch: string | null;
  submitted_by: string | null;
  created_at: string;
};

export type MatchupStatus = "pending" | "live" | "tiebreak" | "done";

export type Matchup = {
  id: string;
  room_id: string;
  round: number;
  slot: number;
  option_a: string | null;
  option_b: string | null;
  winner: string | null;
  status: MatchupStatus;
  ends_at: string | null;
  revoted: boolean;
  votes_a: number;
  votes_b: number;
  votes_count: number;
};

export type RoomPeek = {
  question: string;
  mode: Mode;
  accent: Accent;
  phase: Phase;
  players: number;
  winner: string | null; // label, only once revealed
};

/** Every room gets a mascot — derived from the code so everyone sees the same one. */
const MASCOTS = ["🍕", "🎯", "🎲", "🌮", "🎬", "🕹️", "🍜", "🎳", "🦞", "🛸", "🏆", "🍿"];
export function roomMascot(code: string): string {
  let h = 0;
  for (const c of code) h = (h * 31 + c.charCodeAt(0)) % 997;
  return MASCOTS[h % MASCOTS.length];
}
