# Decider — Design & Implementation Plan

The README covers *what* it does. This doc covers how it should feel, look,
and get built. Guiding conviction: **the mechanics are trivial; the product is
the feel.** Every decision below is judged by "does this make the 30 seconds a
participant spends in the app feel great."

## Vision

Decider is a toy that behaves like a product. The reference class is
Partiful / Kahoot / Wordle-share-moment: something a group opens on their
phones in the middle of a conversation, and 90 seconds later there's a winner
and somebody's laughing about the result. It should look like it came out of a
Series B startup with a strong creative director — confident type, saturated
color, motion everywhere it earns its keep, zero enterprise-app residue.

Three product principles:

1. **Zero friction to participate.** Tap a link, type a name, you're in.
   No accounts, no app install, no onboarding. The host does slightly more
   work so participants do none.
2. **Voting is the fun part, not a chore.** Swiping should feel physically
   satisfying (spring physics, card tilt, a stamp on release). Bracket
   matchups should feel like a game show. If voting feels like a form, we've
   failed.
3. **The reveal is a designed moment.** Results don't just render — they're
   staged. Build tension, then pay it off. This is the screenshot people
   share, so it has to look incredible.

## Design language

Working name for the visual system: **"Loud minimalism."** Very few elements
on screen, but each one is big and confident.

- **Type**: a characterful display face for headings and option names —
  Clash Display or Cabinet Grotesk (Fontshare, free) — paired with Inter for
  UI text. Option names render HUGE. Type *is* the interface.
- **Color**: near-black canvas (`#0E0E11`-ish), one electric accent per room
  (assigned from a small palette — lime, tangerine, violet, cyan — so each
  room feels like its own event). Accent drives gradients, glows, and the
  vote stamps. Light mode is a non-goal for v1; dark reads younger and makes
  color pop harder.
- **Shape**: cards with generous radius (24px+), soft inner glow rather than
  drop shadows. Slight paper-grain/noise texture on the canvas so it doesn't
  read as flat dev-tool dark mode.
- **Motion**: springs, never ease curves, for anything the user touches
  (Framer Motion defaults tuned bouncier). Motion budget is real: transitions
  under 300ms, one showpiece animation per screen, nothing animating idly
  except presence indicators.
- **Copy voice**: short, warm, a little cheeky. "3 friends are still
  deciding…" not "Waiting for 3 participants." Copy is part of the design
  system, not an afterthought.

## UX flows

### Creating a room (host, ~20 seconds)

