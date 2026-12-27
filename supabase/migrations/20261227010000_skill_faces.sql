-- Up to three people for each Skills card: { "Welding": [{full_name, avatar_url}, ...] }
-- security invoker: the caller's own row access rules still apply.
create or replace function public.skill_group_faces(p_groups jsonb, p_region text default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(jsonb_object_agg(g.key, f.faces), '{}'::jsonb)
  from jsonb_each(p_groups) g
  cross join lateral (
    select jsonb_agg(jsonb_build_object('full_name', x.full_name, 'avatar_url', x.avatar_url)) as faces
    from (
      select p.full_name, p.avatar_url
      from public.profiles p
      where (p_region is null or p.region = p_region)
        and exists (
          select 1 from public.skills s
          where s.user_id = p.id
            and lower(regexp_replace(btrim(s.skill_name), '\s+', ' ', 'g'))
                in (select jsonb_array_elements_text(g.value))
        )
      order by (p.avatar_url is null), p.id
      limit 3
    ) x
  ) f
  where f.faces is not null;
$$;

grant execute on function public.skill_group_faces(jsonb, text) to authenticated;
