-- Decider's slice of the shared toybox database.
--
-- Full rebuild, not a migration: dropped and recreated on every push. Rooms are
-- ephemeral by design, so nothing here is worth a migration history. `cascade`
-- stops at the schema boundary.
--
-- The state machine (lobby → submitting → voting → revealed, plus bracket
-- matchup advancement) lives entirely in security-definer RPCs — two phones
-- tapping "advance" at the same moment must not corrupt a room. Every mutating
-- RPC takes `for update` on the room row first, so concurrent calls serialize
-- and the loser sees the new state and no-ops. Clients never update rooms or
-- matchups directly; their only raw writes are their own options, swipes, and
-- matchup votes, each gated by phase in the RLS policy.

drop schema if exists decider cascade;
create schema decider;
grant usage on schema decider to anon, authenticated;

create type decider.room_mode as enum ('swipe', 'bracket');
create type decider.room_phase as enum ('lobby', 'submitting', 'voting', 'revealed');
create type decider.swipe_verdict as enum ('yes', 'no', 'super');
create type decider.matchup_status as enum ('pending', 'live', 'tiebreak', 'done');

create table decider.rooms (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique,
  mode          decider.room_mode not null,
  question      text not null check (length(question) between 1 and 200),
  phase         decider.room_phase not null default 'lobby',
  accent        text not null check (accent in ('lime', 'tangerine', 'violet', 'cyan')),
  host_id       uuid not null references auth.users on delete cascade,
  -- {anonymous: bool, timer_seconds: int} — create_room fills the defaults.
  settings      jsonb not null default '{}',
  winner_option uuid, -- fk added below, after options exists
  created_at    timestamptz not null default now()
);

create table decider.players (
  id          uuid primary key default gen_random_uuid(),
  room_id     uuid not null references decider.rooms on delete cascade,
  user_id     uuid not null references auth.users on delete cascade,
  name        text not null check (length(name) between 1 and 40),
  done_voting boolean not null default false,
  joined_at   timestamptz not null default now(),
  unique (room_id, user_id)
);

create table decider.options (
  id           uuid primary key default gen_random_uuid(),
  room_id      uuid not null references decider.rooms on delete cascade,
  label        text not null check (length(label) between 1 and 80),
  pitch        text check (length(pitch) <= 140),
  -- Null for host-seeded options. Attribution is hidden by the UI until reveal,
  -- not by the database — a curious dev-tools user can peek; fine for a toy.
  submitted_by uuid references decider.players on delete set null,
  created_at   timestamptz not null default now()
);

alter table decider.rooms
  add constraint rooms_winner_option_fkey
  foreign key (winner_option) references decider.options on delete set null;

create table decider.swipes (
  player_id  uuid not null references decider.players on delete cascade,
  option_id  uuid not null references decider.options on delete cascade,
  verdict    decider.swipe_verdict not null,
  latency_ms int check (latency_ms >= 0),
  created_at timestamptz not null default now(),
  primary key (player_id, option_id)
);

-- One superlike per player per room. Players are per-room rows, so a partial
-- unique index on player_id is exactly that scope.
create unique index one_super_per_player on decider.swipes (player_id)
  where verdict = 'super';

create table decider.matchups (
  id          uuid primary key default gen_random_uuid(),
  room_id     uuid not null references decider.rooms on delete cascade,
  round       int not null check (round >= 1),
  slot        int not null check (slot >= 0),
  option_a    uuid references decider.options on delete cascade,
  option_b    uuid references decider.options on delete cascade,
  winner      uuid references decider.options,
  status      decider.matchup_status not null default 'pending',
  ends_at     timestamptz,
  -- One sudden-death revote on a tie; a second tie goes to the host.
  revoted     boolean not null default false,
  -- Tally written by advance_matchup when the matchup resolves. votes_count is
  -- trigger-maintained while live so clients can see "all votes are in" over
  -- realtime without being able to read anyone's individual vote.
  votes_a     int not null default 0,
  votes_b     int not null default 0,
  votes_count int not null default 0,
  unique (room_id, round, slot)
);

create table decider.matchup_votes (
  matchup_id uuid not null references decider.matchups on delete cascade,
  player_id  uuid not null references decider.players on delete cascade,
  choice     text not null check (choice in ('a', 'b')),
  created_at timestamptz not null default now(),
  primary key (matchup_id, player_id)
);

