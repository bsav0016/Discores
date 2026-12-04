-- Throw tracking, stage 2 (issue #122): the player's own throw positions in a round they scored, kept private.
--
-- A player who turns on "Track my throws" records where they stood at the start of each throw (and at the basket). This is
-- precise location history, the most sensitive thing the app stores, so:
--   * Only the person who created the round has shots, and only for their own seat. Nobody else can read or write them: a
--     friend in the round, a friend of the owner, an admin through the app. There is no function that returns anyone's shots
--     but the caller's own.
--   * They are written only through sync_shots(), which replaces the caller's shots for one round in one go (so a deleted tap
--     or a turned-off tracker really removes the rows).
--   * They go when the round is deleted (delete_round leaves a round standing for friends who kept their scores, so a trigger
--     on its tombstone removes the owner's shots), when the round goes (cascade) and when the account goes (cascade).
--   * Nothing aggregates or publishes them yet. Course geometry from many players is a later stage and will be opt-in.

create table public.shots (
  user_id uuid not null references auth.users (id) on delete cascade,
  round_id uuid not null references public.rounds (id) on delete cascade,
  hole_number int not null check (hole_number between 1 and 100),
  seq int not null check (seq between 1 and 200),
  kind text not null check (kind in ('throw', 'penalty', 'unknown', 'holed')),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  accuracy_m real check (accuracy_m >= 0),
  taken_at timestamptz not null,
  primary key (round_id, user_id, hole_number, seq),
  check ((lat is null) = (lng is null))
);
create index shots_user_id_idx on public.shots (user_id);

alter table public.shots enable row level security;
revoke all on public.shots from public, anon, authenticated;
grant select on public.shots to authenticated;   -- reading your own rows, to restore them on a new phone
create policy shots_select_own on public.shots for select to authenticated using (user_id = auth.uid());

-- Replaces the caller's shots for one round with p_shots: [{hole, seq, kind, lat, lng, accuracy_m, taken_at}], at most 1500.
-- An empty list removes them all. Returns 'ok', 'not_signed_in', 'not_found' (not a round the caller created, or one that does
-- not exist yet: sync the round first) or 'deleted' (the round was deleted; nothing is stored).
create or replace function public.sync_shots(p_round uuid, p_shots jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return 'not_signed_in'; end if;
  if p_shots is null or jsonb_typeof(p_shots) <> 'array' or jsonb_array_length(p_shots) > 1500 then
    raise exception 'send an array of at most 1500 shots';
  end if;
  if exists (select 1 from round_tombstones where round_id = p_round and owner_id = uid) then return 'deleted'; end if;
  if not exists (select 1 from rounds where id = p_round and created_by = uid) then return 'not_found'; end if;

  delete from shots where round_id = p_round and user_id = uid;
  insert into shots (user_id, round_id, hole_number, seq, kind, lat, lng, accuracy_m, taken_at)
  select uid, p_round, x.hole, x.seq, x.kind, x.lat, x.lng, x.accuracy_m, x.taken_at
  from jsonb_to_recordset(p_shots) as x(hole int, seq int, kind text, lat double precision, lng double precision,
                                         accuracy_m real, taken_at timestamptz);
  return 'ok';
end $$;
revoke all on function public.sync_shots(uuid, jsonb) from public, anon;
grant execute on function public.sync_shots(uuid, jsonb) to authenticated;

-- delete_round() can leave the round standing for a friend who kept their scores. The owner's positions must not stay.
create or replace function public.shots_follow_tombstone() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from shots where round_id = new.round_id and user_id = new.owner_id;
  return new;
end $$;
revoke all on function public.shots_follow_tombstone() from public, anon, authenticated;

create trigger round_tombstones_delete_shots after insert on public.round_tombstones
  for each row execute function public.shots_follow_tombstone();
