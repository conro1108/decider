# Decider — Implementation Plan

Product/design intent lives in `VISION.md`. This is the build plan and the
project-management source of truth: the ledger says where things stand, the
completion log is the shared memory between work sessions.

## How this plan runs

Connor kicks off each unit of work ("start the next step", possibly with
extra direction). The session then:

1. Reads `VISION.md`, this plan, the **Step ledger**, and the completion-log
   entries of finished steps — that's where earlier sessions left things the
   plan doesn't know.
2. Flips its ledger line to `in progress` and does the work.
3. **Writes back before it's done**: flips the ledger line to done, appends a
   Completion-log entry (what shipped, deviations from this plan, what the
   next step needs to know — a few honest lines, not a changelog), logs any
   Open Questions / Decisions, and commits. A step whose write-back isn't
   committed is not complete, no matter what the code does.

When a session hits a fork this plan doesn't cover, it logs it under Open
Questions rather than silently picking — unless waiting would block, in
which case pick, and log what was picked and why.

## Step ledger

- [x] 1 — Design system kit *(Fable)*
- [x] 2 — Schema + state machine *(Fable)*
- [x] 3 — Rooms & lobby *(Fable)*
- [x] 4 — Submission phase *(Fable)*
- [x] 5 — Swipe deck *(Fable)*
- [x] 6 — Results reveal *(Fable choreography, Opus stats)*
- [x] 7 — Bracket mode *(Fable)*
- [x] 8 — Share polish *(Fable)*
- [x] 9 — Hardening *(Fable)*

## Architecture

**Stack: Next.js (App Router) on Vercel + Supabase (Postgres, Realtime,
anonymous auth). No standalone server.**

- Next.js over static Vite because dynamic OG images for invites/results and
  short-link routes want a server runtime, and Vercel makes that free.
- All multiplayer state lives in Postgres; clients subscribe via Supabase
  Realtime (`postgres_changes` on the room's rows). Presence (who's here,
  who's done swiping) uses Realtime presence channels.
- Phase transitions and vote tallying run through **one Postgres RPC**
  (`security definer` function) rather than client-side writes — the state
  machine (lobby → submitting → voting → revealed, plus bracket matchup
  advancement) must be enforced server-side or two clients will race it.
- The bracket matchup timer is client-rendered from a `matchup.ends_at`
  timestamp; advancement only happens via the RPC, which is idempotent so
  any client can trigger it and races are harmless.

### Data model (`decider` schema, RLS on everything)

```
rooms        id, code (short, unique), mode, question, phase, accent,
             host_id (uuid → auth.users), settings jsonb, created_at
players      id, room_id, user_id (uuid → auth.users), name, joined_at,
             done_voting bool
options      id, room_id, label, pitch (nullable), submitted_by
             (player_id, nullable), created_at
swipes       player_id, option_id, verdict (yes/no/super), latency_ms,
             pk (player_id, option_id)
matchups     id, room_id, round, slot, option_a, option_b, winner,
             ends_at, status
matchup_votes player_id, matchup_id, choice, pk (player_id, matchup_id)
```

RLS: reads scoped to rooms you're a player in (or open-by-code for join
flow); writes only via your own player row; phase-sensitive writes checked
against `rooms.phase` in the policy. Host-only actions enforced in the RPC.

Rooms are ephemeral — pg_cron deletes rooms older than ~7 days.

## Model assignment

Rule of thumb: **Fable owns taste and correctness-under-concurrency; Opus
owns well-specified implementation.** Anywhere Opus builds on Fable's
foundations, Fable reviews at the merge point rather than pairing along the
way.

## Steps

Ordered so every step ends with something usable. Each is one work session.

1. **Design system kit — Fable.** Scaffold Next.js, fonts, tokens (accents,
   radii, spring presets), and the core components — card, stamp, button,
   avatar — on a `/kit` page. Everything after composes this kit, so taste
   gets locked here.
2. **Schema + state machine — Fable.** `db/schema.sql` (tables above, RLS,
   the phase/advancement RPC, tie handling, winner math) plus the test
   harness around it. This is the only real logic in the app and the only
   place a race can corrupt a room.
3. **Rooms & lobby — Opus.** Create/join flows, anonymous auth, presence,
   share sheet (short link, code, QR). Composes the kit and the schema;
   well-specified by VISION.md.
4. **Submission phase — Opus.** The "pitch an idea" input with the optional
   one-line pitch field, realtime card stack, anonymous/attributed toggle,
   host close.
5. **Swipe deck — Fable.** Gesture physics, card tilt, stamps, superlike,
   the done/waiting spectator state. The make-or-break screen; budget real
   tuning time.