create index on decider.players (room_id);
create index on decider.options (room_id);
create index on decider.matchups (room_id);
create index on decider.swipes (option_id);

-- ---------------------------------------------------------------------------
-- RLS

alter table decider.rooms enable row level security;
alter table decider.players enable row level security;
alter table decider.options enable row level security;
alter table decider.swipes enable row level security;
alter table decider.matchups enable row level security;
alter table decider.matchup_votes enable row level security;

-- security definer so the players policy can call it without recursing into
-- itself (a policy on players that subqueries players is 42P17 at runtime).
create function decider.is_member(p_room uuid)
returns boolean
language sql stable security definer
set search_path = decider, public
as $$
  select exists (
    select 1 from decider.players
    where room_id = p_room and user_id = auth.uid()
  );
$$;

create policy "members see their rooms" on decider.rooms
  for select using (decider.is_member(id));

create policy "members see the roster" on decider.players
  for select using (decider.is_member(room_id));

-- Rename yourself in the lobby; column grant below limits this to `name`.
create policy "players edit their own row" on decider.players
  for update using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "members see the options" on decider.options
  for select using (decider.is_member(room_id));

create policy "members pitch options while submissions are open" on decider.options
  for insert with check (
    exists (
      select 1 from decider.players p
      join decider.rooms r on r.id = p.room_id
      where p.id = submitted_by
        and p.user_id = auth.uid()
        and p.room_id = options.room_id
        and r.phase = 'submitting'
    )
  );

-- Your own swipes always; everyone's once the room is revealed (the stats).
create policy "swipes are private until the reveal" on decider.swipes
  for select using (
    exists (
      select 1 from decider.players p
      where p.id = player_id and p.user_id = auth.uid()
    )
    or exists (
      select 1 from decider.options o
      join decider.rooms r on r.id = o.room_id
      where o.id = option_id
        and r.phase = 'revealed'
        and decider.is_member(r.id)
    )
  );

create policy "players swipe while voting is open" on decider.swipes
  for insert with check (
    exists (
      select 1 from decider.players p
      join decider.rooms r on r.id = p.room_id
      join decider.options o on o.room_id = r.id
      where p.id = player_id
        and p.user_id = auth.uid()
        and o.id = option_id
        and r.phase = 'voting'
        and r.mode = 'swipe'
    )
  );

create policy "members see the bracket" on decider.matchups
  for select using (decider.is_member(room_id));

create policy "your matchup votes are yours alone" on decider.matchup_votes
  for select using (
    exists (
      select 1 from decider.players p
      where p.id = player_id and p.user_id = auth.uid()
    )
  );

create policy "players vote on the live matchup" on decider.matchup_votes
  for insert with check (
    exists (
      select 1 from decider.players p
      join decider.matchups m on m.room_id = p.room_id
      where p.id = player_id
        and p.user_id = auth.uid()
        and m.id = matchup_id
        and m.status = 'live'
    )
  );

-- Tap the other side before the tally: upsert needs an update policy too.
-- Same shape as the insert policy, so a vote can't be moved to another
-- player, another room, or a settled matchup.
create policy "players change their vote while live" on decider.matchup_votes
  for update using (
    exists (
      select 1 from decider.players p
      join decider.matchups m on m.id = matchup_id
      where p.id = player_id and p.user_id = auth.uid() and m.status = 'live'
    )
  )
  with check (
    exists (
      select 1 from decider.players p
      join decider.matchups m on m.room_id = p.room_id
      where p.id = player_id
        and p.user_id = auth.uid()
        and m.id = matchup_id
        and m.status = 'live'
    )
  );

grant select on decider.rooms to authenticated;
grant select, update (name) on decider.players to authenticated;
grant select, insert on decider.options to authenticated;
grant select, insert on decider.swipes to authenticated;
grant select on decider.matchups to authenticated;
-- Full update, not update(choice): PostgREST upsert writes every body column,
-- and the policy above already pins rows to their owner and a live matchup.
grant select, insert, update on decider.matchup_votes to authenticated;

-- Keeps votes_count live on the matchup so "all votes are in" is visible over
-- realtime without exposing individual votes. definer: clients can't write
-- matchups. Counting votes (not incrementing) makes concurrent inserts exact.
create function decider.sync_vote_count()
returns trigger
language plpgsql security definer
set search_path = decider, public
as $$
declare
  affected uuid[];
