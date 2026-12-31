-- People section in Skills search. security invoker: row access rules apply.
create or replace function public.search_people_by_name(p_query text, p_region text default null)
returns table (id uuid, full_name text, is_admin boolean, admin_title text,
               avatar_url text, region text)
language sql
stable
security invoker
set search_path = public
as $$
  select p.id, p.full_name::text, coalesce(p.is_admin, false), p.admin_title::text,
         p.avatar_url::text, p.region::text
  from public.profiles p
  where length(btrim(p_query)) >= 2
    and p.id <> auth.uid()
    and (p_region is null or p.region = p_region)
    -- position() treats % and _ as ordinary characters
    and position(lower(btrim(p_query)) in
        lower(case when p.is_admin and coalesce(p.admin_title, '') <> ''
                   then p.admin_title else coalesce(p.full_name, '') end)) > 0
  order by position(lower(btrim(p_query)) in lower(coalesce(p.full_name, ''))), p.full_name
  limit 5;
$$;

revoke all on function public.search_people_by_name(text, text) from public, anon;
grant execute on function public.search_people_by_name(text, text) to authenticated;
