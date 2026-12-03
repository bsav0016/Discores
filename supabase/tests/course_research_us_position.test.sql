-- Tests for migration 0038 (the research queue decides "US" by position as well as by the two-letter code).
\set ON_ERROR_STOP on

-- Like the queue test, this runs in a transaction that clears every course, so what it sees does not depend on other tests' data.
begin;

create or replace function pg_temp.assert(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if;
end $$;

do $$
declare
  key text := 'a-long-random-position-key-0123456789';
  r jsonb;
begin
  delete from course_research_tried;
  delete from courses;
  insert into course_research_key (hash) values (encode(sha256(convert_to(key, 'utf8')), 'hex'));

  -- Six German courses coded DE (a bigger place than Delaware), one real Delaware course, one in Western Australia coded WA,
  -- one in Washington state, and a course with no position in Texas.
  insert into courses (name, area, exact_location)
  select 'German ' || g, 'Dorf ' || g || ', DE', point(9.1 + g * 0.01, 48.5) from generate_series(1, 6) g;
  insert into courses (name, area, exact_location) values
    ('Delaware A', 'Wilmington, DE', point(-75.55, 39.74)),
    ('Perth A', 'Perth, WA', point(115.86, -31.95)),
    ('Seattle A', 'Seattle, WA', point(-122.33, 47.61));
  insert into courses (name, area, exact_location, location_approx) values ('Texas No Position', 'Austin, TX', null, null);

  -- Asked for four: the three American courses and the Texas one come first, never a German or Australian one.
  r := next_courses_to_research(key, 4);
  perform pg_temp.assert(jsonb_array_length(r) = 4, 'four courses handed out');
  perform pg_temp.assert((select count(*) from jsonb_array_elements(r) c where c ->> 'name' in ('Delaware A', 'Seattle A', 'Texas No Position')) = 3,
                         'the three American courses come first');
  perform pg_temp.assert(not exists (select 1 from jsonb_array_elements(r) c where c ->> 'name' = 'Perth A'), 'Western Australia is not Washington');
  perform pg_temp.assert((select count(*) from jsonb_array_elements(r) c where c ->> 'name' like 'German %') = 1,
                         'only one slot is left over for the German courses');
end $$;

rollback;

select 'course_research_us_position: all tests passed' as result;
