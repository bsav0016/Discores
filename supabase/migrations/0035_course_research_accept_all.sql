-- Course research: everything the routine finds is shown. Until now a finding from one source the routine did not call
-- authoritative waited as 'pending' for a second website. Now submit_course_research() accepts every valid finding; a person
-- can still reject a wrong one (it is then never overwritten). Only researched pars for a course whose pars players have
-- confirmed stay pending, because players' data wins. The routine's own 'authoritative' flag is still stored, for information.
-- Rows already pending (other than those pars) are accepted by this migration.

create or replace function public.submit_course_research(p_key text, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  item jsonb;
  results jsonb := '[]'::jsonb;
  v_course uuid; v_kind text; v_url text; v_pars int[]; v_sources text[]; v_auth boolean; v_note text;
  v_status text; v_existing text;
begin
  if p_key is null or length(p_key) < 16
     or not exists (select 1 from course_research_key where hash = encode(sha256(convert_to(p_key, 'utf8')), 'hex')) then
    raise exception 'not allowed';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 50 then
    raise exception 'send an array of at most 50 items';
  end if;

  for item in select * from jsonb_array_elements(p_items) loop
    begin
      v_course := (item ->> 'course_id')::uuid;
      v_kind := item ->> 'kind';
      v_url := item ->> 'url';
      v_note := item ->> 'note';
      v_auth := coalesce((item ->> 'authoritative')::boolean, false);
      v_sources := array(select jsonb_array_elements_text(coalesce(item -> 'source_urls', '[]'::jsonb)));
      v_pars := case when v_kind = 'pars' then array(select e::int from jsonb_array_elements_text(item -> 'pars') as e) end;
      if v_kind = 'pars' then v_url := null; end if;
      if v_kind in ('website', 'map') then v_pars := null; end if;

      if not exists (select 1 from courses where id = v_course) then raise exception 'no such course'; end if;
      select status into v_existing from course_research where course_id = v_course and kind = v_kind;
      if v_existing = 'rejected' then
        results := results || jsonb_build_object('course_id', v_course, 'kind', v_kind, 'result', 'skipped: rejected earlier');
        continue;
      end if;

      -- Whatever the routine found is shown; a person rejects what is wrong (docs/COURSE_RESEARCH.md).
      v_status := 'accepted';
      if v_kind = 'pars' and exists (select 1 from course_layouts l where l.course_id = v_course and l.verified) then
        v_status := 'pending';   -- players' own confirmed pars win
      end if;

      insert into course_research (course_id, kind, url, pars, source_urls, authoritative, status, note)
      values (v_course, v_kind, v_url, v_pars, v_sources, v_auth, v_status, v_note)
      on conflict (course_id, kind) do update
        set url = excluded.url, pars = excluded.pars, source_urls = excluded.source_urls, authoritative = excluded.authoritative,
            status = excluded.status, note = excluded.note, found_at = now();
      results := results || jsonb_build_object('course_id', v_course, 'kind', v_kind, 'status', v_status);
    exception when others then
      results := results || jsonb_build_object('course_id', item ->> 'course_id', 'kind', item ->> 'kind', 'error', sqlerrm);
    end;
  end loop;
  return results;
end $$;
revoke all on function public.submit_course_research(text, jsonb) from public;
grant execute on function public.submit_course_research(text, jsonb) to anon, authenticated;

update public.course_research r set status = 'accepted'
where r.status = 'pending'
  and not (r.kind = 'pars' and exists (select 1 from public.course_layouts l where l.course_id = r.course_id and l.verified));
