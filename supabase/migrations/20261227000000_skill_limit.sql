-- A profile can list at most 5 skills (matches MAX_SKILLS in src/skillNames.js).
-- People who already have more keep them, but cannot add until they are under 5.
create or replace function public.enforce_skill_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Two quick taps cannot both slip past the count
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));
  if (select count(*) from public.skills where user_id = new.user_id) >= 5 then
    raise exception 'You can list up to 5 skills';
  end if;
  return new;
end;
$$;

drop trigger if exists skills_limit on public.skills;
create trigger skills_limit
  before insert on public.skills
  for each row execute function public.enforce_skill_limit();
