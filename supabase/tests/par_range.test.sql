-- Tests for migration 0037 (a par may be 1 to 15).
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
  a uuid := pg_temp.make_user('par_a'); b uuid := pg_temp.make_user('par_b'); lid uuid; cid uuid; res text;
begin
  perform pg_temp.assert(not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace
                                      and prosrc ilike '%between 2 and 6%'), 'no function still limits a par to 2 to 6');

  -- add_course takes 1 to 15 and refuses anything else.
  perform pg_temp.as_user(a);
  select layout_id, course_id into lid, cid from add_course('Wide Par DGC', 'Reno, NV', array[1, 15, 7, 3]);
  perform pg_temp.assert((select array_agg(par order by number) from holes where layout_id = lid) = '{1,15,7,3}', 'pars 1 to 15 are stored');
  begin
    perform add_course('Too Wide DGC', 'Reno, NV', array[3, 16]);
    raise exception 'FAILED: par 16 should be refused';
  exception when raise_exception then
    perform pg_temp.assert(sqlerrm like '%between 1 and 15%', 'par 16 refused: ' || sqlerrm);
  end;
  begin
    perform add_course('Too Low DGC', 'Reno, NV', array[3, 0]);
    raise exception 'FAILED: par 0 should be refused';
  exception when raise_exception then
    perform pg_temp.assert(sqlerrm like '%between 1 and 15%', 'par 0 refused: ' || sqlerrm);
  end;

  -- a suggestion with a wide par is accepted, and two players agreeing on it verify the course
  perform pg_temp.as_user(b);
  res := suggest_layout(lid, '{1,15,7,3}');
  perform pg_temp.assert(res = 'verified', 'a second player agreeing on pars 1 to 15 verifies the course: ' || coalesce(res, 'null'));
  begin
    perform suggest_layout(lid, '{3,16}');
    raise exception 'FAILED: a suggestion with par 16 should be refused';
  exception when raise_exception then
    perform pg_temp.assert(sqlerrm like '%between 1 and 15%', 'suggestion with par 16 refused: ' || sqlerrm);
  end;

  -- the holes constraint itself
  begin
    insert into holes (layout_id, number, par) values (lid, 99, 16);
    raise exception 'FAILED: a stored par of 16 should be refused';
  exception when check_violation then
    null;
  end;
end $$;

select 'par_range: all tests passed' as result;
