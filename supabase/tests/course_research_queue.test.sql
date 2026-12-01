-- Tests for migration 0033 (the queue behind the nightly course research). Run by supabase/tests/run.sh after every migration.
\set ON_ERROR_STOP on

-- The queue hands out biggest places first, so this test needs a database with no other courses in it. Earlier tests leave courses
-- behind (and run.sh's file order differs between machines: on GitHub's runner course_research.test.sql runs first and leaves
-- three NC and two KY courses). So the whole test runs in a transaction: it clears every course, and the rollback at the end puts
-- the other tests' data back exactly as it was.
begin;

create or replace function pg_temp.assert(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if;
end $$;

create or replace function pg_temp.refused(k text) returns boolean language plpgsql as $$
begin
  perform next_courses_to_research(k, 1);
  return false;
exception when others then
  return sqlerrm = 'not allowed';
end $$;

do $$
declare
  key text := 'a-long-random-queue-key-0123456789ab';
  big int := 0; r jsonb; r2 jsonb; ids uuid[];
  verified_course uuid := gen_random_uuid();
begin
  -- Keep the test independent of whatever courses earlier tests left behind (undone by the rollback below).
  delete from course_research_tried;
  delete from courses;

  insert into courses (name, area)
  select 'Big ' || g, 'City ' || g || ', TX' from generate_series(1, 4) g;
  insert into courses (name, area) select 'Abroad ' || g, 'Town ' || g || ', FI' from generate_series(1, 6) g;   -- a bigger place than any US one, but not US
  insert into courses (name, area) values ('Mid A', 'Town, CO'), ('Mid B', 'Town, CO'), ('Small A', 'Village, WY');
  insert into courses (id, name, area) values (verified_course, 'Verified Park', 'Big, TX');
  insert into course_layouts (course_id, name, hole_count, verified) values (verified_course, 'Default', 9, true);
  insert into courses (name, area) values ('No Area', null);

  -- No key stored, then the wrong key, a short key, no key: all refused, and nothing is handed out.
  perform pg_temp.assert(pg_temp.refused(key), 'refused while no key is stored');
  insert into course_research_key (hash) values (encode(sha256(convert_to(key, 'utf8')), 'hex'));
  perform pg_temp.assert(pg_temp.refused('another-long-random-wrong-key-1234'), 'a wrong key is refused');
  perform pg_temp.assert(pg_temp.refused('short'), 'a short key is refused');
  perform pg_temp.assert(pg_temp.refused(null), 'a null key is refused');
  perform pg_temp.assert((select count(*) from course_research_tried) = 0, 'a refused call hands nothing out');

  -- Biggest places first: Texas has four of these courses, Colorado two, Wyoming one.
  r := next_courses_to_research(key, 4);
  perform pg_temp.assert(jsonb_array_length(r) = 4, 'asks for four, gets four');
  perform pg_temp.assert((select bool_and(c ->> 'area' like '%, TX') from jsonb_array_elements(r) c), 'the biggest place comes first');
  perform pg_temp.assert(not exists (select 1 from jsonb_array_elements(r) c where c ->> 'name' = 'Verified Park'),
                         'a course whose pars players confirmed is never handed out');
  perform pg_temp.assert((r -> 0) ? 'id' and (r -> 0) ? 'name' and (r -> 0) ? 'area' and not ((r -> 0) ? 'note'), 'each item has an id, name and area only');
  perform pg_temp.assert((select count(*) from course_research_tried where course_id in (select (c ->> 'id')::uuid from jsonb_array_elements(r) c)) = 4,
                         'handed-out courses are marked');

  -- The next call never repeats a course.
  r2 := next_courses_to_research(key, 3);
  perform pg_temp.assert(jsonb_array_length(r2) = 3, 'the next call gets the next three');
  perform pg_temp.assert((select count(*) from jsonb_array_elements(r) a join jsonb_array_elements(r2) b on a ->> 'id' = b ->> 'id') = 0,
                         'no course is handed out twice');
  perform pg_temp.assert((select count(*) from jsonb_array_elements(r2) c where c ->> 'area' like '%, CO') = 2, 'then the next biggest place');
  perform pg_temp.assert((select count(*) from jsonb_array_elements(r2) c where c ->> 'name' = 'Small A') = 1, 'US courses come before a bigger non-US place');

  -- n is clamped to 1..50 and a null n means ten; an empty queue gives an empty list. The test's own courses are nearly used up by
  -- now, so add enough more (after the ordering checks above, which need the small places) for these checks.
  insert into courses (name, area) select 'Filler ' || g, 'Town ' || g || ', ZZ' from generate_series(1, 60) g;
  perform pg_temp.assert(jsonb_array_length(next_courses_to_research(key, 0)) = 1, 'zero is raised to one');
  perform pg_temp.assert(jsonb_array_length(next_courses_to_research(key, -5)) = 1, 'a negative number is raised to one');
  r := next_courses_to_research(key, 1000);
  perform pg_temp.assert(jsonb_array_length(r) = 50, 'more than 50 is cut to 50');
  update course_research_tried set handed_out_at = now();
  insert into course_research_tried (course_id) select id from courses
    where not exists (select 1 from course_research_tried t where t.course_id = courses.id);
  perform pg_temp.assert(next_courses_to_research(key, 5) = '[]'::jsonb, 'an empty queue gives an empty list');

  -- Resetting a course puts it back in the queue.
  delete from course_research_tried where course_id = (select id from courses where name = 'Small A');
  r := next_courses_to_research(key, 5);
  perform pg_temp.assert(jsonb_array_length(r) = 1 and r -> 0 ->> 'name' = 'Small A', 'a reset course is handed out again');

  -- Nobody but the function can see or change the queue.
  set local role anon;
  begin
    perform count(*) from course_research_tried;
    raise exception 'FAILED: the queue was readable';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into course_research_tried (course_id) select id from courses limit 1;
    raise exception 'FAILED: anon could write to the queue';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- Deleting a course removes its queue row.
  delete from courses where name = 'No Area';
  perform pg_temp.assert(not exists (select 1 from course_research_tried t where not exists (select 1 from courses c where c.id = t.course_id)),
                         'queue rows go with their course');
end $$;

rollback;
