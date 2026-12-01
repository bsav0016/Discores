-- Tests for migration 0032 (researched course details). Run by supabase/tests/run.sh after every migration.
\set ON_ERROR_STOP on

create or replace function pg_temp.assert(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if;
end $$;

create or replace function pg_temp.refused(k text) returns boolean language plpgsql as $$
begin
  perform submit_course_research(k, '[]'::jsonb);
  return false;
exception when others then
  return sqlerrm = 'not allowed';
end $$;

do $$
declare
  key text := 'a-long-random-research-key-0123456789';
  c1 uuid := gen_random_uuid(); c2 uuid := gen_random_uuid(); c3 uuid := gen_random_uuid(); c4 uuid := gen_random_uuid();
  lid uuid := gen_random_uuid();
  r jsonb; n int;
begin
  insert into courses (id, name, area) values (c1, 'Maple Hill', 'Raleigh, NC'), (c2, 'Oak Run', 'Cary, NC'),
    (c3, 'Pine Ridge', 'Apex, NC'), (c4, 'Elm Park', 'Durham, NC');

  -- No key stored: nothing is allowed. Then the wrong key, a short key and no key are refused.
  perform pg_temp.assert(pg_temp.refused(key), 'refused while no key is stored');
  insert into course_research_key (hash) values (encode(sha256(convert_to(key, 'utf8')), 'hex'));
  perform pg_temp.assert(pg_temp.refused('another-long-random-wrong-key-1234'), 'a wrong key is refused');
  perform pg_temp.assert(pg_temp.refused('short'), 'a short key is refused');
  perform pg_temp.assert(pg_temp.refused(null), 'a null key is refused');

  -- An authoritative finding is accepted straight away.
  r := submit_course_research(key, jsonb_build_array(jsonb_build_object(
    'course_id', c1, 'kind', 'website', 'url', 'https://maplehilldiscgolf.example/', 'authoritative', true,
    'source_urls', jsonb_build_array('https://maplehilldiscgolf.example/'))));
  perform pg_temp.assert(r -> 0 ->> 'status' = 'accepted', 'an authoritative website is accepted');

  -- One source the routine did not call authoritative is shown too: whatever it finds is accepted.
  r := submit_course_research(key, jsonb_build_array(
    jsonb_build_object('course_id', c2, 'kind', 'website', 'url', 'https://oakrun.example/', 'source_urls', jsonb_build_array('https://directory.example/oak')),
    jsonb_build_object('course_id', c3, 'kind', 'map', 'url', 'https://maps.example/pine.pdf',
                       'source_urls', jsonb_build_array('https://a.example/x', 'https://a.example/y'))));
  perform pg_temp.assert(r -> 0 ->> 'status' = 'accepted', 'one non-authoritative source is accepted');
  perform pg_temp.assert(r -> 1 ->> 'status' = 'accepted', 'so are two pages of one website');

  -- A later finding for the same course and kind replaces the old one.
  r := submit_course_research(key, jsonb_build_array(jsonb_build_object(
    'course_id', c2, 'kind', 'website', 'url', 'https://oakrun.example/',
    'source_urls', jsonb_build_array('https://directory.example/oak', 'https://other.example/oak-run'))));
  perform pg_temp.assert(r -> 0 ->> 'status' = 'accepted', 'a later finding is accepted');
  select count(*) into n from course_research where course_id = c2 and kind = 'website';
  perform pg_temp.assert(n = 1, 'a new finding replaces the old one for the same course and kind');

  -- Pars: accepted with a good source, and only 2 to 6 per hole.
  r := submit_course_research(key, jsonb_build_array(jsonb_build_object(
    'course_id', c1, 'kind', 'pars', 'pars', jsonb_build_array(3, 3, 4, 3, 5, 3, 4, 3, 3), 'authoritative', true,
    'source_urls', jsonb_build_array('https://maplehilldiscgolf.example/scorecard'))));
  perform pg_temp.assert(r -> 0 ->> 'status' = 'accepted', 'good pars from an authoritative source are accepted');
  r := submit_course_research(key, jsonb_build_array(
    jsonb_build_object('course_id', c3, 'kind', 'pars', 'pars', jsonb_build_array(3, 7, 3), 'authoritative', true, 'source_urls', jsonb_build_array('https://x.example/')),
    jsonb_build_object('course_id', c3, 'kind', 'pars', 'pars', jsonb_build_array(3, 1, 3), 'authoritative', true, 'source_urls', jsonb_build_array('https://x.example/')),
    jsonb_build_object('course_id', c3, 'kind', 'pars', 'pars', '[]'::jsonb, 'authoritative', true, 'source_urls', jsonb_build_array('https://x.example/')),
    jsonb_build_object('course_id', c3, 'kind', 'pars', 'pars', jsonb_build_array(3, null, 3), 'authoritative', true, 'source_urls', jsonb_build_array('https://x.example/'))));
  perform pg_temp.assert((r -> 0) ? 'error' and (r -> 1) ? 'error' and (r -> 2) ? 'error' and (r -> 3) ? 'error',
                         'pars outside 2 to 6, an empty list and a missing par are refused');

  -- Bad links and bad items are refused one by one without stopping the rest.
  r := submit_course_research(key, jsonb_build_array(
    jsonb_build_object('course_id', c4, 'kind', 'website', 'url', 'http://insecure.example/', 'authoritative', true, 'source_urls', jsonb_build_array('https://x.example/')),
    jsonb_build_object('course_id', c4, 'kind', 'website', 'url', 'https://ok.example/', 'authoritative', true, 'source_urls', jsonb_build_array('http://x.example/')),
    jsonb_build_object('course_id', c4, 'kind', 'website', 'url', 'https://has space.example/', 'authoritative', true, 'source_urls', jsonb_build_array('https://x.example/')),
    jsonb_build_object('course_id', c4, 'kind', 'website', 'url', 'https://ok.example/', 'authoritative', true, 'source_urls', '[]'::jsonb),
    jsonb_build_object('course_id', c4, 'kind', 'nonsense', 'url', 'https://ok.example/', 'authoritative', true, 'source_urls', jsonb_build_array('https://x.example/')),
    jsonb_build_object('course_id', gen_random_uuid(), 'kind', 'website', 'url', 'https://ok.example/', 'authoritative', true, 'source_urls', jsonb_build_array('https://x.example/')),
    jsonb_build_object('course_id', c4, 'kind', 'website', 'url', 'https://good.example/', 'authoritative', true, 'source_urls', jsonb_build_array('https://good.example/'))));
  perform pg_temp.assert((r -> 0) ? 'error' and (r -> 1) ? 'error' and (r -> 2) ? 'error' and (r -> 3) ? 'error'
                         and (r -> 4) ? 'error' and (r -> 5) ? 'error', 'http links, spaces, no source, an unknown kind and an unknown course are refused');
  perform pg_temp.assert(r -> 6 ->> 'status' = 'accepted', 'a good item after bad ones still goes through');

  -- At most 50 items in one call; not an array is refused.
  begin
    perform submit_course_research(key, (select jsonb_agg('{}'::jsonb) from generate_series(1, 51)));
    raise exception 'FAILED: more than 50 items accepted';
  exception when others then
    perform pg_temp.assert(sqlerrm like 'send an array%', 'more than 50 items are refused');
  end;
  begin
    perform submit_course_research(key, '{"a":1}'::jsonb);
    raise exception 'FAILED: an object was accepted';
  exception when others then
    perform pg_temp.assert(sqlerrm like 'send an array%', 'something that is not an array is refused');
  end;

  -- A person's "rejected" is never undone by a later run.
  update course_research set status = 'rejected' where course_id = c1 and kind = 'website';
  r := submit_course_research(key, jsonb_build_array(jsonb_build_object(
    'course_id', c1, 'kind', 'website', 'url', 'https://maplehilldiscgolf.example/', 'authoritative', true,
    'source_urls', jsonb_build_array('https://maplehilldiscgolf.example/'))));
  perform pg_temp.assert((r -> 0 ->> 'result') like 'skipped%', 'a rejected finding is skipped');
  perform pg_temp.assert((select status from course_research where course_id = c1 and kind = 'website') = 'rejected', 'and stays rejected');

  -- Pars players have confirmed win over researched pars.
  insert into course_layouts (id, course_id, name, hole_count, verified) values (lid, c4, 'Default', 9, true);
  r := submit_course_research(key, jsonb_build_array(jsonb_build_object(
    'course_id', c4, 'kind', 'pars', 'pars', jsonb_build_array(3, 3, 3, 3, 3, 3, 3, 3, 3), 'authoritative', true,
    'source_urls', jsonb_build_array('https://good.example/card'))));
  perform pg_temp.assert(r -> 0 ->> 'status' = 'pending', 'researched pars are hidden for a course whose pars players confirmed');

  -- What the public can see: accepted rows only, and never the private note. Nobody can write directly.
  update course_research set note = 'private reasoning' where course_id = c2 and kind = 'website';
  set local role anon;
  perform pg_temp.assert((select count(*) from course_research) = (select count(*) from course_research where status = 'accepted'),
                         'anon sees only accepted rows');
  perform pg_temp.assert((select count(*) from course_research where status <> 'accepted') = 0, 'no pending or rejected row is visible');
  perform pg_temp.assert((select count(*) from course_research where kind = 'pars') = 1, 'the accepted par list is visible');
  begin
    perform note from course_research;
    raise exception 'FAILED: the private note was readable';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into course_research (course_id, kind, url, source_urls, status) values (c3, 'website', 'https://x.example/', array['https://x.example/'], 'accepted');
    raise exception 'FAILED: anon could insert';
  exception when insufficient_privilege then null;
  end;
  begin
    update course_research set status = 'accepted';
    raise exception 'FAILED: anon could update';
  exception when insufficient_privilege then null;
  end;
  begin
    select * from course_research_key;
    raise exception 'FAILED: the key table was readable';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- Deleting a course removes its research.
  delete from courses where id = c2;
  perform pg_temp.assert(not exists (select 1 from course_research where course_id = c2), 'research goes with its course');
end $$;
