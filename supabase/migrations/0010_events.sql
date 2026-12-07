-- Run this in the Supabase SQL editor (or `supabase db push` if the CLI is linked).

-- Appointments in the Calendar section. `day` is the local calendar date, so
-- an appointment stays on its day regardless of time zone. `start`/`end` are
-- local "HH:MM" times; both null for an all-day appointment.
create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  day date not null,
  start text check (start ~ '^\d{2}:\d{2}$'),
  "end" text check ("end" ~ '^\d{2}:\d{2}$'),
  notes text not null default '',
  created_at timestamptz not null default now(),
  check ((start is null) = ("end" is null)),
  check (start is null or "end" > start)
);

create index if not exists events_user_day_idx on events (user_id, day);

alter table events enable row level security;

drop policy if exists "own events" on events;
create policy "own events" on events for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