6. **Results reveal — Fable choreography, Opus stats.** Opus computes and
   renders the stat cards; Fable owns the staged reveal sequence and the
   screenshot-perfect winner card.
7. **Bracket mode — Opus, Fable review.** Seeding animation, synchronous
   matchup screen, timer, bracket overview, bracket-flavored results. The
   advancement logic already exists from step 2; Fable reviews the
   integration since this is where realtime and the state machine meet.
8. **Share polish — Opus, Fable copy pass.** Dynamic OG images for invite
   and results routes; then a full copy pass in the VISION.md voice.
9. **Hardening — Opus, Fable review.** Reconnect/resume after phone lock
   (the most likely real-world failure), host migration, edge states
   (1 option, 1 player, 40 options).

Testing per house style: the step-2 harness covers phase transitions,
bracket advancement, ties, and winner math. UI stays test-free; it gets
judged by feel.

## Completion log

One entry per finished step, appended by the session that did it: what
shipped, deviations from this plan, and what the next step needs to know.

- **Step 1 — Design system kit** *(Fable, 2026-08-09)*. Shipped the app
  scaffold (Next 15 App Router + Tailwind v4 + framer-motion, hand-rolled at
  repo root) and the kit at `/kit`. The system later steps compose: tokens
  live in `app/globals.css` — colors/radii/fonts in `@theme`, the four room
  accents as `data-accent` variants setting `--accent`/`--accent-soft`/
  `--accent-ink`, so re-accenting a subtree is one attribute; the grain
  overlay is `body.grain`, the accent glow is `.accent-wash`. The three
  springs are `lib/motion.ts` (`snap`/`pop`/`slam`) — import them, never
  write inline transitions. Components: `Button`, `Card`/`OptionCard`,
  `Stamp` (yes/nope/super), `Avatar`, and `DemoSwipeCard` (drag physics
  placeholder — step 5 owns the real deck). Clash Display loads via a
  Fontshare `<link>` in `app/layout.tsx`; Inter via `next/font`.
  Verification: `npm run shot -- "/kit?accent=violet" out.png` screenshots
  via playwright-core + system Chrome; every visual change should be looked
  at this way (`?accent=` exists for exactly this). New components get a kit
  section — if it looks wrong there, it's wrong everywhere. Trap found:
  reading `window` in a `useState` initializer hydration-mismatches under
  SSR and the page silently keeps the server value — read URL params in a
  `useEffect`. Landing page is a placeholder for step 3. Worth a look on a
  real phone: the lime avatar initials are the lowest-contrast thing in the
  kit. Addendum (same day, Connor's notes): each accent gained a partner hue
  (`--accent-2`); the gradient's home is the `.accent-wash` background
  (accent from the top, partner hue from the bottom corner) plus the logo
  and super stamp — never copy. `components/Logo.tsx` is the wordmark
  (gradient face, extrude layer for depth, gradient swoosh underline) — use
  it wherever the product says its own name. Display face is **Cabinet
  Grotesk** (Clash Display read too goofy). `OptionCard` takes an optional
  `pitch` — the proposer's one-liner, quoted small under the label — which
  step 2 carries as `options.pitch` and step 4 collects.

- **Step 2 — Schema + state machine** *(Fable, 2026-08-09)*. Shipped
  `db/schema.sql` (pushed and live, `decider` schema exposed in PostgREST),
  `db/push.mjs`, and `db/verify.mjs` — the step's test harness, 51 live
  checks, all passing (`npm run db:verify` after any schema change). The API
  step 3+ builds on: RPCs `create_room(p_mode, p_question, p_name,
  p_accent?, p_options?, p_settings?)` (accent randomized if null; returns
  `{room, player}` jsonb), `peek_room(code)` for the join screen,
  `join_room(code, name)` (idempotent on rejoin — phone-lock recovery),
  `advance_room(room, action)` with host actions `open_submissions` /
  `start_voting` / `finish_voting` / `extend_timer`, `mark_done(room)` for
  swipe (last player out flips the reveal), `advance_matchup(matchup)`
  (any member, any time — silent no-op unless the matchup is live and ready,
  so clients can spam it on timer end and votes_count), `break_tie(matchup,
  winner)`. Clients' only raw writes: own `options` insert (submitting), own
  `swipes` insert (voting), own `matchup_votes` upsert (live matchup) — all
  else via RPC; rooms/matchups are read-only. Realtime is published on
  rooms/players/options/matchups, NOT matchup_votes — watch
  `matchups.votes_count` for "all votes in". Swipes are self-only until
  `phase = 'revealed'`, then room-readable for stats. Winner math (swipe):
  approvals desc, supers desc, avg yes-latency asc, created_at. Deviations
  from plan: added `rooms.winner_option` (reveal + OG image want it
  server-computed), matchups gained `revoted`/`votes_a`/`votes_b`/
  `votes_count`, and it's a handful of focused RPCs rather than literally
  one. Trap found: PostgREST upsert needs table-wide UPDATE grant (it
  rewrites every body column), so the update policy must be as strict as the
  insert one — don't "fix" a 42501 by widening the grant without that.

- **Step 3 — Rooms & lobby** *(Fable, 2026-08-10 — plan said Opus; Connor
  kicked it off in a Fable session, so Fable built it)*. Shipped the create
  form as the landing page (mode cards, question, optional seeded options,
  "got a code?" fast path), `/r/[code]` (join gate → lobby), and the share
  sheet (big code, QR via new dep `react-qr-code`, native share/copy —
  auto-opens for a host alone in a fresh room). What step 4 builds on:
  `lib/supabase.ts` is the browser client (`decider` schema) + invisible
  `ensureSignedIn()` + the `Room`/`Player` types + `roomMascot(code)`;
  `app/r/[code]/RoomClient.tsx` owns the whole in-room lifecycle — it already
  subscribes to postgres_changes on rooms/players/options and runs the
  presence channel (online dot on avatars), and its `phase !== 'lobby'`
  branch is the placeholder steps 4–6 replace with real screens, so new
  phases mount inside RoomClient rather than new routes. Host controls call
  `advance_room`; with seeded options the lobby offers both "Start voting"
  and "Take more pitches first". Membership detection is a plain RLS-scoped
  `select rooms by code` (only members see rows) — no RPC needed on reload.
  `.env.local` (gitignored) carries `NEXT_PUBLIC_SUPABASE_URL` /
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, generated from
  `~/projects/.supabase.env`; regenerate with the printf one-liner if lost.
  Verification: a two-context playwright script drove create → auto-open
  share sheet → second browser joins → roster pop-in over realtime → host
  `start_voting` → friend's screen flips live; screenshots in `shots/`.
  Not built (deliberately): lobby rename UI (the grant exists), landing-page
  anonymous/timer settings (defaults fine until step 4 needs the toggle).

- **Step 4 — Submission phase** *(Fable, 2026-08-10 — again planned for Opus,
  again kicked off in a Fable session)*. Shipped
  `app/r/[code]/SubmitScreen.tsx`, mounted from RoomClient's `submitting`
  branch — the pattern steps 5–6 should follow: RoomClient keeps owning
  state + subscriptions and hands `room`/`me`/`players`/`options` +
  `onHostAction` down to a per-phase screen component. RoomClient now holds
  full `Option[]` rows (fetched on enter, appended from the realtime INSERT
  echo, deduped by id) instead of a bare count — step 5's deck reads the
  same array. Submitting inserts the client's own options row (the RLS-gated
  raw write); the form clears on success and lets the realtime echo place
  the card, so what you see is what actually landed. Attribution: the
  anonymous/attributed choice is a toggle on the create form ("Who pitched
  what?") because settings are only writable at create — there's no
  settings-update RPC and step 4 didn't add one. Anonymous rooms show no
  bylines (except "you" on your own cards); attributed rooms show names.
  Host close is `start_voting` directly (no separate "close" state), with
  the button disabled below the option minimum. Verified with a two-browser
  flow: open pitches → both pitch → cards cross over realtime → close →
  voting placeholder flips live; `shots/submit-*.png`.

- **Step 5 — Swipe deck** *(Fable, 2026-08-10)*. Shipped
  `components/SwipeDeck.tsx` — the real deck, pure UI: remaining cards in,
  verdicts + per-card think time out — and `app/r/[code]/SwipeScreen.tsx`,
  mounted from RoomClient's voting branch (swipe mode only; bracket keeps the
  placeholder for step 7). The physics, for whoever tunes them next: commit =
  drag distance + same-direction velocity (`COMMIT = 130`; an opposite-sign
  fling *subtracts*, so dragging far out and throwing it back cancels);
  diagonal drags resolve by vertical dominance so one intent shows at a time;
  up is the superlike and goes dead (constraint + no stamp) once spent. A
  committed card becomes a detached "flyer" that carries the drag's momentum
  offscreen while the next card is live immediately — fast swipers never wait
  on an animation. Cards behind are face-down so "one card at a time" stays
  true. NOPE / OH YES / YES pills drive the same flight paths (and make
  playwright verification easy). The kit's swipe section now deals the real
  deck; DemoSwipeCard is deleted. Screen side: past swipes are fetched on
  mount so reload resumes mid-deck; empty deck calls `mark_done` with 3
  retries — a transiently dropped call strands the whole room (hit once live
  in testing) since the last player out triggers the reveal. Done state is
  the spectator sport: bobbing avatars + presence dots for who's still
  deciding, host gets "Call it — reveal now" (`finish_voting`). Verified via
  kit drag script and a two-browser flow (drag + buttons + superlike → done/
  waiting → last-done flips both screens to revealed over realtime);
  `shots/swipe-*.png`. Not built: host "nudge" (no channel for it — step 9
  can decide if presence channel broadcast earns its keep) and swipe sounds
  (VISION leaves them optional; nothing here begs for them yet).

