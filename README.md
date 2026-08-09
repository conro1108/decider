# decider

A group decision-making utility. Someone proposes a set of options, a group
weighs in, and the tool spits out a winner (or a ranked result). Built for
things like "where should we eat" or "which movie are we watching" — low
stakes, needs to be fast to set up and fun to use.

Two modes for turning options into a decision:

## Swipe mode

Anyone in the group submits ideas. Once submissions close, everyone swipes
through all the proposals Tinder-style — yes/no (maybe a superlike/hard-pass
too) — one at a time. Once everyone's done, the tool analyzes the votes and
surfaces the winner(s): highest approval rate, most consensus, biggest
polarizers, etc.

Good for: open-ended brainstorming where you don't know the options up front,
and you want everyone's honest read on each one independently.

## Bracket mode

All the options are seeded into a head-to-head bracket. The group votes on
each matchup, the winner advances, and it plays out like a tournament until
one option remains.

Good for: a fixed list of known options where you want a decisive,
one-winner-takes-all elimination — and the drama of a bracket is part of the
fun.

## Shared mechanics

Both modes share the same basic shape:
- A room/session that a group joins (no accounts needed to participate)
- A submission phase (someone seeds the options — either from the group or
  pre-set by the organizer)
- A voting phase (swipe or bracket, depending on mode)
- A results view once voting closes

## Status

Early — this README is the thinking, not a spec. Nothing's built yet.