begin
  -- Cover updates too: the upsert grant technically lets a vote move between
  -- matchups, and a recount only on insert would leave the old one inflated.
  affected := case tg_op
    when 'INSERT' then array[new.matchup_id]
    when 'DELETE' then array[old.matchup_id]
    else array[new.matchup_id, old.matchup_id]
  end;
  update decider.matchups m
     set votes_count = (select count(*) from decider.matchup_votes v where v.matchup_id = m.id)
   where m.id = any (affected);
  return coalesce(new, old);
end;
$$;

create trigger matchup_votes_sync_count
  after insert or update or delete on decider.matchup_votes
  for each row execute function decider.sync_vote_count();

-- ---------------------------------------------------------------------------
-- Internal helpers. Revoked from clients at the bottom of this file; callers
-- are expected to hold the room's `for update` lock.

-- No I/L/O/0/1 — codes get read aloud across a table.
create function decider._new_code()
returns text
language plpgsql
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  candidate text;
begin
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
      into candidate
      from generate_series(1, 4);
    exit when not exists (select 1 from decider.rooms where code = candidate);
  end loop;
  return candidate;
end;
$$;

create function decider._timer_seconds(p_room uuid)
returns int
language sql stable
as $$
  select coalesce((settings->>'timer_seconds')::int, 20)
  from decider.rooms where id = p_room;
$$;

-- Swipe winner math: most approvals (yes + super), then most supers, then
-- fastest average yes-latency ("instant chemistry" as the tiebreak), then
-- submission order. Deterministic all the way down.
create function decider._reveal_swipe(p_room uuid)
returns void
language plpgsql
as $$
declare
  v_winner uuid;
begin
  select o.id into v_winner
  from decider.options o
  left join decider.swipes s on s.option_id = o.id
  where o.room_id = p_room
  group by o.id, o.created_at
  order by
    count(*) filter (where s.verdict in ('yes', 'super')) desc,
    count(*) filter (where s.verdict = 'super') desc,
    avg(s.latency_ms) filter (where s.verdict in ('yes', 'super')) asc nulls last,
    o.created_at asc,
    o.id asc
  limit 1;

  update decider.rooms
     set phase = 'revealed', winner_option = v_winner
   where id = p_room;
end;
$$;

-- Push a resolved matchup's winner into the next round, or crown the champion.
create function decider._propagate(p_matchup decider.matchups)
returns void
language plpgsql
as $$
declare
  moved int;
begin
  if p_matchup.slot % 2 = 0 then
    update decider.matchups set option_a = p_matchup.winner
     where room_id = p_matchup.room_id
       and round = p_matchup.round + 1
       and slot = p_matchup.slot / 2;
  else
    update decider.matchups set option_b = p_matchup.winner
     where room_id = p_matchup.room_id
       and round = p_matchup.round + 1
       and slot = p_matchup.slot / 2;
  end if;
  get diagnostics moved = row_count;

  if moved = 0 then
    -- No next round: that was the final.
    update decider.rooms
       set phase = 'revealed', winner_option = p_matchup.winner
     where id = p_matchup.room_id;
  end if;
end;
$$;

-- Bring the next ready matchup live, one at a time, earliest round first.
-- Later-round matchups only have both slots filled once their feeders are
-- done, so (round, slot) order never skips ahead of a playable matchup.
create function decider._go_live_next(p_room uuid)
returns void
language plpgsql
as $$
declare
  nxt decider.matchups;
begin
  if exists (
    select 1 from decider.matchups
    where room_id = p_room and status in ('live', 'tiebreak')
  ) then
    return;
  end if;

  select * into nxt
  from decider.matchups
  where room_id = p_room
    and status = 'pending'
    and option_a is not null
    and option_b is not null
  order by round, slot
  limit 1;

  if nxt.id is not null then
    -- +5s of grace: clients spend ~5s on the previous matchup's tally beat
    -- and the bracket overview before this one is even on screen, so the
    -- clock starts padded rather than already running down.
    update decider.matchups
       set status = 'live',
           ends_at = now() + make_interval(secs => decider._timer_seconds(p_room) + 5)
     where id = nxt.id;
  end if;
end;
$$;

