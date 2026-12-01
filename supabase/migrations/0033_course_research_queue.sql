-- The queue behind the nightly course research (migration 0032): which courses have been handed to the routine, so that none
-- is researched twice and a run that stops half way does not start over on the same courses.
--
-- next_courses_to_research(key, n) returns up to n courses that have never been handed out (and whose pars players have not
-- confirmed), biggest places first, and marks them as handed out. It uses the same secret key as submit_course_research.
-- To research a course again, delete its row from course_research_tried (docs/COURSE_RESEARCH.md).

create table public.course_research_tried (
  course_id uuid primary key references public.courses (id) on delete cascade,
  handed_out_at timestamptz not null default now()
);
alter table public.course_research_tried enable row level security;
revoke all on public.course_research_tried from public, anon, authenticated;   -- only the function below touches it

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

  with place as (
    -- "Raleigh, NC" -> "NC": courses in places with many courses first, since their pages are the most visited.
    select c.id, c.name, c.area,
           count(*) over (partition by substring(c.area from ',\s*([^,]+)$')) as place_size
    from courses c
    where not exists (select 1 from course_research_tried t where t.course_id = c.id)
      and not exists (select 1 from course_layouts l where l.course_id = c.id and l.verified)
      and c.name is not null and length(btrim(c.name)) > 0
  ),
  picked as (
    select id, name, area from place order by place_size desc, area nulls last, name, id limit n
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
