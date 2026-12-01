-- Researched course details for the public course pages: a website, a course map link and a par list, each with the web
-- pages it came from. A nightly routine finds them and sends them through submit_course_research(); the site shows only
-- the rows the database itself has accepted. See docs/COURSE_RESEARCH.md.
--
-- This is not player data and never claims to be: researched pars are shown with their source and are never called
-- "confirmed by players". A course whose pars players have confirmed (course_layouts.verified) always wins over
-- researched pars. Nothing here changes what the app does.
--
-- The routine writes through a function that holds a secret key (only its SHA-256 hash is stored, set once by hand),
-- the same pattern as growth_report() in migration 0030, so it needs no admin credential. The rules for what is shown are
-- enforced here, not by whoever sends the data.

create table public.course_research_key (
  hash text primary key check (hash ~ '^[0-9a-f]{64}$')
);
alter table public.course_research_key enable row level security;
revoke all on public.course_research_key from public, anon, authenticated;   -- only the function below reads it

-- True when every address in the list is an https link without spaces.
create or replace function public.all_https(urls text[]) returns boolean
language sql immutable as $$
  select coalesce(bool_and(u ~ '^https://[^[:space:]]+$' and length(u) <= 500), false) from unnest(urls) as u
$$;

create table public.course_research (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  kind text not null check (kind in ('website', 'map', 'pars')),
  url text,                                   -- the course's website, or a link to a map of the course
  pars int[],                                 -- one par per hole, in order
  source_urls text[] not null,                -- the web pages the answer was found on
  -- Found on the course's own site, its park's, or PDGA's, as opposed to a third party.
  authoritative boolean not null default false,
  -- Only 'accepted' rows are public. 'pending' is stored but hidden; 'rejected' is a person's no and is never overwritten.
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  note text check (note is null or length(note) <= 300),   -- private, never exposed
  found_at timestamptz not null default now(),
  unique (course_id, kind),
  check (cardinality(source_urls) between 1 and 5 and public.all_https(source_urls)),
  check (kind = 'pars' or (url is not null and pars is null and url ~ '^https://[^[:space:]]+$' and length(url) <= 500)),
  check (kind <> 'pars' or (url is null and pars is not null and cardinality(pars) between 1 and 36 and pars <@ array[2, 3, 4, 5, 6]))
);
create index course_research_status on public.course_research (status);

alter table public.course_research enable row level security;
create policy "accepted research is public" on public.course_research for select to anon, authenticated using (status = 'accepted');
revoke all on public.course_research from public, anon, authenticated;
-- Everything except the private note. Rows are only ever written by the function below.
grant select (id, course_id, kind, url, pars, source_urls, authoritative, status, found_at) on public.course_research to anon, authenticated;

-- Stores up to 50 findings. Each item: { course_id, kind, url | pars, source_urls, authoritative?, note? }.
-- A finding is accepted (shown) when it is authoritative or comes from two different websites; otherwise it is stored as
-- pending. Pars for a course whose pars players have confirmed are always pending. A row a person rejected is left alone.
-- An item that fails a rule comes back with an error and does not stop the others. Returns one result per item.
create or replace function public.submit_course_research(p_key text, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  item jsonb;
  results jsonb := '[]'::jsonb;
  v_course uuid; v_kind text; v_url text; v_pars int[]; v_sources text[]; v_auth boolean; v_note text;
  v_hosts int; v_status text; v_existing text;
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

      -- Different websites, by host name, so five pages of one site count once.
      v_hosts := (select count(distinct lower(substring(u from '^https://([^/:?#]+)'))) from unnest(v_sources) as u);
      v_status := case when v_auth or v_hosts >= 2 then 'accepted' else 'pending' end;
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