-- Random seeding, padded to a power of two with byes. Every matchup gets a
-- real option on the a-side (size/2 <= n always holds), so byes never face
-- each other; they resolve instantly and propagate before the first ball.
create function decider._seed_bracket(p_room uuid)
returns void
language plpgsql
as $$
declare
  ids uuid[];
  n int;
  size int := 1;
  cnt int;
  rnd int := 0;
  s int;
  bye decider.matchups;
begin
  select array_agg(id order by random()) into ids
  from decider.options where room_id = p_room;
  n := coalesce(array_length(ids, 1), 0);

  while size < n loop
    size := size * 2;
  end loop;

  -- Skeleton for every round, so propagation is a plain update.
  cnt := size / 2;
  while cnt >= 1 loop
    rnd := rnd + 1;
    for s in 0..cnt - 1 loop
      insert into decider.matchups (room_id, round, slot) values (p_room, rnd, s);
    end loop;
    cnt := cnt / 2;
  end loop;

  -- Round 1: a-side takes the first size/2 options, b-side the rest.
  for s in 0..(size / 2) - 1 loop
    update decider.matchups
       set option_a = ids[s + 1],
           option_b = case when size / 2 + s + 1 <= n then ids[size / 2 + s + 1] end
     where room_id = p_room and round = 1 and slot = s;
  end loop;

  for bye in
    select * from decider.matchups
    where room_id = p_room and round = 1 and option_b is null
  loop
    bye.winner := bye.option_a;
    update decider.matchups set status = 'done', winner = bye.option_a where id = bye.id;
    perform decider._propagate(bye);
  end loop;

  perform decider._go_live_next(p_room);
end;
$$;

-- ---------------------------------------------------------------------------
-- The client-facing RPCs.

create function decider.create_room(
  p_mode decider.room_mode,
  p_question text,
  p_name text,
  p_accent text default null,
  p_options jsonb default '[]',
  p_settings jsonb default '{}'
)
returns jsonb
language plpgsql security definer
set search_path = decider, public
as $$
declare
  r decider.rooms;
  me decider.players;
  opt jsonb;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;

  insert into decider.rooms (code, mode, question, accent, host_id, settings)
  values (
    decider._new_code(),
    p_mode,
    p_question,
    coalesce(p_accent, (array['lime', 'tangerine', 'violet', 'cyan'])[1 + floor(random() * 4)::int]),
    auth.uid(),
    -- Sanitize the timer here so a bad value fails the create, not
    -- start_voting on a room that already has people in it.
    jsonb_build_object('anonymous', true) || coalesce(p_settings, '{}')
      || jsonb_build_object('timer_seconds',
           least(300, greatest(5, coalesce((p_settings->>'timer_seconds')::int, 20))))
  )
  returning * into r;

  insert into decider.players (room_id, user_id, name)
  values (r.id, auth.uid(), p_name)
  returning * into me;

  for opt in select value from jsonb_array_elements(coalesce(p_options, '[]'::jsonb)) loop
    insert into decider.options (room_id, label, pitch)
    values (r.id, opt->>'label', nullif(opt->>'pitch', ''));
  end loop;

  return jsonb_build_object('room', to_jsonb(r), 'player', to_jsonb(me));
end;
$$;

-- What the join screen shows before you're a member. definer: the caller has
-- no select policy on the room yet, and that's the point. The winner label
-- rides along once revealed — the OG image on the result link is the growth
-- loop, so it's public to anyone holding the code by design.
create function decider.peek_room(p_code text)
returns jsonb
language sql stable security definer
set search_path = decider, public
as $$
  select jsonb_build_object(
    'question', r.question,
    'mode', r.mode,
    'accent', r.accent,
    'phase', r.phase,
    'players', (select count(*) from decider.players p where p.room_id = r.id),
    'winner', case when r.phase = 'revealed'
      then (select o.label from decider.options o where o.id = r.winner_option)
    end
  )
  from decider.rooms r
  where r.code = upper(trim(p_code));
$$;

-- Idempotent for someone already in the room (phone-lock reconnects land
-- here), so rejoining works in any phase; fresh joins close once voting starts.
create function decider.join_room(p_code text, p_name text)
returns jsonb
language plpgsql security definer
set search_path = decider, public
as $$
declare
  r decider.rooms;
  me decider.players;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;

  select * into r from decider.rooms where code = upper(trim(p_code)) for update;
  if r.id is null then
    raise exception 'no room with that code';
  end if;

  select * into me from decider.players where room_id = r.id and user_id = auth.uid();
  if me.id is null then
    if r.phase not in ('lobby', 'submitting') then
      raise exception 'voting has already started';
    end if;
    insert into decider.players (room_id, user_id, name)
    values (r.id, auth.uid(), p_name)
    returning * into me;
  end if;

  return jsonb_build_object('room', to_jsonb(r), 'player', to_jsonb(me));
