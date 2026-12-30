-- WorkSlate Habits Schema & Row Level Security
-- Safe to run on an existing WorkSlate Supabase database.

-- 1. User-defined daily habits
create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) > 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists habits_user_order_idx
  on public.habits (user_id, sort_order, created_at);

drop trigger if exists habits_set_updated_at on public.habits;
create trigger habits_set_updated_at
  before update on public.habits
  for each row execute function public.set_updated_at();

alter table public.habits enable row level security;

drop policy if exists "Habits are viewable by owner" on public.habits;
create policy "Habits are viewable by owner"
  on public.habits for select
  using ((select auth.uid()) = user_id);

drop policy if exists "Habits are insertable by owner" on public.habits;
create policy "Habits are insertable by owner"
  on public.habits for insert
  with check ((select auth.uid()) = user_id);

drop policy if exists "Habits are updatable by owner" on public.habits;
create policy "Habits are updatable by owner"
  on public.habits for update
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Habits are deletable by owner" on public.habits;
create policy "Habits are deletable by owner"
  on public.habits for delete
  using ((select auth.uid()) = user_id);

-- 2. Daily completion logs (local log_date, one row per habit per day)
create table if not exists public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  habit_id uuid not null references public.habits(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  log_date date not null,
  created_at timestamptz not null default timezone('utc', now()),
  constraint habit_logs_unique_per_day unique (habit_id, log_date)
);

create index if not exists habit_logs_user_date_idx
  on public.habit_logs (user_id, log_date);

create index if not exists habit_logs_habit_idx
  on public.habit_logs (habit_id);

alter table public.habit_logs enable row level security;

drop policy if exists "Habit logs are viewable by owner" on public.habit_logs;
create policy "Habit logs are viewable by owner"
  on public.habit_logs for select
  using ((select auth.uid()) = user_id);

drop policy if exists "Habit logs are insertable by habit owner" on public.habit_logs;
create policy "Habit logs are insertable by habit owner"
  on public.habit_logs for insert
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.habits h
      where h.id = habit_id and h.user_id = (select auth.uid())
    )
  );

drop policy if exists "Habit logs are deletable by owner" on public.habit_logs;
create policy "Habit logs are deletable by owner"
  on public.habit_logs for delete
  using ((select auth.uid()) = user_id);
