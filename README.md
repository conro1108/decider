# decider

Your group can't decide. Decider can.

Someone opens a room, the group piles in from a link or QR code — no accounts,
no install — and 90 seconds later there's a winner and somebody's laughing
about the result. Built for "where should we eat" and "which movie": low
stakes, fast to set up, fun to use.

**Try it: [decider-six.vercel.app](https://decider-six.vercel.app)**

| | | |
|---|---|---|
| ![Start a room](docs/shots/landing.png) | ![Swipe the deck](docs/shots/swipe.png) | ![The reveal](docs/shots/reveal.png) |

## Two ways to decide

**Swipe** — everyone pitches ideas, then everyone judges every idea
Tinder-style (with one superlike to spend). The reveal names the winner, plus
the most divisive pick, the instant-chemistry pick, and who pitched what — if
the host chose to keep that secret till the end.

**Bracket** — a fixed list of options seeded into a head-to-head knockout.
The group votes each matchup live on a timer, sudden-death tiebreaks included,
until one champion remains. The drama is the point.

## Status

Both modes are live end-to-end: rooms, QR invites, live participant presence,
voting, staged reveals. The current look is the "hot off the press" redesign —
paper, ink, riso accents, rubber stamps. `VISION.md` holds the design
convictions; the mechanics are trivial, the product is the feel.

## Stack

Next.js (App Router) on Vercel + Supabase (Postgres, Realtime, anonymous
auth). Framer Motion for the physics-y bits.

```bash
npm install
npm run dev
```
