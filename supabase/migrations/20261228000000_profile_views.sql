-- Weekly profile views. One row per viewer per profile, cleared every week.
create table if not exists public.profile_views (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  viewer_id  uuid not null references public.profiles(id) on delete cascade,
  primary key (profile_id, viewer_id)
);

-- No policies on purpose: nobody can read who viewed whom from the app.
alter table public.profile_views enable row level security;

create or replace function public.record_profile_view(p_profile uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.profile_views (profile_id, viewer_id)
  select p_profile, auth.uid()
  where auth.uid() is not null and auth.uid() <> p_profile
  on conflict do nothing;
$$;

revoke all on function public.record_profile_view(uuid) from public, anon;
grant execute on function public.record_profile_view(uuid) to authenticated;

-- Tells people with MORE THAN 5 viewers, then clears the week.
create or replace function public.send_profile_view_summaries()
returns void
language sql
security definer
set search_path = public
as $$
  with cleared as (
    delete from public.profile_views returning profile_id
  )
  insert into public.notifications (user_id, type, content, metadata)
  select profile_id, 'system',
         count(*) || ' students viewed your profile this week.',
         jsonb_build_object('profile_views', count(*))
  from cleared
  group by profile_id
  having count(*) > 5;
$$;

revoke all on function public.send_profile_view_summaries() from public, anon, authenticated;

-- Every Sunday at 18:00 in Harare (16:00 UTC).
create extension if not exists pg_cron;
select cron.schedule('profile-views-weekly', '0 16 * * 0',
  'select public.send_profile_view_summaries()');
