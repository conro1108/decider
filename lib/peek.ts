import type { RoomPeek } from "./supabase";

/**
 * Server-side peek_room, for metadata and the OG image — plain fetch to
 * PostgREST because the browser client (and its auth machinery) has no
 * business in a metadata route. Anonymous by design: peek_room is the
 * public face of a room.
 */
export async function peekRoom(code: string): Promise<RoomPeek | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  try {
    const res = await fetch(`${url}/rest/v1/rpc/peek_room`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        // PostgREST routes to `public` unless told the schema explicitly.
        "Content-Profile": "decider",
      },
      body: JSON.stringify({ p_code: code }),
      cache: "no-store",
    });
    if (!res.ok) return null;
    return ((await res.json()) as RoomPeek | null) ?? null;
  } catch {
    return null;
  }
}
