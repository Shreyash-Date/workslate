import type { SupabaseClient } from "@supabase/supabase-js";
import { getInitialTasks } from "@/lib/storage";
import type { Database } from "@/lib/supabase/database.types";
import type {
  CalendarEvent,
  FocusSession,
  NoteColor,
  Subtask,
  TodayTask,
} from "@/lib/types";

type Client = SupabaseClient<Database>;

export function isAuthExpiredError(error: {
  code?: string;
  message?: string;
  status?: number;
} | null): boolean {
  if (!error) return false;
  if (error.status === 401 || error.code === "PGRST301") return true;
  const msg = (error.message ?? "").toLowerCase();
  return (
    msg.includes("jwt") ||
    msg.includes("expired") ||
    msg.includes("not authenticated") ||
    msg.includes("invalid token")
  );
}

function normalizeTime(value: string): string {
  return value.slice(0, 5);
}

/** Loads tasks + subtasks for the signed-in user, seeding 1 starter task once on first visit. */
export async function loadOrSeedUserTasks(
  supabase: Client,
  userId: string,
): Promise<TodayTask[]> {
  const { data: taskRows, error: tasksErr } = await supabase
    .from("tasks")
    .select("id, title, category, color, completed, sort_order")
    .eq("user_id", userId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (tasksErr) throw tasksErr;

  if (!taskRows || taskRows.length === 0) {
    // Ensure a profile row exists even if the auth user predates the trigger.
    const { error: ensureErr } = await supabase
      .from("profiles")
      .upsert({ id: userId }, { onConflict: "id", ignoreDuplicates: true });
    if (ensureErr) throw ensureErr;

    // Atomically claim initial seeding once per profile to prevent duplicates across tabs.
    const { data: claimed, error: claimErr } = await supabase
      .from("profiles")
      .update({ has_seeded_today: true })
      .eq("id", userId)
      .eq("has_seeded_today", false)
      .select("id");

    if (claimErr) throw claimErr;

    if (claimed && claimed.length > 0) {
      const starter = getInitialTasks()[0];
      const taskId = crypto.randomUUID();
      const { error: insertTaskErr } = await supabase.from("tasks").insert({
        id: taskId,
        user_id: userId,
        title: starter.title,
        category: starter.category,
        color: starter.color,
        completed: starter.completed,
        sort_order: 0,
      });
      if (insertTaskErr) throw insertTaskErr;

      const subtaskRows = starter.subtasks.map((sub, idx) => ({
        id: crypto.randomUUID(),
        task_id: taskId,
        user_id: userId,
        title: sub.title,
        completed: sub.completed,
        sort_order: idx,
      }));

      if (subtaskRows.length > 0) {
        const { error: insertSubErr } = await supabase
          .from("subtasks")
          .insert(subtaskRows);
        if (insertSubErr) throw insertSubErr;
      }

      return [
        {
          id: taskId,
          title: starter.title,
          category: starter.category,
          color: starter.color,
          completed: starter.completed,
          sortOrder: 0,
          subtasks: subtaskRows.map((s) => ({
            id: s.id,
            title: s.title,
            completed: s.completed,
            sortOrder: s.sort_order,
          })),
        },
      ];
    }

    return [];
  }

  const { data: subtaskRows, error: subErr } = await supabase
    .from("subtasks")
    .select("id, task_id, title, completed, sort_order")
    .eq("user_id", userId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (subErr) throw subErr;

  const subtasksByTask = new Map<string, Subtask[]>();
  for (const row of subtaskRows ?? []) {
    const list = subtasksByTask.get(row.task_id) ?? [];
    list.push({
      id: row.id,
      title: row.title,
      completed: row.completed,
      sortOrder: row.sort_order,
    });
    subtasksByTask.set(row.task_id, list);
  }

  return taskRows.map((row) => ({
    id: row.id,
    title: row.title,
    category: row.category,
    color: row.color as NoteColor,
    completed: row.completed,
    sortOrder: row.sort_order,
    subtasks: subtasksByTask.get(row.id) ?? [],
  }));
}

export async function insertUserTask(
  supabase: Client,
  userId: string,
  task: TodayTask,
  sortOrder: number,
): Promise<void> {
  const { error } = await supabase.from("tasks").insert({
    id: task.id,
    user_id: userId,
    title: task.title,
    category: task.category,
    color: task.color,
    completed: task.completed,
    sort_order: sortOrder,
  });
  if (error) throw error;
}

export async function updateUserTask(
  supabase: Client,
  userId: string,
  taskId: string,
  patch: Partial<Pick<TodayTask, "title" | "category" | "color" | "completed">>,
): Promise<void> {
  const { error } = await supabase
    .from("tasks")
    .update(patch)
    .eq("id", taskId)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function deleteUserTask(
  supabase: Client,
  userId: string,
  taskId: string,
): Promise<void> {
  const { error } = await supabase
    .from("tasks")
    .delete()
    .eq("id", taskId)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function insertUserSubtask(
  supabase: Client,
  userId: string,
  taskId: string,
  subtask: Subtask,
  sortOrder: number,
): Promise<void> {
  const { error } = await supabase.from("subtasks").insert({
    id: subtask.id,
    task_id: taskId,
    user_id: userId,
    title: subtask.title,
    completed: subtask.completed,
    sort_order: sortOrder,
  });
  if (error) throw error;
}

export async function updateUserSubtask(
  supabase: Client,
  userId: string,
  subtaskId: string,
  patch: Partial<Pick<Subtask, "title" | "completed">>,
): Promise<void> {
  const { error } = await supabase
    .from("subtasks")
    .update(patch)
    .eq("id", subtaskId)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function deleteUserSubtask(
  supabase: Client,
  userId: string,
  subtaskId: string,
): Promise<void> {
  const { error } = await supabase
    .from("subtasks")
    .delete()
    .eq("id", subtaskId)
    .eq("user_id", userId);
  if (error) throw error;
}

/** Calendar event queries & mutations */
export async function fetchUserEvents(
  supabase: Client,
  userId: string,
): Promise<CalendarEvent[]> {
  const { data, error } = await supabase
    .from("calendar_events")
    .select("id, title, event_date, start_time, end_time, category, color")
    .eq("user_id", userId)
    .order("event_date", { ascending: true })
    .order("start_time", { ascending: true });

  if (error) throw error;

  return (data ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    date: row.event_date,
    startTime: normalizeTime(row.start_time),
    endTime: normalizeTime(row.end_time),
    category: row.category,
    color: row.color as NoteColor,
  }));
}

export async function upsertUserEvent(
  supabase: Client,
  userId: string,
  event: CalendarEvent,
): Promise<void> {
  const { error } = await supabase.from("calendar_events").upsert({
    id: event.id,
    user_id: userId,
    title: event.title,
    event_date: event.date,
    start_time: event.startTime,
    end_time: event.endTime,
    category: event.category,
    color: event.color,
  });
  if (error) throw error;
}

export async function deleteUserEvent(
  supabase: Client,
  userId: string,
  eventId: string,
): Promise<void> {
  const { error } = await supabase
    .from("calendar_events")
    .delete()
    .eq("id", eventId)
    .eq("user_id", userId);
  if (error) throw error;
}

/** Focus session queries & mutations */
export async function fetchUserFocusSessions(
  supabase: Client,
  userId: string,
): Promise<FocusSession[]> {
  const { data, error } = await supabase
    .from("focus_sessions")
    .select("id, session_date, duration_minutes, completed_at")
    .eq("user_id", userId)
    .order("completed_at", { ascending: false });

  if (error) throw error;

  return (data ?? []).map((row) => ({
    id: row.id,
    date: row.session_date,
    durationMinutes: row.duration_minutes,
    completedAt: row.completed_at,
  }));
}

export async function insertUserFocusSession(
  supabase: Client,
  userId: string,
  session: FocusSession,
): Promise<void> {
  const { error } = await supabase.from("focus_sessions").insert({
    id: session.id,
    user_id: userId,
    session_date: session.date,
    duration_minutes: session.durationMinutes,
    completed_at: session.completedAt,
  });
  if (error) throw error;
}
