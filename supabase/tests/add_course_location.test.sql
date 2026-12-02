-- Tests for migration 0036 (a player can give a course a position and choose whether it is public).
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

do $$
declare
  a uuid := pg_temp.make_user('loc_a'); cid uuid; lid uuid; pt point;
begin
  perform pg_temp.as_user(a);

  -- Shared: the exact position is stored, and the rounded one beside it.
  select course_id into cid from add_course('Shared Spot DGC', 'Lexington, KY', array[3, 3, 3], 38.040612, -84.503712, true);
  perform pg_temp.assert((select exact_location ~= point(-84.503712, 38.040612) from courses where id = cid), 'a shared course keeps its exact position');
  perform pg_temp.assert((select location_approx ~= point(-84.5, 38.04) from courses where id = cid), 'and a position rounded to about 1 km');

  -- Private: only the rounded position; the exact one is never stored.
  select course_id into cid from add_course('Private Spot DGC', 'Lexington, KY', array[3, 3], 38.040612, -84.503712, false);
  perform pg_temp.assert((select exact_location is null from courses where id = cid), 'a private course has no exact position');
  perform pg_temp.assert((select location_approx ~= point(-84.5, 38.04) from courses where id = cid), 'but its rounded position is kept');

  -- Not asking for sharing is private, and a position is optional.
  select course_id into cid from add_course('Default Spot DGC', null, array[3], 38.04, -84.5);
  perform pg_temp.assert((select exact_location is null from courses where id = cid), 'sharing is off unless asked for');
  select course_id into cid from add_course('No Position DGC', null, array[3]);
  perform pg_temp.assert((select exact_location is null and location_approx is null from courses where id = cid), 'with no position nothing is stored');
  select course_id, layout_id into cid, lid from add_course('Old Style Call DGC', 'Reno, NV', array[3, 4]);
  perform pg_temp.assert(lid is not null, 'the three-argument call still works');

  -- Bad positions are refused.
  begin
    perform add_course('Half A Position', null, array[3], 38.0, null);
    raise exception 'FAILED: a latitude without a longitude should be refused';
  exception when raise_exception then
    perform pg_temp.assert(sqlerrm like '%both a latitude and a longitude%', 'half a position refused: ' || sqlerrm);
  end;
  begin
    perform add_course('Off The Map', null, array[3], 91, 10, true);
    raise exception 'FAILED: a latitude of 91 should be refused';
  exception when raise_exception then
    perform pg_temp.assert(sqlerrm like '%not on the map%', 'off the map refused: ' || sqlerrm);
  end;
end $$;

select 'add_course_location: all tests passed' as result;
