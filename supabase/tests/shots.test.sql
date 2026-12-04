-- Tests for migration 0040 (private throw positions). Run by supabase/tests/run.sh against a scratch database that has
-- every migration applied. Each block raises an exception on the first failed assertion and rolls back its own data.
\set ON_ERROR_STOP on

create or replace function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(u::text, ''), false)
$$;

create or replace function pg_temp.make_user(name text) returns uuid language plpgsql as $$
declare uid uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, raw_user_meta_data)
  values (uid, name || '@example.com',
          jsonb_build_object('display_name', name, 'birth_year', 1990, 'age_confirmed', 'true'));
  return uid;
end $$;

create or replace function pg_temp.assert(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if;
end $$;

create or replace function pg_temp.make_layout() returns uuid language plpgsql as $$
declare cid uuid := gen_random_uuid(); lid uuid := gen_random_uuid();
begin
  insert into courses (id, name) values (cid, 'Test Course ' || cid);
  insert into course_layouts (id, course_id, hole_count) values (lid, cid, 1);
  insert into holes (layout_id, number, par) values (lid, 1, 3);
  return lid;
end $$;

create or replace function pg_temp.push_round(rid uuid, lid uuid, seats jsonb) returns void language plpgsql as $$
begin
  perform sync_round(jsonb_build_object(
    'round', jsonb_build_object('id', rid, 'layout_id', lid, 'started_at', now(), 'finished_at', now()),
    'players', seats,
    'scores', (select jsonb_agg(jsonb_build_object('round_player_id', s ->> 'id', 'hole_number', 1,
                                                   'strokes', 3, 'updated_at', now()))
               from jsonb_array_elements(seats) s)));
end $$;

create or replace function pg_temp.two_throws() returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('hole', 1, 'seq', 1, 'kind', 'throw', 'lat', 40.0, 'lng', -75.0, 'accuracy_m', 5, 'taken_at', now()),
    jsonb_build_object('hole', 1, 'seq', 2, 'kind', 'holed', 'lat', 40.001, 'lng', -75.0, 'accuracy_m', 6, 'taken_at', now()))
$$;

-- 1. The owner stores shots, reads them back, and replaces them (a removed tap is really gone; an empty list clears them).
do $$
declare
  brian uuid := pg_temp.make_user('shots1'); lid uuid := pg_temp.make_layout(); rid uuid := gen_random_uuid();
  pb uuid := gen_random_uuid(); n int;
begin
  perform pg_temp.as_user(brian);
  perform pg_temp.push_round(rid, lid, jsonb_build_array(jsonb_build_object('id', pb, 'user_id', brian, 'position', 0)));
  perform pg_temp.assert(sync_shots(rid, pg_temp.two_throws()) = 'ok', 'owner can store shots');

  set local role authenticated;
  select count(*) into n from shots where round_id = rid;
  reset role;
  perform pg_temp.assert(n = 2, 'owner reads back their two shots, got ' || n);

  perform pg_temp.assert(sync_shots(rid, jsonb_build_array(pg_temp.two_throws() -> 0)) = 'ok', 'replace');
  perform pg_temp.assert((select count(*) from shots where round_id = rid) = 1, 'the removed shot is gone');
  perform pg_temp.assert(sync_shots(rid, '[]'::jsonb) = 'ok', 'empty list');
  perform pg_temp.assert((select count(*) from shots where round_id = rid) = 0, 'an empty list clears them');

  perform pg_temp.assert(sync_shots(gen_random_uuid(), pg_temp.two_throws()) = 'not_found', 'a round the server does not have');
  perform pg_temp.as_user(null);
  perform pg_temp.assert(sync_shots(rid, pg_temp.two_throws()) = 'not_signed_in', 'signed out');
  raise exception 'rollback';
exception when others then
  if sqlerrm <> 'rollback' then raise; end if;
end $$;

-- 2. Nobody else sees or writes them: not a friend in the round, not another user.
do $$
declare
  brian uuid := pg_temp.make_user('shots2'); john uuid := pg_temp.make_user('shots3'); other uuid := pg_temp.make_user('shots4');
  lid uuid := pg_temp.make_layout(); rid uuid := gen_random_uuid();
  pb uuid := gen_random_uuid(); pj uuid := gen_random_uuid(); n int;