- **Step 6 — Results reveal** *(Fable, 2026-08-10 — plan split this
  Fable/Opus; Connor asked for it in the same Fable session as step 5, so
  Fable did both halves)*. Shipped `app/r/[code]/RevealScreen.tsx` (mounted
  from RoomClient's revealed branch, swipe rooms only — the bracket reveal
  belongs to step 7, so bracket keeps the placeholder) and
  `components/Confetti.tsx` (dependency-free, rains once, has a kit section).
  Choreography: drumroll beat held until the swipes have actually loaded,
  runner-ups pop in last-place-first (stagger capped at 8 rows so a 40-option
  room doesn't take a minute), winner slams in with confetti, stat rail
  slides up after. Stats are computed client-side from the now-room-readable
  swipes; display ranking mirrors the server's winner math but trusts
  `rooms.winner_option` outright — ties broke server-side, don't re-litigate
  them. Stat cards live in a snap-scroll rail and each skips itself when
  empty: Most divisive (mixed verdicts nearest 50/50), Instant chemistry
  (fastest avg yes), Superlikes (giver → option), Who pitched what
  (anonymous rooms only — attributed rooms already told you). The winner
  card carries approval %, super count, pitcher byline, and the logo — step
  8's OG image should mirror its layout. Verified live: full two-browser
  room with a contrived split vote (superliked winner, 50/50 runner-up),
  staged reveal watched on both screens, stat numbers checked against the
  arranged tally; `shots/reveal-*.png`.

- **Step 7 — Bracket mode** *(Fable, 2026-08-10 — plan said Opus with Fable
  review; Connor asked one Fable session to run steps 7–9, so Fable built and
  a single review pass covers all three)*. Shipped `components/Bracket.tsx`
  (`BracketOverview` + `roundName`, with a kit section showing every cell
  state), `app/r/[code]/BracketScreen.tsx` (seeding shuffle → matchup →
  tally beat → bracket overview → next, plus sudden-death and captain's-call
  states), and `BracketRevealScreen.tsx` (champion card mirroring the swipe
  winner card, "road to the crown" bracket, stat rail: blowout / closest
  call / whodunit). RoomClient now owns `matchups` state — any realtime
  matchup event refetches the whole list (a bracket is a few dozen rows;
  no incremental bookkeeping) — and mounts the bracket branches. The screen
  is a little view state machine (`boot/intro/matchup/result/overview`);
  the seeding intro only plays when the first matchup still holds nearly its
  full clock, so rejoins skip it. Advancement protocol: every client calls
  `advance_matchup` when `votes_count` says all-in or its clock hits zero,
  and retries every 2s while the matchup stays live — server no-ops make
  the spam safe and clock skew self-heals. **Trap found (cost the session
  an hour): supabase-js query/rpc builders are lazy thenables — `void
  supabase.rpc(...)` without `.then()`/`await` never sends the request.**
  Every fire-and-forget call needs a `.then()` on it. Verified with a
  two-browser flow (unanimous matchup → result beat → overview → split vote
  → sudden death → split again → captain's call → final → reveal on both
  screens); `shots/bracket-*.png`. Not exercised end-to-end: byes (server
  logic is verify.mjs-covered; the "gets a bye" UI shows in the kit and the
  seeding intro handles odd counts).

- **Step 8 — Share polish** *(Fable, 2026-08-10)*. Shipped
  `app/r/[code]/opengraph-image.tsx` — one dynamic OG image covering both
  halves of the growth loop: mid-game links sell the question ("You've been
  summoned to settle"), revealed links spoil the winner on purpose — plus
  `generateMetadata` on the room page for matching unfurl title/description.
  `peek_room` now returns the winner label once revealed (pushed, verify
  green); `lib/peek.ts` is the server-side peek (raw PostgREST fetch — note
  the `Content-Profile: decider` header, without which PostgREST silently
  looks in `public` and you get the fallback card). Cabinet Grotesk TTFs
  live in `lib/fonts/` for satori, which renders from scratch — the accent
  hexes are restated in the OG file and must track globals.css. Satori traps
  found: no `undefined` style values (crashes with a cryptic `.trim` error),
  and woff2 is unsupported (hence the TTFs). Copy pass: swept every
  user-facing string (`shots/og-invite.png`, `shots/og-revealed.png` for the
  images); no rewrites needed — each screen was already written in the
  VISION voice as it was built, so the "Fable copy pass" was
  done-by-construction. Not built: a landing-page OG image (the room link is
  the growth loop, the homepage isn't).

- **Step 9 — Hardening** *(Fable, 2026-08-10)*. Three things. (1) Phone-lock
  recovery: RoomClient refetches room/players/options/matchups on
  `visibilitychange → visible` — realtime misses whatever it misses while a
  socket is dead, and every screen re-derives itself from those rows, so a
  full refetch on wake is the entire story. (2) Host migration: new
  `claim_host` RPC (any member; pushed, verify has three new checks — 54
  total) plus a `HostRescue` pill that appears on every pre-reveal screen
  after presence shows the host gone 20 s straight: "Maya's gone quiet… /
  Take the wheel". The server deliberately doesn't ration the claim (it
  can't see presence); the pill's delay is the only gate, fine among
  friends. (3) Edge states: 1-option/1-player swipe room verified live
  (swipe → instant reveal, no runner-ups, stats skip themselves); 40
  options judged safe by inspection (deck renders 3 cards, reveal stagger
  caps at 8, bracket overview scrolls sideways) — not driven end-to-end.
  Verified: two-browser migration flow (host context killed → pill → claim
  → friend gets host controls), solo room flow, and a visibilitychange
  dispatch smoke test; `shots/host-rescue.png`, `shots/solo-reveal.png`.
  Not built: mid-deck swipe-insert retry (step 5's dropped-swipe verdict
  stands — reload re-deals) and the host "nudge" (still no channel that
  earns it).

- **Review pass over steps 7–9** *(Fable, 2026-08-10)*. One
  principal-engineer pass; nothing critical. Fixed: (1) the flip to
  `revealed` is a room's *last* event, so a dead channel at that moment
  never healed — resync now also fires on `focus`/`online` and slow-polls
  every 12s while the game's on; (2) `claim_host` success now refetches
  directly instead of trusting the realtime echo; (3) matchup clocks get
  +5s grace since clients burn ~5s on tally/overview beats before the next
  matchup is visible; (4) a 0–0 captain's call now says so; (5) OG images
  render emoji via twemoji (satori silently drops glyphs otherwise); (6)
  the seeding shuffle no longer restarts when a vote ticks `matchups`'
  identity mid-intro. Skipped: the fully-idle-room "closest call" stat
  omission (unreachable in any room where someone is awake). Full bracket
  flow re-verified after the fixes; verify green (a realtime check can
  transiently fail right after a push while the engine catches up to the
  rebuilt publication — rerun before believing it).

## Open questions / decisions

Forks the plan doesn't cover, and calls made mid-session that later steps
should know about.

- *(step 2)* Option attribution (`options.submitted_by`) is hidden by the UI
  until reveal, not by the database — a dev-tools user can peek early.
  Judged fine for a toy; revisit only if it ever matters.
- *(step 2)* Late joins are closed once voting starts (rejoin always works).
  Mid-vote joining breaks "everyone's done" math for swipe and matchup vote
  counts for bracket; step 9 can revisit if it feels bad in practice.
- *(step 2)* Swipe requires ≥1 option to start, bracket ≥2. The 1-option
  swipe room is step 9's edge case; the schema allows it.
- *(step 5)* A failed swipe insert is dropped with only a console error; the
  local deck moves on, and a reload re-deals that card since resume reads the
  DB. Self-healing enough for a toy — revisit in step 9 hardening if at all.
- *(step 7)* Skipped VISION's "upset of the night" stat — seeding is random,
  so there is no seed order for a late seed to upset. Blowout and closest
  call carry the rail.
- *(step 7)* The final's tally beat gets cut short: the room flips to
  `revealed` in the same transaction that resolves the final, and the reveal
  drumroll takes over. Judged a feature — the reveal is the payoff.
- *(step 6)* The reveal names superlike givers (the payoff VISION wants), and
  since swipes go room-readable at reveal, ordinary yes/no votes are
  queryable too even though the UI never lists them. That's a policy choice
  inherited from step 2's RLS, restated here so nobody mistakes it for an
  accident.
