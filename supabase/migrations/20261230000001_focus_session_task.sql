-- Add optional assigned task reference and heading snapshot to focus_sessions.
-- Safe to run on an existing WorkSlate Supabase database.

alter table public.focus_sessions
  add column if not exists task_id uuid references public.tasks(id) on delete set null,
  add column if not exists task_title text;

-- Ensure a user can only link a focus session to their own task (or leave it null).
drop policy if exists "Focus sessions are insertable by owner" on public.focus_sessions;
create policy "Focus sessions are insertable by owner"
  on public.focus_sessions for insert
  with check (
    (select auth.uid()) = user_id
    and (
      task_id is null
      or exists (
        select 1 from public.tasks t
        where t.id = task_id and t.user_id = (select auth.uid())
      )
    )
  );
