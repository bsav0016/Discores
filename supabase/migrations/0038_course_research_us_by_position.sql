-- The research queue's "US first" rule (0034) went by the two-letter code at the end of the area, but some codes are shared:
-- DE is Delaware and Germany (107 courses), WA is Washington and Western Australia, ME is Maine and Montenegro. German courses
-- were being researched as if they were American. A course is now American only when its code is a US state (or DC) AND its
-- position is in the US (longitude -180 to -66, latitude 17 to 72, which takes in Alaska and Hawaii); a course with no position
-- falls back to the code alone. Only the ordering changes; the function is otherwise 0034's.

create or replace function public.next_courses_to_research(p_key text, p_n int default 10) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  n int := least(greatest(coalesce(p_n, 10), 1), 50);
  result jsonb;
begin
  if p_key is null or length(p_key) < 16
     or not exists (select 1 from course_research_key where hash = encode(sha256(convert_to(p_key, 'utf8')), 'hex')) then
    raise exception 'not allowed';
  end if;

  with us as (
    select array['AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY']::text[] as states
  ),
  place as (
    -- "Raleigh, NC" -> "NC": US courses first (the app is used in the US), then places with many courses first, since their pages are the most visited.
    select c.id, c.name, c.area,
           coalesce(substring(c.area from ',\s*([^,]+)$') = any (us.states), false)
             and (coalesce(c.exact_location, c.location_approx) is null
                  or ((coalesce(c.exact_location, c.location_approx))[0] between -180 and -66
                      and (coalesce(c.exact_location, c.location_approx))[1] between 17 and 72)) as is_us,
           count(*) over (partition by substring(c.area from ',\s*([^,]+)$')) as place_size
    from courses c
    cross join us
    where not exists (select 1 from course_research_tried t where t.course_id = c.id)
      and not exists (select 1 from course_layouts l where l.course_id = c.id and l.verified)
      and c.name is not null and length(btrim(c.name)) > 0
  ),
  picked as (
    select id, name, area from place order by is_us desc, place_size desc, area nulls last, name, id limit n
  ),
  marked as (
    insert into course_research_tried (course_id) select id from picked returning course_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'area', p.area) order by p.area nulls last, p.name), '[]'::jsonb)
    into result
  from picked p join marked m on m.course_id = p.id;

  return result;
end $$;
revoke all on function public.next_courses_to_research(text, int) from public;
grant execute on function public.next_courses_to_research(text, int) to anon, authenticated;
