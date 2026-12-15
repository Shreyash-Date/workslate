-- WorkSlate Phase 3 Schema & Row Level Security
-- Safe to run on a fresh Supabase Postgres database.

-- 1. Shared updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- 2. User profiles (auto-populated on auth.users insert)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email text,
  has_seeded_today boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name'
    ),
    new.email
  )
  on conflict (id) do update
    set full_name = coalesce(excluded.full_name, public.profiles.full_name),
        email = coalesce(excluded.email, public.profiles.email);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;

drop policy if exists "Profiles are viewable by owner" on public.profiles;
create policy "Profiles are viewable by owner"
  on public.profiles for select
  using ((select auth.uid()) = id);

drop policy if exists "Profiles are insertable by owner" on public.profiles;
create policy "Profiles are insertable by owner"
  on public.profiles for insert
  with check ((select auth.uid()) = id);

drop policy if exists "Profiles are updatable by owner" on public.profiles;
create policy "Profiles are updatable by owner"
  on public.profiles for update
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- 3. Today sticky-note tasks
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default '',
  category text not null default 'GENERAL',
  color text not null default 'yellow'
    check (color in ('yellow', 'red', 'blue', 'green', 'orange')),
  completed boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists tasks_user_order_idx
  on public.tasks (user_id, sort_order, created_at);

drop trigger if exists tasks_set_updated_at on public.tasks;
create trigger tasks_set_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

alter table public.tasks enable row level security;

drop policy if exists "Tasks are viewable by owner" on public.tasks;
create policy "Tasks are viewable by owner"
  on public.tasks for select
  using ((select auth.uid()) = user_id);

drop policy if exists "Tasks are insertable by owner" on public.tasks;
create policy "Tasks are insertable by owner"
  on public.tasks for insert
  with check ((select auth.uid()) = user_id);

drop policy if exists "Tasks are updatable by owner" on public.tasks;
create policy "Tasks are updatable by owner"
  on public.tasks for update
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Tasks are deletable by owner" on public.tasks;
create policy "Tasks are deletable by owner"
  on public.tasks for delete
  using ((select auth.uid()) = user_id);

-- 4. Subtasks belonging to a task
create table if not exists public.subtasks (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default '',
  completed boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists subtasks_task_order_idx
  on public.subtasks (task_id, sort_order, created_at);

create index if not exists subtasks_user_idx
  on public.subtasks (user_id);

drop trigger if exists subtasks_set_updated_at on public.subtasks;
create trigger subtasks_set_updated_at
  before update on public.subtasks
  for each row execute function public.set_updated_at();

alter table public.subtasks enable row level security;

drop policy if exists "Subtasks are viewable by owner" on public.subtasks;
create policy "Subtasks are viewable by owner"
  on public.subtasks for select
  using ((select auth.uid()) = user_id);

drop policy if exists "Subtasks are insertable by task owner" on public.subtasks;
create policy "Subtasks are insertable by task owner"
  on public.subtasks for insert
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.tasks t
      where t.id = task_id and t.user_id = (select auth.uid())
    )
  );

drop policy if exists "Subtasks are updatable by task owner" on public.subtasks;
create policy "Subtasks are updatable by task owner"
  on public.subtasks for update
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.tasks t
      where t.id = task_id and t.user_id = (select auth.uid())
    )
  );

drop policy if exists "Subtasks are deletable by owner" on public.subtasks;
create policy "Subtasks are deletable by owner"
  on public.subtasks for delete
  using ((select auth.uid()) = user_id);

-- 5. Calendar events (local calendar date & wall-clock time)
create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  event_date date not null,
  start_time time not null,
  end_time time not null,
  category text not null default '',
  color text not null default 'yellow'
    check (color in ('yellow', 'red', 'blue', 'green', 'orange')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint calendar_events_valid_time check (end_time > start_time)
);

create index if not exists calendar_events_user_date_idx
  on public.calendar_events (user_id, event_date, start_time);

drop trigger if exists calendar_events_set_updated_at on public.calendar_events;
create trigger calendar_events_set_updated_at
  before update on public.calendar_events
  for each row execute function public.set_updated_at();

alter table public.calendar_events enable row level security;

drop policy if exists "Calendar events are viewable by owner" on public.calendar_events;
create policy "Calendar events are viewable by owner"
  on public.calendar_events for select
  using ((select auth.uid()) = user_id);

drop policy if exists "Calendar events are insertable by owner" on public.calendar_events;
create policy "Calendar events are insertable by owner"
  on public.calendar_events for insert
  with check ((select auth.uid()) = user_id);

drop policy if exists "Calendar events are updatable by owner" on public.calendar_events;
create policy "Calendar events are updatable by owner"
  on public.calendar_events for update
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Calendar events are deletable by owner" on public.calendar_events;
create policy "Calendar events are deletable by owner"
  on public.calendar_events for delete
  using ((select auth.uid()) = user_id);

-- 6. Completed focus sessions (local session_date + UTC completed_at timestamp)
create table if not exists public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  session_date date not null,
  duration_minutes integer not null check (duration_minutes > 0 and duration_minutes <= 240),
  completed_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists focus_sessions_user_date_idx
  on public.focus_sessions (user_id, session_date desc, completed_at desc);

alter table public.focus_sessions enable row level security;

drop policy if exists "Focus sessions are viewable by owner" on public.focus_sessions;
create policy "Focus sessions are viewable by owner"
  on public.focus_sessions for select
  using ((select auth.uid()) = user_id);

drop policy if exists "Focus sessions are insertable by owner" on public.focus_sessions;
create policy "Focus sessions are insertable by owner"
  on public.focus_sessions for insert
  with check ((select auth.uid()) = user_id);

drop policy if exists "Focus sessions are deletable by owner" on public.focus_sessions;
create policy "Focus sessions are deletable by owner"
  on public.focus_sessions for delete
  using ((select auth.uid()) = user_id);