end;
$$;

-- Host-only phase transitions.
create function decider.advance_room(p_room uuid, p_action text)
returns void
language plpgsql security definer
set search_path = decider, public
as $$
declare
  r decider.rooms;
  n int;
begin
  select * into r from decider.rooms where id = p_room for update;
  if r.id is null then
    raise exception 'no such room';
  end if;
  if r.host_id <> auth.uid() then
    raise exception 'only the host can do that';
  end if;

  if p_action = 'open_submissions' then
    if r.phase <> 'lobby' then
      raise exception 'submissions can only open from the lobby';
    end if;
    update decider.rooms set phase = 'submitting' where id = p_room;

  elsif p_action = 'start_voting' then
    if r.phase not in ('lobby', 'submitting') then
      raise exception 'voting has already started';
    end if;
    select count(*) into n from decider.options where room_id = p_room;
    if n < 1 or (r.mode = 'bracket' and n < 2) then
      raise exception 'not enough options to vote on';
    end if;
    update decider.rooms set phase = 'voting' where id = p_room;
    if r.mode = 'bracket' then
      perform decider._seed_bracket(p_room);
    end if;

  elsif p_action = 'finish_voting' then
    -- Host force-close for swipe rooms; brackets end via their final matchup.
    if r.phase <> 'voting' or r.mode <> 'swipe' then
      raise exception 'nothing to finish';
    end if;
    perform decider._reveal_swipe(p_room);

  elsif p_action = 'extend_timer' then
    if r.mode <> 'bracket' or r.phase <> 'voting' then
      raise exception 'no timer to extend';
    end if;
    update decider.matchups
       set ends_at = greatest(ends_at, now()) + interval '15 seconds'
     where room_id = p_room and status = 'live';

  else
    raise exception 'unknown action %', p_action;
  end if;
end;
$$;

-- "I'm done swiping." Flips the room to revealed once the last player is done.
create function decider.mark_done(p_room uuid)
returns void
language plpgsql security definer
set search_path = decider, public
as $$
declare
  r decider.rooms;
  remaining int;
begin
  select * into r from decider.rooms where id = p_room for update;
  if r.id is null then
    raise exception 'no such room';
  end if;
  if r.phase = 'revealed' then
    return; -- late duplicate call; harmless
  end if;
  if r.phase <> 'voting' or r.mode <> 'swipe' then
    raise exception 'nothing to be done with';
  end if;

  update decider.players
     set done_voting = true
   where room_id = p_room and user_id = auth.uid();
  if not found then
    raise exception 'you are not in this room';
  end if;

  select count(*) into remaining
  from decider.players
  where room_id = p_room and not done_voting;

  if remaining = 0 then
    perform decider._reveal_swipe(p_room);
  end if;
end;
$$;

-- Tally the live matchup and move the bracket along. Any member may call it —
-- on the timer, or when votes_count says everyone's in — and any number may
-- call it at once: the room lock serializes them and every "not ready" or
-- "already resolved" path is a silent no-op.
-- Ties: one sudden-death revote, then status 'tiebreak' for the host.
create function decider.advance_matchup(p_matchup uuid)
returns void
language plpgsql security definer
set search_path = decider, public
as $$
declare
  m decider.matchups;
  r decider.rooms;
  total_players int;
  v_a int;
  v_b int;
