-- A hole's par may be 1 to 15, not only 2 to 6. Players type the par when it is not one of the usual 2 to 6 (a short par 1, a
-- very long par 7 or more, or a hole a club plays differently); the app shows 2 to 6 as buttons and takes any whole number
-- from 1 to 15 typed in. Researched pars (course_research) keep the stricter 2 to 6: they come from web pages and a par of
-- 1 or 12 there is far more likely a misread number than a real hole.
--
-- Changed: the two constraints that hold a par (holes, layout_suggestions) and the four functions that check one
-- (add_course, suggest_layout, sync_round, resolve_course_report). The functions are rewritten from their current
-- definitions with the limits replaced, so nothing else about them changes; the migration fails if one is not as expected.

alter table public.holes drop constraint holes_par_check;
alter table public.holes add constraint holes_par_check check (par between 1 and 15);

alter table public.layout_suggestions drop constraint layout_suggestions_pars_valid;
alter table public.layout_suggestions add constraint layout_suggestions_pars_valid check (
  array_length(pars, 1) between 1 and 36 and array_position(pars, null) is null and 1 <= all (pars) and 15 >= all (pars));

do $$
declare
  f regprocedure;
  def text;
  changed text;
begin
  foreach f in array array[
    'public.add_course(text, text, integer[], double precision, double precision, boolean)'::regprocedure,
    'public.suggest_layout(uuid, integer[])'::regprocedure,
    'public.sync_round(jsonb)'::regprocedure,
    'public.resolve_course_report(uuid, text, text, text, integer[])'::regprocedure
  ] loop
    def := pg_get_functiondef(f);
    changed := replace(replace(replace(def, 'not between 2 and 6', 'not between 1 and 15'),
                               'Par must be between 2 and 6', 'Par must be between 1 and 15'),
                       'par 2 to 6', 'par 1 to 15');
    if changed = def then raise exception 'migration 0037: % has no par limit to change', f; end if;
    if changed like '%between 2 and 6%' then raise exception 'migration 0037: % still limits a par to 2 to 6', f; end if;
    execute changed;
  end loop;
end $$;