begin
  insert into friendships (requester, addressee, status) values (brian, john, 'accepted');
  perform pg_temp.as_user(brian);
  perform pg_temp.push_round(rid, lid, jsonb_build_array(
    jsonb_build_object('id', pb, 'user_id', brian, 'position', 0), jsonb_build_object('id', pj, 'user_id', john, 'position', 1)));
  perform sync_shots(rid, pg_temp.two_throws());

  perform pg_temp.as_user(john);
  set local role authenticated;
  select count(*) into n from shots;
  reset role;
  perform pg_temp.assert(n = 0, 'a friend in the round cannot read the owner''s shots, saw ' || n);
  perform pg_temp.assert(sync_shots(rid, pg_temp.two_throws()) = 'not_found', 'a friend cannot write shots into the round');

  perform pg_temp.as_user(other);
  set local role authenticated;
  select count(*) into n from shots;
  reset role;
  perform pg_temp.assert(n = 0, 'a stranger cannot read them');
  perform pg_temp.assert((select count(*) from shots where user_id = brian) = 2, 'the owner''s shots are untouched');

  perform pg_temp.assert(not has_table_privilege('authenticated', 'public.shots', 'insert'), 'no direct insert');
  perform pg_temp.assert(not has_table_privilege('authenticated', 'public.shots', 'update'), 'no direct update');
  perform pg_temp.assert(not has_table_privilege('authenticated', 'public.shots', 'delete'), 'no direct delete');
  perform pg_temp.assert(not has_table_privilege('anon', 'public.shots', 'select'), 'guests cannot read');
  perform pg_temp.assert(not has_function_privilege('anon', 'public.sync_shots(uuid, jsonb)', 'execute'), 'guests cannot write');
  raise exception 'rollback';
exception when others then
  if sqlerrm <> 'rollback' then raise; end if;
end $$;

-- 3. Bad data is refused.
do $$
declare
  brian uuid := pg_temp.make_user('shots5'); lid uuid := pg_temp.make_layout(); rid uuid := gen_random_uuid();
  pb uuid := gen_random_uuid(); bad jsonb; failed boolean;
begin
  perform pg_temp.as_user(brian);
  perform pg_temp.push_round(rid, lid, jsonb_build_array(jsonb_build_object('id', pb, 'user_id', brian, 'position', 0)));
  foreach bad in array array[
    '[{"hole":1,"seq":1,"kind":"throw","lat":91,"lng":0,"taken_at":"2026-12-04T10:00:00Z"}]'::jsonb,
    '[{"hole":1,"seq":1,"kind":"teleport","lat":1,"lng":1,"taken_at":"2026-12-04T10:00:00Z"}]'::jsonb,
    '[{"hole":1,"seq":1,"kind":"throw","lat":1,"taken_at":"2026-12-04T10:00:00Z"}]'::jsonb,
    '[{"hole":0,"seq":1,"kind":"throw","lat":1,"lng":1,"taken_at":"2026-12-04T10:00:00Z"}]'::jsonb,
    '{"not":"a list"}'::jsonb
  ] loop
    failed := false;
    begin
      perform sync_shots(rid, bad);
    exception when others then failed := true;
    end;
    perform pg_temp.assert(failed, 'refused: ' || bad::text);
  end loop;
  perform pg_temp.assert((select count(*) from shots where round_id = rid) = 0, 'nothing was stored');
  -- A shot with no position is fine (a missed throw or a penalty).
  perform pg_temp.assert(sync_shots(rid, '[{"hole":1,"seq":1,"kind":"unknown","taken_at":"2026-12-04T10:00:00Z"}]'::jsonb) = 'ok', 'no position');
  raise exception 'rollback';
exception when others then
  if sqlerrm <> 'rollback' then raise; end if;
end $$;

-- 4. Deleting the round removes the owner's shots even though a friend who kept their scores keeps the round.
do $$
declare
  brian uuid := pg_temp.make_user('shots6'); john uuid := pg_temp.make_user('shots7');
  lid uuid := pg_temp.make_layout(); rid uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); pj uuid := gen_random_uuid();
begin
  insert into friendships (requester, addressee, status) values (brian, john, 'accepted');
  perform pg_temp.as_user(brian);
  perform pg_temp.push_round(rid, lid, jsonb_build_array(
    jsonb_build_object('id', pb, 'user_id', brian, 'position', 0), jsonb_build_object('id', pj, 'user_id', john, 'position', 1)));
  perform sync_shots(rid, pg_temp.two_throws());
  perform pg_temp.as_user(john);
  perform respond_round_confirmation(rid, true);
  perform pg_temp.as_user(brian);
  perform pg_temp.assert(delete_round(rid) = 'ok', 'round deleted');
  perform pg_temp.assert(exists (select 1 from rounds where id = rid), 'the round stays for the friend who kept their scores');
  perform pg_temp.assert((select count(*) from shots where round_id = rid) = 0, 'the owner''s shots are gone');
  perform pg_temp.assert(sync_shots(rid, pg_temp.two_throws()) = 'deleted', 'a late sync cannot bring them back');
  raise exception 'rollback';
exception when others then
  if sqlerrm <> 'rollback' then raise; end if;
end $$;

-- 5. Deleting the account removes the shots.
do $$
declare
  brian uuid := pg_temp.make_user('shots8'); lid uuid := pg_temp.make_layout(); rid uuid := gen_random_uuid();
  pb uuid := gen_random_uuid();
begin
  perform pg_temp.as_user(brian);
  perform pg_temp.push_round(rid, lid, jsonb_build_array(jsonb_build_object('id', pb, 'user_id', brian, 'position', 0)));
  perform sync_shots(rid, pg_temp.two_throws());
  delete from auth.users where id = brian;
  perform pg_temp.assert((select count(*) from shots where user_id = brian) = 0, 'no shots left after the account is deleted');
  raise exception 'rollback';
exception when others then
  if sqlerrm <> 'rollback' then raise; end if;
end $$;

\echo shots tests passed
