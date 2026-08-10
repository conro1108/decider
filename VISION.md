# Decider — Vision & Design

The README covers *what* it does. This doc covers how it should feel and
look. Guiding conviction: **the mechanics are trivial; the product is the
feel.** Every decision below is judged by "does this make the 30 seconds a
participant spends in the app feel great."

## Vision

Decider is a toy that behaves like a product. The reference class is
Partiful / Kahoot / Wordle-share-moment: something a group opens on their
phones in the middle of a conversation, and 90 seconds later there's a winner
and somebody's laughing about the result. It should look like a boutique
print studio made a party flyer — confident type, real ink colors, motion
everywhere it earns its keep, zero enterprise-app residue. (Dark-mode-neon
was tried first; it read as default AI-startup chrome, which is its own kind
of corporate.)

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

Working name for the visual system: **"Hot off the press."** Warm paper,
heavy ink, riso accents, rubber stamps. Very few elements on screen, but each
one is big, printed, and slightly crooked.

- **Type**: a characterful display face for headings and option names —
  **Cabinet Grotesk** (Fontshare, free; Clash Display was tried and read too
  goofy) — paired with Inter for UI text. Option names render HUGE. Type
  *is* the interface.
- **Color**: warm paper canvas (`#F3EEE2`), near-black warm ink, one riso
  ink per room (the accent names — lime, tangerine, violet, cyan — are
  stable in the DB; the values are riso green, orange, grape, cobalt), each
  paired with a partner ink for misregistration, confetti, and result bars.
  Verdicts are stamp inks: green YES, red NOPE.
- **Shape**: tight corners (12px cards, 8px chips — printed matter, not
  friendly blobs; big radii read "engineering prototype"), 2px ink borders,
  and hard offset shadows — a second ink pass slightly off register —
  instead of glows or blurs. Nothing is lit; everything is printed. Stamps
  blend multiply so they soak into the paper. Paper-grain noise over
  everything. The wordmark is itself a rubber stamp: bordered, tilted, the
  room's ink echoing behind it — the same object the app slams on winners.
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

A single big input: "Pitch an idea," with an optional second line to make
your case ("why though?") — a one-sentence pitch that rides on the card
through voting, small and quoted under the big label. Submissions appear to
everyone in real time as cards stacking up, attributed or anonymous (host's
choice —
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

## Deliberately out of scope

- Sound design (tiny thock on swipe, sting on reveal) — additive, decide
  during swipe tuning.
- Ranked results / "top 3" mode for swipe — wait until real usage asks.
- Persistent groups / history — ephemerality is a feature.