Landing page is the create form — no marketing page in front of it. Pick a
mode (two big illustrated cards: Swipe / Bracket), type a question ("Where
are we eating?"), optionally seed options, tap create. You land in the lobby
with a share sheet already open: short link, big room code, QR. The room's
accent color and a generated room emoji/name give the invite personality.

### Joining (participant, ~5 seconds)

Link → type a display name (playful placeholder suggestions) → you're in the
lobby. Anonymous Supabase auth happens invisibly underneath. Lobby shows
everyone's name popping in live with a spring — presence is the entertainment
while you wait.

### Submission phase (swipe mode, or bracket without pre-seeded options)

A single big input: "Pitch an idea." Submissions appear to everyone in real
time as cards stacking up, attributed or anonymous (host's choice —
**default anonymous**; it keeps voting honest and the "who submitted THAT"
reveal at the end is a payoff). Host hits "Close submissions" when ready.

### Swipe voting

One card at a time, full-screen. Drag right = yes (green stamp slams in,
card flies off), left = no. Swipe up = superlike (one per room per person —
scarcity makes it meaningful). Progress dots at top. When you finish: a
"you're done" state showing live avatars of who's still swiping — waiting is
spectator sport, not dead air. Host can nudge or force-close.

### Bracket voting

**Synchronous, one matchup at a time, everyone votes on the same matchup.**
This is the drama the README wants — async bracket voting is just a worse
poll. Matchup screen: two options split-screen top/bottom, tap to vote, your
side pulses. A soft 20s timer (host can extend). When all votes are in (or
timer ends), the vote bars slide out, the loser's card crumples/falls away,
the winner advances with a whoosh. Between rounds, a 2-second bracket
overview zooms to the next matchup. Ties: sudden-death revote once, then the
host breaks it (framed as "captain's call" — a feature, not a failure).

Bracket sizing: pad to the nearest power of two with byes, seed randomly
(with a visible shuffle animation so it feels fair).

### Results reveal

Never just render the winner. Sequence: "The votes are in" beat → runner-ups
count up from the bottom → winner card scales in huge with confetti in the
room accent color. Then the fun stats, one card each, swipeable:

- Swipe: approval %, "Most divisive" (closest to 50/50), "Instant chemistry"
  (fastest average swipe), superlike recipients, "who submitted what" reveal.
- Bracket: full bracket path, biggest blowout, closest call, "upset of the
  night" if a late seed wins.

Winner card is share-optimized (looks great screenshotted) plus a dynamic OG
image on the result URL so pasting the link into the group chat shows the
winner. That's the growth loop.

## Architecture

**Stack: Next.js (App Router) on Vercel + Supabase (Postgres, Realtime,
anonymous auth). No standalone server.**

Reasoning:

- Next.js over static Vite because dynamic OG images for invites/results and
  short-link routes want a server runtime, and Vercel makes that free.
- All multiplayer state lives in Postgres; clients subscribe via Supabase
  Realtime (`postgres_changes` on the room's rows). Presence (who's here,
  who's done swiping) uses Realtime presence channels.
- Phase transitions and vote tallying run through **one Postgres RPC**
  (`security definer` function) rather than client-side writes — the state
  machine (lobby → submitting → voting → revealed, plus bracket matchup
  advancement) must be enforced server-side or two clients will race it.
  Edge functions stay in reserve for anything that needs secrets (none yet).
- The bracket matchup timer is client-rendered from a `matchup.ends_at`
  timestamp; actual advancement only happens via the RPC (host client or
  any client can trigger "close matchup" once conditions are met — the RPC
  is idempotent, so races are harmless).

### Data model (`decider` schema, RLS on everything)

```
rooms        id, code (short, unique), mode, question, phase, accent,
             host_id (uuid → auth.users), settings jsonb, created_at
players      id, room_id, user_id (uuid → auth.users), name, joined_at,
             done_voting bool
options      id, room_id, label, submitted_by (player_id, nullable),
             created_at
swipes       player_id, option_id, verdict (yes/no/super), latency_ms,
             pk (player_id, option_id)
matchups     id, room_id, round, slot, option_a, option_b, winner,
             ends_at, status
matchup_votes player_id, matchup_id, choice, pk (player_id, matchup_id)
```

RLS: reads scoped to rooms you're a player in (or open-by-code for join
flow); writes only via your own player row; phase-sensitive writes (votes,
options) checked against `rooms.phase` in the policy. Host-only actions
enforced in the RPC.

Rooms are ephemeral — a cleanup job (pg_cron) deletes rooms older than ~7
days. Results URLs work until then; that's fine for a toy.

## Implementation plan

Ordered so every phase ends with something usable end-to-end.

1. **Skeleton + design system.** Next.js scaffold, fonts, tokens (accents,
   radii, springs), the card component, the stamp, the button. Build the
   design language first as a small kit page — everything after composes it.
2. **Rooms + realtime lobby.** Schema push, create/join flow, anonymous
   auth, presence in the lobby, share sheet with QR + short code. This is
   the multiplayer spine; both modes hang off it.
3. **Swipe mode end-to-end.** Submissions → swipe deck (gesture physics get
   real tuning time here — this is the make-or-break screen) → done/waiting
   state → results reveal with stats. Ship and use it with a real group.
4. **Bracket mode.** Seeding animation, synchronous matchup screen, timer,
   advancement RPC, bracket overview, bracket-flavored results.
5. **Share polish.** Dynamic OG images for invite + results, screenshot-
   perfect winner card, copy pass over every string.
6. **Hardening.** Reconnect behavior (phone lock mid-vote must resume
   cleanly — this is the most likely real-world failure), host-migration
   if the host bails, empty/edge states (1 option, 1 player, 40 options).

Testing per house style: a small harness around the state machine and tally
RPCs (the only real logic — phase transitions, bracket advancement, tie
handling, winner math). UI stays test-free; it gets judged by feel.

## Open questions (deliberately deferred)

- Sound design (tiny thock on swipe, sting on reveal) — additive, decide
  during phase 3 tuning.
- Ranked results / "top 3" mode for swipe — wait until real usage asks.
- Persistent groups / history — explicitly out of scope; ephemerality is a
  feature.
