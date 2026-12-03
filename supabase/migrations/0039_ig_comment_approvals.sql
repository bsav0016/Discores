-- One-tap approval of the Instagram comments suggested for the Discores account (discores_app). A script on the owner's PC drafts a
-- comment for a post by a course or club account and emails it; the email links to a page on the site that shows the exact
-- comment, and one button there approves it. The PC then posts what was approved. Nothing is ever posted without that approval.
--
-- Not player data: this table only holds the owner's own marketing drafts (account name, post link, comment text). Nobody can
-- read or write it directly. The PC uses a key (the same one the course research uses; only its hash is stored) to queue
-- drafts, collect approved ones and mark them sent. The page uses two functions open to everyone, and each needs the long random
-- token that is only in the owner's email: ig_comment_preview shows one comment, ig_approve approves it (within three days).

create table public.ig_comment_approvals (
  token uuid primary key default gen_random_uuid(),
  post_id text not null unique,
  handle text not null check (handle ~ '^[a-z0-9._]{1,30}$'),
  url text not null check (url ~ '^https://www\.instagram\.com/[A-Za-z0-9_./-]{1,200}$'),
  body text not null check (char_length(body) between 1 and 400),
  status text not null default 'pending' check (status in ('pending', 'approved', 'sent', 'failed')),
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  sent_at timestamptz
);
alter table public.ig_comment_approvals enable row level security;
revoke all on public.ig_comment_approvals from public, anon, authenticated;   -- only the functions below touch it

-- True when the key is the research key (its hash is in course_research_key).
create or replace function public.ig_key_ok(p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_key is not null and length(p_key) >= 16
     and exists (select 1 from course_research_key where hash = encode(sha256(convert_to(p_key, 'utf8')), 'hex'))
$$;
revoke all on function public.ig_key_ok(text) from public, anon, authenticated;

-- Queues up to 10 drafts: [{post_id, handle, url, body}]. Returns [{post_id, token}] (an already queued post keeps its token).
create or replace function public.ig_queue_comments(p_key text, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare item jsonb; t uuid; out jsonb := '[]'::jsonb;
begin
  if not ig_key_ok(p_key) then raise exception 'not allowed'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 10 then
    raise exception 'send an array of at most 10 items';
  end if;
  for item in select * from jsonb_array_elements(p_items) loop
    insert into ig_comment_approvals (post_id, handle, url, body)
    values (item ->> 'post_id', item ->> 'handle', item ->> 'url', item ->> 'body')
    on conflict (post_id) do nothing;
    select token into t from ig_comment_approvals where post_id = item ->> 'post_id';
    out := out || jsonb_build_object('post_id', item ->> 'post_id', 'token', t);
  end loop;
  return out;
end $$;
revoke all on function public.ig_queue_comments(text, jsonb) from public;
grant execute on function public.ig_queue_comments(text, jsonb) to anon, authenticated;

-- What the approval page shows for a token: {handle, url, body, status}, status 'expired' after three days, null for an unknown token.
create or replace function public.ig_comment_preview(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('handle', handle, 'url', url, 'body', body,
                            'status', case when status = 'pending' and created_at < now() - interval '3 days' then 'expired' else status end)
  from ig_comment_approvals where token = p_token
$$;
revoke all on function public.ig_comment_preview(uuid) from public;
grant execute on function public.ig_comment_preview(uuid) to anon, authenticated;

-- Approves a pending comment: 'approved', 'already' (it was approved or sent before), 'expired' or 'unknown'.
create or replace function public.ig_approve(p_token uuid) returns text
language plpgsql security definer set search_path = public as $$
declare r ig_comment_approvals;
begin
  select * into r from ig_comment_approvals where token = p_token for update;
  if not found then return 'unknown'; end if;
  if r.status <> 'pending' then return 'already'; end if;
  if r.created_at < now() - interval '3 days' then return 'expired'; end if;
  update ig_comment_approvals set status = 'approved', approved_at = now() where token = p_token;
  return 'approved';
end $$;
revoke all on function public.ig_approve(uuid) from public;
grant execute on function public.ig_approve(uuid) to anon, authenticated;

-- The approved comments waiting to be posted (at most 5): [{token, handle, url, body}].
create or replace function public.ig_approved_comments(p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not ig_key_ok(p_key) then raise exception 'not allowed'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('token', token, 'handle', handle, 'url', url, 'body', body) order by approved_at)
                   from (select * from ig_comment_approvals where status = 'approved' order by approved_at limit 5) a), '[]'::jsonb);
end $$;
revoke all on function public.ig_approved_comments(text) from public;
grant execute on function public.ig_approved_comments(text) to anon, authenticated;

-- The PC says what became of an approved comment: 'sent' or 'failed' (a failed one is not tried again by itself).
create or replace function public.ig_mark_comment(p_key text, p_token uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not ig_key_ok(p_key) then raise exception 'not allowed'; end if;
  if p_status not in ('sent', 'failed') then raise exception 'status must be sent or failed'; end if;
  update ig_comment_approvals set status = p_status, sent_at = case when p_status = 'sent' then now() end
   where token = p_token and status = 'approved';
end $$;
revoke all on function public.ig_mark_comment(text, uuid, text) from public;
grant execute on function public.ig_mark_comment(text, uuid, text) to anon, authenticated;
