import type { SupabaseClient } from "@supabase/supabase-js";
import { getLocalDateKey } from "@/lib/date";
import { getInitialTasks } from "@/lib/storage";
import type { Database } from "@/lib/supabase/database.types";
import type {
  CalendarEvent,
  FocusSession,
  Habit,
  HabitLog,
  NoteColor,
  Subtask,
  TaskHeading,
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

function isMissingTaskColumnsError(error: {
  code?: string;
  message?: string;
} | null): boolean {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  const msg = (error.message ?? "").toLowerCase();
  return msg.includes("task_id") || msg.includes("task_title");
}

/** Loads only todo card headings (no subtasks, no auto-seed) for the Timer task picker. */
export async function fetchUserTaskHeadings(
  supabase: Client,
  userId: string,
): Promise<TaskHeading[]> {
  const { data, error } = await supabase
    .from("tasks")
    .select("id, title")
    .eq("user_id", userId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) throw error;

  return (data ?? [])
    .map((row) => ({ id: row.id, title: row.title.trim() }))
    .filter((row) => row.title.length > 0);
}

/** Focus session queries & mutations */
export async function fetchUserFocusSessions(
  supabase: Client,
  userId: string,
): Promise<{ sessions: FocusSession[]; missingTaskColumns: boolean }> {
  const { data, error } = await supabase
    .from("focus_sessions")
    .select("id, session_date, duration_minutes, completed_at, task_id, task_title")
    .eq("user_id", userId)
    .order("completed_at", { ascending: false });

  if (error) {
    if (!isMissingTaskColumnsError(error)) throw error;
    const { data: legacyData, error: legacyError } = await supabase
      .from("focus_sessions")
      .select("id, session_date, duration_minutes, completed_at")
      .eq("user_id", userId)
      .order("completed_at", { ascending: false });
    if (legacyError) throw legacyError;
    return {
      sessions: (legacyData ?? []).map((row) => ({
        id: row.id,
        date: row.session_date,
        durationMinutes: row.duration_minutes,
        completedAt: row.completed_at,
        taskId: null,
        taskTitle: null,
      })),
      missingTaskColumns: true,
    };
  }

  return {
    sessions: (data ?? []).map((row) => ({
      id: row.id,
      date: row.session_date,
      durationMinutes: row.duration_minutes,
      completedAt: row.completed_at,
      taskId: row.task_id ?? null,
      taskTitle: row.task_title ?? null,
    })),
    missingTaskColumns: false,
  };
}

export async function insertUserFocusSession(
  supabase: Client,
  userId: string,
  session: FocusSession,
): Promise<{ missingTaskColumns: boolean }> {
  const { error } = await supabase.from("focus_sessions").insert({
    id: session.id,
    user_id: userId,
    session_date: session.date,
    duration_minutes: session.durationMinutes,
    completed_at: session.completedAt,
    task_id: session.taskId ?? null,
    task_title: session.taskTitle ?? null,
  });

  if (error) {
    // Another tab already inserted this exact session ID.
    if (error.code === "23505") {
      return { missingTaskColumns: false };
    }
    if (isMissingTaskColumnsError(error)) {
      const { error: legacyError } = await supabase.from("focus_sessions").insert({
        id: session.id,
        user_id: userId,
        session_date: session.date,
        duration_minutes: session.durationMinutes,
        completed_at: session.completedAt,
      });
      if (legacyError && legacyError.code !== "23505") throw legacyError;
      return { missingTaskColumns: true };
    }
    // If the assigned task was deleted before the session finished, keep the title snapshot.
    if (session.taskId && (error.code === "23503" || error.code === "42501")) {
      const { error: detachedError } = await supabase.from("focus_sessions").insert({
        id: session.id,
        user_id: userId,
        session_date: session.date,
        duration_minutes: session.durationMinutes,
        completed_at: session.completedAt,
        task_id: null,
        task_title: session.taskTitle ?? null,
      });
      if (detachedError && detachedError.code !== "23505") throw detachedError;
      return { missingTaskColumns: false };
    }
    throw error;
  }

  return { missingTaskColumns: false };
}

export function isMissingHabitsTableError(error: {
  code?: string;
  message?: string;
} | null): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  const msg = (error.message ?? "").toLowerCase();
  return msg.includes("public.habits") || msg.includes("public.habit_logs");
}

/** Habit queries & mutations */
export async function fetchUserHabits(
  supabase: Client,
  userId: string,
): Promise<Habit[]> {
  const { data, error } = await supabase
    .from("habits")
    .select("id, title, sort_order, created_at")
    .eq("user_id", userId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) throw error;

  return (data ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    sortOrder: row.sort_order,
    createdDate: row.created_at ? getLocalDateKey(new Date(row.created_at)) : undefined,
  }));
}

export async function insertUserHabit(
  supabase: Client,
  userId: string,
  habit: Habit,
  sortOrder: number,
): Promise<void> {
  const { error } = await supabase.from("habits").insert({
    id: habit.id,
    user_id: userId,
    title: habit.title,
    sort_order: sortOrder,
  });
  if (error) throw error;
}

export async function deleteUserHabit(
  supabase: Client,
  userId: string,
  habitId: string,
): Promise<void> {
  const { error } = await supabase
    .from("habits")
    .delete()
    .eq("id", habitId)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function fetchUserHabitLogs(
  supabase: Client,
  userId: string,
  startDate: string,
  endDate: string,
): Promise<HabitLog[]> {
  const { data, error } = await supabase
    .from("habit_logs")
    .select("habit_id, log_date")
    .eq("user_id", userId)
    .gte("log_date", startDate)
    .lte("log_date", endDate);

  if (error) throw error;

  return (data ?? []).map((row) => ({
    habitId: row.habit_id,
    date: row.log_date,
  }));
}

export async function fetchUserHabitLogsForDate(
  supabase: Client,
  userId: string,
  dateKey: string,
): Promise<string[]> {
  const { data, error } = await supabase
    .from("habit_logs")
    .select("habit_id")
    .eq("user_id", userId)
    .eq("log_date", dateKey);

  if (error) throw error;

  return (data ?? []).map((row) => row.habit_id);
}

export async function setUserHabitCompleted(
  supabase: Client,
  userId: string,
  habitId: string,
  dateKey: string,
  completed: boolean,
): Promise<void> {
  if (completed) {
    const { error } = await supabase
      .from("habit_logs")
      .upsert(
        {
          habit_id: habitId,
          user_id: userId,
          log_date: dateKey,
        },
        { onConflict: "habit_id,log_date", ignoreDuplicates: true },
      );
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from("habit_logs")
      .delete()
      .eq("user_id", userId)
      .eq("habit_id", habitId)
      .eq("log_date", dateKey);
    if (error) throw error;
  }
}
