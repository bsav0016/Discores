-- A player who adds a course can say where it is and whether that position is public.
--
-- Courses taken from OpenStreetMap and Overture keep their exact position public (it is public data about a public place, and
-- the course map on the website shows it). Until now a course a player added had no position at all. add_course() now takes an
-- optional position (p_lat, p_lng) and a choice, p_exact:
--   * p_exact true  : the exact position is stored in exact_location, which anyone can read, so the course shows on the public
--                     map at the right spot.
--   * p_exact false : only the rounded position (about 1 km) is stored in location_approx, as before for public use, and
--                     exact_location stays empty. The course is still found by search and still works for rounds.
-- Either way a position is optional: with none given nothing changes for the course. exact_location is only ever filled when
-- the player chose to share it, so exact positions that are readable are exactly the ones that are meant to be public.
--
-- The older three-argument call (older app versions) still works: the new arguments have defaults.

drop function if exists public.add_course(text, text, int[]);

create or replace function public.add_course(
  p_name text, p_area text, p_pars int[], p_lat double precision default null, p_lng double precision default null,
  p_exact boolean default false)
returns table (layout_id uuid, course_id uuid)
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  nm text := trim(coalesce(p_name, ''));
  ar text := nullif(trim(coalesce(p_area, '')), '');
  n int := coalesce(array_length(p_pars, 1), 0);
  cid uuid;
  lid uuid;
  approx point;
  exact point;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if char_length(nm) not between 2 and 80 then raise exception 'Course name must be 2 to 80 characters'; end if;
  if ar is not null and char_length(ar) > 80 then raise exception 'Area must be 80 characters or fewer'; end if;
  if n not between 1 and 36 then raise exception 'A course needs 1 to 36 holes'; end if;
  if exists (select 1 from unnest(p_pars) x where x is null or x not between 2 and 6) then
    raise exception 'Par must be between 2 and 6';
  end if;
  if (p_lat is null) <> (p_lng is null) then raise exception 'Send both a latitude and a longitude, or neither'; end if;
  if p_lat is not null and (p_lat not between -90 and 90 or p_lng not between -180 and 180) then
    raise exception 'That position is not on the map';
  end if;
  if (select count(*) from courses where created_by = uid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'You have added too many courses today. Try again tomorrow';
  end if;
  if exists (select 1 from courses c where lower(c.name) = lower(nm) and lower(coalesce(c.area, '')) = lower(coalesce(ar, ''))) then
    raise exception 'A course with that name and area already exists. Search for it instead';
  end if;

  if p_lat is not null then
    approx := point(round(p_lng::numeric, 2), round(p_lat::numeric, 2));   -- about 1 km, like the other rounded positions
    if coalesce(p_exact, false) then exact := point(p_lng, p_lat); end if;
  end if;

  insert into courses (name, area, source, created_by, location_approx, exact_location)
  values (nm, ar, 'user', uid, approx, exact) returning id into cid;
  insert into course_layouts (course_id, hole_count) values (cid, n) returning id into lid;
  insert into holes (layout_id, number, par)
    select lid, i, p_pars[i] from generate_series(1, n) i;
  -- The pars the player entered count as their suggestion for the course: when another player later sets identical
  -- pars for it (suggest_layout, 0023), the course is verified.
  insert into layout_suggestions (layout_id, user_id, pars) values (lid, uid, p_pars);
  return query select lid, cid;
end $$;
revoke all on function public.add_course(text, text, int[], double precision, double precision, boolean) from public, anon;
grant execute on function public.add_course(text, text, int[], double precision, double precision, boolean) to authenticated;
