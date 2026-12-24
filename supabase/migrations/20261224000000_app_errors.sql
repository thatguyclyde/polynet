-- Crash reports from the app. Anyone can add one; nobody can read them from
-- the app. View them in the Supabase dashboard (Table Editor > app_errors).
create table if not exists app_errors (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text check (length(kind) <= 40),
  message text check (length(message) <= 500),
  stack text check (length(stack) <= 2000),
  page text check (length(page) <= 200),
  device text check (length(device) <= 300)
);
alter table app_errors enable row level security;
drop policy if exists "Anyone can report an error" on app_errors;
create policy "Anyone can report an error" on app_errors
  for insert to anon, authenticated with check (true);
