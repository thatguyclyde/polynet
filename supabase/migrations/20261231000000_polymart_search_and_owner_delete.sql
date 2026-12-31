-- pg_trgm matches near-spellings. It comes with Postgres, so no extra cost.
create extension if not exists pg_trgm with schema extensions;

-- PolyMart search in the database: only the matches travel to the phone.
-- security invoker: the caller's row access rules still apply.
create or replace function public.search_listings(
  p_query text, p_region text default null, p_mine boolean default false,
  p_category text default 'all', p_limit int default 20, p_offset int default 0)
returns setof public.marketplace_listings
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with words as (
    select distinct w from regexp_split_to_table(lower(btrim(left(p_query, 80))), '[^a-z0-9+#]+') w
    where w <> '' limit 6
  )
  select l.*
  from public.marketplace_listings l
  cross join lateral (
    select count(*) as wanted, count(*) filter (where s.score > 0) as found, sum(s.score) as total
    from words
    cross join lateral (
      select greatest(
        case when position(w in lower(l.title)) > 0 then 2
             when length(w) >= 4 and word_similarity(w, lower(l.title)) >= 0.45 then 1.6 else 0 end,
        case when position(w in lower(coalesce(l.category, ''))) > 0 then 1 else 0 end,
        case when position(w in lower(coalesce(l.description, ''))) > 0 then 0.5 else 0 end
      ) as score
    ) s
  ) m
  where l.sold = false
    and coalesce(to_jsonb(l) ->> 'hidden', 'false') <> 'true'
    and (p_category = 'all' or l.category = p_category)
    and case when p_mine then p_region is null or l.region = p_region
             else l.shared_all or l.region = p_region end
    and m.wanted > 0 and m.found = m.wanted
  order by m.total desc, l.created_at desc, l.id
  limit least(p_limit, 50) offset greatest(p_offset, 0);
$$;

grant execute on function public.search_listings(text, text, boolean, text, int, int) to authenticated;

-- Sellers may delete their own listings.
drop policy if exists "Sellers delete own listings" on public.marketplace_listings;
create policy "Sellers delete own listings" on public.marketplace_listings
  for delete to authenticated using (seller_id = auth.uid());
