-- Tests for migration 0039 (one-tap approval of Instagram comment drafts).
\set ON_ERROR_STOP on

create or replace function pg_temp.assert(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if;
end $$;

create or replace function pg_temp.refused(sql text) returns boolean language plpgsql as $$
begin
  execute sql;
  return false;
exception when others then
  return true;
end $$;

do $$
declare
  key text := 'a-long-random-instagram-key-0123456789';
  q jsonb; t uuid; t2 uuid; res text; prev jsonb;
begin
  insert into course_research_key (hash) values (encode(sha256(convert_to(key, 'utf8')), 'hex'));

  -- Only the key queues drafts.
  perform pg_temp.assert(pg_temp.refused(format('select ig_queue_comments(%L, %L)', 'wrong-key-wrong-key-wrong-key', '[]')), 'a wrong key is refused');
  perform pg_temp.assert(pg_temp.refused(format('select ig_queue_comments(%L, %L)', 'short', '[]')), 'a short key is refused');
  perform pg_temp.assert(pg_temp.refused(format('select ig_approved_comments(%L)', 'wrong-key-wrong-key-wrong-key')), 'a wrong key cannot list approvals');

  -- Queue one draft: it comes back with a token, and queueing it again keeps the same token.
  q := ig_queue_comments(key, '[{"post_id": "anokacountyparks-Dg1", "handle": "anokacountyparks", "url": "https://www.instagram.com/anokacountyparks/p/Dg1/", "body": "A nice mix of winter events."}]');
  t := (q -> 0 ->> 'token')::uuid;
  perform pg_temp.assert(t is not null, 'a token is returned');
  perform pg_temp.assert((ig_queue_comments(key, '[{"post_id": "anokacountyparks-Dg1", "handle": "anokacountyparks", "url": "https://www.instagram.com/anokacountyparks/p/Dg1/", "body": "Different words."}]') -> 0 ->> 'token')::uuid = t,
                         'queueing the same post again keeps its token (and its first text)');
  perform pg_temp.assert(ig_comment_preview(t) ->> 'body' = 'A nice mix of winter events.', 'the first text is kept');

  -- Bad drafts are refused (not an instagram link, no text, a hostile handle, too long, too many).
  perform pg_temp.assert(pg_temp.refused(format('select ig_queue_comments(%L, %L)', key, '[{"post_id":"x1","handle":"a","url":"https://evil.example/p/1/","body":"hi"}]')), 'only instagram links');
  perform pg_temp.assert(pg_temp.refused(format('select ig_queue_comments(%L, %L)', key, '[{"post_id":"x2","handle":"a","url":"https://www.instagram.com/p/1/","body":""}]')), 'a comment needs text');
  perform pg_temp.assert(pg_temp.refused(format('select ig_queue_comments(%L, %L)', key, '[{"post_id":"x3","handle":"A B;","url":"https://www.instagram.com/p/1/","body":"hi"}]')), 'a plain handle only');
  perform pg_temp.assert(pg_temp.refused(format('select ig_queue_comments(%L, %L)', key, jsonb_build_array(jsonb_build_object('post_id','x4','handle','a','url','https://www.instagram.com/p/1/','body', repeat('x', 401))))), 'at most 400 characters');
  perform pg_temp.assert(pg_temp.refused(format('select ig_queue_comments(%L, %L)', key, (select jsonb_agg(jsonb_build_object('post_id','m'||g,'handle','a','url','https://www.instagram.com/p/1/','body','hi')) from generate_series(1, 11) g))), 'at most 10 at once');

  -- A pending comment is previewed, is not yet listed for posting, and an unknown token reveals nothing.
  perform pg_temp.assert(ig_comment_preview(t) ->> 'status' = 'pending' and ig_comment_preview(t) ->> 'handle' = 'anokacountyparks', 'preview of a pending comment');
  perform pg_temp.assert(ig_comment_preview(gen_random_uuid()) is null, 'an unknown token shows nothing');
  perform pg_temp.assert(jsonb_array_length(ig_approved_comments(key)) = 0, 'nothing approved yet: nothing to post');
  perform pg_temp.assert(ig_approve(gen_random_uuid()) = 'unknown', 'approving an unknown token');

  -- Approving: once, then 'already'; the PC then sees it, and marks it sent exactly once.
  res := ig_approve(t);
  perform pg_temp.assert(res = 'approved', 'approved: ' || res);
  perform pg_temp.assert(ig_approve(t) = 'already', 'approving twice is harmless');
  prev := ig_approved_comments(key);
  perform pg_temp.assert(jsonb_array_length(prev) = 1 and prev -> 0 ->> 'token' = t::text and prev -> 0 ->> 'body' = 'A nice mix of winter events.', 'the approved comment is listed');
  perform ig_mark_comment(key, t, 'sent');
  perform pg_temp.assert(jsonb_array_length(ig_approved_comments(key)) = 0, 'a sent comment is no longer listed');
  perform pg_temp.assert(ig_comment_preview(t) ->> 'status' = 'sent', 'status is sent');
  perform pg_temp.assert(pg_temp.refused(format('select ig_mark_comment(%L, %L, %L)', key, t, 'approved')), 'only sent or failed can be marked');
  perform pg_temp.assert(pg_temp.refused(format('select ig_mark_comment(%L, %L, %L)', 'wrong-key-wrong-key-wrong-key', t, 'sent')), 'a wrong key cannot mark');

  -- Three days later a pending comment can no longer be approved.
  t2 := (ig_queue_comments(key, '[{"post_id": "old-1", "handle": "oldclub", "url": "https://www.instagram.com/p/old1/", "body": "Looks great."}]') -> 0 ->> 'token')::uuid;
  update ig_comment_approvals set created_at = now() - interval '4 days' where token = t2;
  perform pg_temp.assert(ig_comment_preview(t2) ->> 'status' = 'expired', 'an old draft shows as expired');
  perform pg_temp.assert(ig_approve(t2) = 'expired', 'an old draft cannot be approved');

  -- Nobody can read or write the table directly.
  set local role anon;
  perform pg_temp.assert(pg_temp.refused('select * from ig_comment_approvals'), 'anon cannot read the table');
  perform pg_temp.assert(pg_temp.refused('delete from ig_comment_approvals'), 'anon cannot delete');
  perform pg_temp.assert(pg_temp.refused(format('select ig_approved_comments(%L)', key || 'x')), 'anon needs the key for the list');
  perform pg_temp.assert(ig_approve(gen_random_uuid()) = 'unknown', 'anon can use the approve function');
  reset role;
end $$;

select 'ig_comment_approvals: all tests passed' as result;