begin
  select * into r from decider.rooms
   where id = (select room_id from decider.matchups where id = p_matchup)
   for update;
  if r.id is null then
    raise exception 'no such matchup';
  end if;
  if not decider.is_member(r.id) then
    raise exception 'you are not in this room';
  end if;

  select * into m from decider.matchups where id = p_matchup;
  if m.status <> 'live' then
    return; -- someone beat us to it
  end if;

  -- Readiness is judged on the real vote rows, not the trigger-maintained
  -- votes_count — that column is a display convenience, not an input.
  select count(*) into total_players from decider.players where room_id = r.id;
  select count(*) filter (where choice = 'a'),
         count(*) filter (where choice = 'b')
    into v_a, v_b
  from decider.matchup_votes where matchup_id = m.id;

  if v_a + v_b < total_players and now() < m.ends_at then
    return; -- not everyone's in and the clock is still running
  end if;

  if v_a = v_b then
    if not m.revoted then
      -- Sudden death: wipe the votes, restart the clock, go again.
      delete from decider.matchup_votes where matchup_id = m.id; -- trigger zeroes votes_count
      update decider.matchups
         set revoted = true,
             ends_at = now() + make_interval(secs => decider._timer_seconds(r.id))
       where id = m.id;
    else
      -- Tied twice: captain's call.
      update decider.matchups
         set status = 'tiebreak', votes_a = v_a, votes_b = v_b
       where id = m.id;
    end if;
    return;
  end if;

  m.winner := case when v_a > v_b then m.option_a else m.option_b end;
  update decider.matchups
     set status = 'done', winner = m.winner, votes_a = v_a, votes_b = v_b
   where id = m.id;

  perform decider._propagate(m);
  perform decider._go_live_next(r.id);
end;
$$;

-- The captain's call on a double tie. Host only.
create function decider.break_tie(p_matchup uuid, p_winner uuid)
returns void
language plpgsql security definer
set search_path = decider, public
as $$
declare
  m decider.matchups;
  r decider.rooms;
begin
  select * into r from decider.rooms
   where id = (select room_id from decider.matchups where id = p_matchup)
   for update;
  if r.id is null then
    raise exception 'no such matchup';
  end if;
  if r.host_id <> auth.uid() then
    raise exception 'only the host can break a tie';
  end if;

  select * into m from decider.matchups where id = p_matchup;
  if m.status <> 'tiebreak' then
    raise exception 'this matchup is not waiting on a tiebreak';
  end if;
  -- `null not in (a, b)` is NULL, not false — without the explicit check a
  -- null winner would slip through and wedge the bracket.
  if p_winner is null or p_winner not in (m.option_a, m.option_b) then
    raise exception 'the winner has to be one of the two options';
  end if;

  m.winner := p_winner;
  update decider.matchups set status = 'done', winner = p_winner where id = m.id;

  perform decider._propagate(m);
  perform decider._go_live_next(r.id);
end;
$$;

-- The lifeboat for a vanished host (phones die, people bail). Any member may
-- take the wheel; the server can't see presence, so it doesn't pretend to
-- judge absence — the UI only offers the button once the host has been gone
-- a while, and a room's members are all friends by construction.
create function decider.claim_host(p_room uuid)
returns void
language plpgsql security definer
set search_path = decider, public
as $$
declare
  r decider.rooms;
begin
  select * into r from decider.rooms where id = p_room for update;
  if r.id is null then
    raise exception 'no such room';
  end if;
  if not decider.is_member(p_room) then
    raise exception 'you are not in this room';
  end if;
  update decider.rooms set host_id = auth.uid() where id = p_room;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function grants. Postgres grants execute to public by default, so strip
-- everything and re-grant only the client-facing API.

revoke execute on all functions in schema decider from public, anon, authenticated;
grant execute on function decider.is_member(uuid) to authenticated; -- policies call it as the querying user
grant execute on function decider.create_room(decider.room_mode, text, text, text, jsonb, jsonb) to authenticated;
grant execute on function decider.peek_room(text) to anon, authenticated;
grant execute on function decider.join_room(text, text) to authenticated;
grant execute on function decider.advance_room(uuid, text) to authenticated;
grant execute on function decider.mark_done(uuid) to authenticated;
grant execute on function decider.advance_matchup(uuid) to authenticated;
grant execute on function decider.break_tie(uuid, uuid) to authenticated;
grant execute on function decider.claim_host(uuid) to authenticated;

-- Realtime. Publication membership is dropped with the schema, so it's
-- re-added on every push. Votes aren't published; votes_count on matchups is
-- the live signal.
alter publication supabase_realtime add table decider.rooms;
alter publication supabase_realtime add table decider.players;
alter publication supabase_realtime add table decider.options;
alter publication supabase_realtime add table decider.matchups;

-- Rooms are ephemeral: sweep anything older than a week. cron.schedule
-- upserts by name, so repeated pushes don't stack jobs.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule(
      'decider-cleanup',
      '41 4 * * *',
      'delete from decider.rooms where created_at < now() - interval ''7 days'''
    );
  end if;
end;
$$;
