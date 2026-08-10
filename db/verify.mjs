#!/usr/bin/env node
// Prove the schema still enforces what it claims to. Run after `npm run db:push`.
//
// Not part of any vitest suite: it needs the network and the live shared
// database. But this file *is* the step-2 test harness — the state machine and
// RLS are the only real logic in the app, and neither typechecks. It walks a
// full swipe room and a full bracket room (bye, early advance, idempotent
// re-advance, tie → sudden death → captain's call) with throwaway anonymous
// users, deleted at the end.

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

const env = {};
for (const line of readFileSync(join(homedir(), "projects", ".supabase.env"), "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const { SUPABASE_URL: URL_, SUPABASE_PUBLISHABLE_KEY: KEY, SUPABASE_SECRET_KEY: SECRET } = env;

let failures = 0;
const users = [];

async function signInAnonymously(label) {
  const res = await fetch(`${URL_}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: KEY, "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  const body = await res.json();
  if (!body.access_token) throw new Error(`${label} sign-in failed: ${JSON.stringify(body)}`);
  users.push(body.user.id);
  return { token: body.access_token, id: body.user.id };
}

function rest(user, path, opts = {}) {
  return fetch(`${URL_}/rest/v1/${path}`, {
    ...opts,
    headers: {
      apikey: KEY,
      Authorization: `Bearer ${user.token}`,
      "Content-Type": "application/json",
      "Accept-Profile": "decider",
      "Content-Profile": "decider",
      Prefer: "return=representation",
      ...(opts.headers ?? {}),
    },
  });
}

const rpc = (user, fn, args) =>
  rest(user, `rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });

async function check(label, res, wantStatus) {
  const body = await res.text();
  const ok = res.status === wantStatus;
  if (!ok) failures++;
  console.log(`  ${ok ? "ok  " : "FAIL"} ${label}${ok ? "" : ` — got ${res.status}, wanted ${wantStatus}: ${body.slice(0, 200)}`}`);
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
}

function expect(label, cond, detail = "") {
  if (!cond) failures++;
  console.log(`  ${cond ? "ok  " : "FAIL"} ${label}${cond ? "" : ` — ${detail}`}`);
}

const host = await signInAnonymously("host");
const guest = await signInAnonymously("guest");
const stranger = await signInAnonymously("stranger");

// ---------------------------------------------------------------- swipe room

console.log("swipe room");
const created = await check(
  "host creates a swipe room with two seeded options",
  await rpc(host, "create_room", {
    p_mode: "swipe",
    p_question: "Where are we eating?",
    p_name: "Connor",
    p_options: [{ label: "Tacos" }, { label: "Sushi", pitch: "fish is health food" }],
  }),
  200,
);
const room = created.room ?? {};
const code = room.code ?? "";
expect("room lands in the lobby with a 4-char code and a palette accent",
  room.phase === "lobby" && code.length === 4 &&
  ["lime", "tangerine", "violet", "cyan"].includes(room.accent),
  JSON.stringify(room).slice(0, 120));

const peek = await check("a stranger can peek the room by code", await rpc(stranger, "peek_room", { p_code: code.toLowerCase() }), 200);
expect("...and sees the question but no ids", peek?.question === "Where are we eating?" && !("id" in (peek ?? {})), JSON.stringify(peek));

const leaked = await check("a stranger queries the room directly", await rest(stranger, `rooms?id=eq.${room.id}`), 200);
expect("...and RLS returns zero rows", leaked?.length === 0);

const joined = await check("guest joins by code", await rpc(guest, "join_room", { p_code: code, p_name: "Dana" }), 200);
const rejoined = await check("joining again is idempotent", await rpc(guest, "join_room", { p_code: code, p_name: "Dana again" }), 200);
expect("...same player row both times", joined?.player?.id && joined.player.id === rejoined?.player?.id);

await check("guest cannot open submissions — not the host",
  await rpc(guest, "advance_room", { p_room: room.id, p_action: "open_submissions" }), 400);
await check("host opens submissions",
  await rpc(host, "advance_room", { p_room: room.id, p_action: "open_submissions" }), 204);

const pizza = await check("guest pitches an option",
  await rest(guest, "options", {
    method: "POST",
    body: JSON.stringify({ room_id: room.id, label: "Pizza", pitch: "it is pizza", submitted_by: joined.player.id }),
  }), 201);
await check("guest cannot pitch as someone else",
  await rest(guest, "options", {
    method: "POST",
    body: JSON.stringify({ room_id: room.id, label: "Forged", submitted_by: created.player.id }),
  }), 403);
await check("a stranger cannot pitch at all",
  await rest(stranger, "options", {
    method: "POST",
    body: JSON.stringify({ room_id: room.id, label: "Gatecrash", submitted_by: joined.player.id }),
  }), 403);

await check("host starts voting",
  await rpc(host, "advance_room", { p_room: room.id, p_action: "start_voting" }), 204);
await check("submissions are closed once voting starts",
  await rest(guest, "options", {
    method: "POST",
    body: JSON.stringify({ room_id: room.id, label: "Too late", submitted_by: joined.player.id }),
  }), 403);

const options = await rest(host, `options?room_id=eq.${room.id}&order=created_at`).then((r) => r.json());
const [tacos, sushi] = options;
const pizzaId = pizza[0].id;
const swipe = (user, playerId, optionId, verdict, latency) =>
  rest(user, "swipes", {
    method: "POST",
    body: JSON.stringify({ player_id: playerId, option_id: optionId, verdict, latency_ms: latency }),
  });

// Pizza: 1 yes + 1 super; Tacos: 2 yes; Sushi: 0. Pizza should win on the
// super tiebreak, which exercises the second leg of the winner math.
await check("guest swipes yes / no / super", await swipe(guest, joined.player.id, tacos.id, "yes", 900), 201);
await swipe(guest, joined.player.id, sushi.id, "no", 400);
await swipe(guest, joined.player.id, pizzaId, "super", 300);
await check("a second superlike bounces off the unique index", await swipe(guest, joined.player.id, tacos.id, "super", 100), 409);
await check("guest cannot swipe wearing host's player id", await swipe(guest, created.player.id, sushi.id, "yes", 100), 403);
await swipe(host, created.player.id, tacos.id, "yes", 500);
await swipe(host, created.player.id, sushi.id, "no", 600);
await swipe(host, created.player.id, pizzaId, "yes", 700);

const hidden = await rest(guest, `swipes?option_id=eq.${tacos.id}`).then((r) => r.json());
expect("before the reveal, guest sees only their own swipes", hidden.length === 1, JSON.stringify(hidden));

await check("guest marks themselves done", await rpc(guest, "mark_done", { p_room: room.id }), 204);
let phase = (await rest(host, `rooms?id=eq.${room.id}&select=phase`).then((r) => r.json()))[0]?.phase;
expect("room still voting with one swiper out", phase === "voting", phase);
await check("host marks done", await rpc(host, "mark_done", { p_room: room.id }), 204);

const revealed = (await rest(host, `rooms?id=eq.${room.id}`).then((r) => r.json()))[0];
expect("last one out flips the room to revealed", revealed?.phase === "revealed", revealed?.phase);
expect("winner is Pizza — approvals tied at 2, supers break it", revealed?.winner_option === pizzaId,
  `winner ${revealed?.winner_option}, pizza ${pizzaId}`);

const allSwipes = await rest(guest, `swipes?option_id=in.(${options.map((o) => o.id).join(",")})`).then((r) => r.json());
expect("after the reveal, everyone's swipes are readable for stats", allSwipes.length === 6, `got ${allSwipes.length}`);
await check("but nobody can swipe anymore", await swipe(guest, joined.player.id, sushi.id, "yes", 100), 403);

// -------------------------------------------------------------- bracket room

console.log("\nbracket room");
const b = await check(
  "host creates a bracket room with three options (odd → one bye)",
  await rpc(host, "create_room", {
    p_mode: "bracket",
    p_question: "Movie night?",
    p_name: "Connor",
    p_options: [{ label: "Alien" }, { label: "Barbie" }, { label: "Clue" }],
  }),
  200,
);
const broom = b.room;
expect("the sanitized default timer lands in settings", broom.settings?.timer_seconds === 20);
await check("a garbage timer_seconds fails the create, not the room later",
  await rpc(host, "create_room", { p_mode: "bracket", p_question: "x", p_name: "x", p_settings: { timer_seconds: "abc" } }), 400);
const bguest = await rpc(guest, "join_room", { p_code: broom.code, p_name: "Dana" }).then((r) => r.json());
await check("host starts bracket voting", await rpc(host, "advance_room", { p_room: broom.id, p_action: "start_voting" }), 204);

let matchups = await rest(host, `matchups?room_id=eq.${broom.id}&order=round,slot`).then((r) => r.json());
expect("bracket has 3 matchups across 2 rounds", matchups.length === 3 && matchups.filter((m) => m.round === 1).length === 2,
  JSON.stringify(matchups.map((m) => [m.round, m.slot, m.status])));
const byeM = matchups.find((m) => m.round === 1 && m.option_b === null);
const final0 = matchups.find((m) => m.round === 2);
expect("the bye resolved itself and fed the final", byeM?.status === "done" && byeM?.winner === byeM?.option_a && final0?.option_b === byeM?.winner,
  JSON.stringify({ bye: byeM, final: final0 }));
let live = matchups.find((m) => m.status === "live");
expect("exactly one matchup is live, with a timer", matchups.filter((m) => m.status === "live").length === 1 && !!live?.ends_at);

await check("a stranger cannot advance a matchup", await rpc(stranger, "advance_matchup", { p_matchup: live.id }), 400);

const endsBefore = live.ends_at;
await check("host extends the timer", await rpc(host, "advance_room", { p_room: broom.id, p_action: "extend_timer" }), 204);
live = (await rest(host, `matchups?id=eq.${live.id}`).then((r) => r.json()))[0];
expect("...and ends_at moved out", new Date(live.ends_at) > new Date(endsBefore));

await check("advancing before votes or timer is a silent no-op", await rpc(guest, "advance_matchup", { p_matchup: live.id }), 204);
expect("...matchup still live", (await rest(host, `matchups?id=eq.${live.id}`).then((r) => r.json()))[0].status === "live");

const vote = (user, playerId, matchupId, choice) =>
  rest(user, "matchup_votes", {
    method: "POST",
    headers: { Prefer: "return=representation,resolution=merge-duplicates" },
    body: JSON.stringify({ matchup_id: matchupId, player_id: playerId, choice }),
  });

await check("both players vote a", await vote(host, b.player.id, live.id, "a"), 201);
await vote(guest, bguest.player.id, live.id, "a");
expect("votes_count ticked to 2 for the room to see",
  (await rest(host, `matchups?id=eq.${live.id}&select=votes_count`).then((r) => r.json()))[0].votes_count === 2);

await check("any member can advance once all votes are in", await rpc(guest, "advance_matchup", { p_matchup: live.id }), 204);
let m1 = (await rest(host, `matchups?id=eq.${live.id}`).then((r) => r.json()))[0];
expect("2–0: option_a wins and the tally is written", m1.status === "done" && m1.winner === m1.option_a && m1.votes_a === 2 && m1.votes_b === 0);
await check("advancing a finished matchup is a no-op", await rpc(host, "advance_matchup", { p_matchup: live.id }), 204);

let final = (await rest(host, `matchups?room_id=eq.${broom.id}&round=eq.2`).then((r) => r.json()))[0];
expect("the final went live with both slots filled", final.status === "live" && final.option_a && final.option_b);

// Tie → sudden death → tie again → captain's call.
await vote(host, b.player.id, final.id, "a");
await vote(guest, bguest.player.id, final.id, "b");
await rpc(host, "advance_matchup", { p_matchup: final.id });
final = (await rest(host, `matchups?id=eq.${final.id}`).then((r) => r.json()))[0];
expect("a tie triggers sudden death: votes wiped, still live, revoted flag up",
  final.status === "live" && final.revoted === true && final.votes_count === 0, JSON.stringify(final));

await vote(host, b.player.id, final.id, "a");
await vote(guest, bguest.player.id, final.id, "b");
await rpc(guest, "advance_matchup", { p_matchup: final.id });
final = (await rest(host, `matchups?id=eq.${final.id}`).then((r) => r.json()))[0];
expect("a second tie goes to the captain", final.status === "tiebreak", final.status);

await check("guest cannot make the captain's call", await rpc(guest, "break_tie", { p_matchup: final.id, p_winner: final.option_a }), 400);
await check("a null winner is rejected, not propagated", await rpc(host, "break_tie", { p_matchup: final.id, p_winner: null }), 400);
await check("host breaks the tie", await rpc(host, "break_tie", { p_matchup: final.id, p_winner: final.option_a }), 204);

const bdone = (await rest(host, `rooms?id=eq.${broom.id}`).then((r) => r.json()))[0];
expect("the final's winner is the room's winner and the room is revealed",
  bdone.phase === "revealed" && bdone.winner_option === final.option_a,
  JSON.stringify({ phase: bdone.phase, winner: bdone.winner_option }));

// ------------------------------------------------------------- host migration

console.log("\nhost migration");
await check("a stranger cannot take the wheel", await rpc(stranger, "claim_host", { p_room: room.id }), 400);
await check("a member can", await rpc(guest, "claim_host", { p_room: room.id }), 204);
expect("...and the crown moved",
  (await rest(guest, `rooms?id=eq.${room.id}&select=host_id`).then((r) => r.json()))[0]?.host_id === guest.id);

// ------------------------------------------------------------------ realtime

// The lobby's whole job is names popping in live; if publication membership or
// realtime auth breaks, subscribe() still says SUBSCRIBED and the app just
// looks dead. Watch a fresh room for a player INSERT and the phase UPDATE.
console.log("\nrealtime");
{
  const rt = createClient(URL_, KEY, { db: { schema: "decider" }, auth: { persistSession: false } });
  await rt.realtime.setAuth(host.token);

  const r3 = await rpc(host, "create_room", {
    p_mode: "swipe", p_question: "rt?", p_name: "Connor", p_options: [{ label: "Only" }],
  }).then((r) => r.json());

  const events = [];
  const channel = rt
    .channel(`verify:${r3.room.id}`)
    .on("postgres_changes", { event: "INSERT", schema: "decider", table: "players", filter: `room_id=eq.${r3.room.id}` },
      () => events.push("player"))
    .on("postgres_changes", { event: "UPDATE", schema: "decider", table: "rooms", filter: `id=eq.${r3.room.id}` },
      (p) => events.push(p.new.phase))
    .subscribe((status, err) => {
      if (err || status === "CHANNEL_ERROR" || status === "TIMED_OUT") console.log(`  (channel ${status}: ${err ?? ""})`);
    });
  await new Promise((r) => setTimeout(r, 2500));

  await rpc(guest, "join_room", { p_code: r3.room.code, p_name: "Dana" });
  await rpc(host, "advance_room", { p_room: r3.room.id, p_action: "start_voting" });
  await new Promise((r) => setTimeout(r, 2500));

  expect("a join and a phase change arrive over the wire",
    events.includes("player") && events.includes("voting"), JSON.stringify(events));
  await rt.removeChannel(channel);
  rt.realtime.disconnect();
}

for (const id of users) {
  await fetch(`${URL_}/auth/v1/admin/users/${id}`, {
    method: "DELETE",
    headers: { apikey: SECRET, Authorization: `Bearer ${SECRET}` },
  });
}

console.log(failures ? `\n${failures} failure(s)` : "\nall checks passed");
process.exit(failures ? 1 : 0);
