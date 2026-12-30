export type NoteColor = "yellow" | "red" | "blue" | "green" | "orange";

export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
  sortOrder?: number;
}

export interface TodayTask {
  id: string;
  title: string;
  category: string;
  color: NoteColor;
  completed: boolean;
  sortOrder?: number;
  subtasks: Subtask[];
}

export type CalendarView = "day" | "week" | "month";

export interface CalendarEvent {
  id: string;
  title: string;
  /** Local date key in YYYY-MM-DD format. */
  date: string;
  /** 24-hour local time in HH:MM format. */
  startTime: string;
  /** 24-hour local time in HH:MM format. */
  endTime: string;
  category: string;
  color: NoteColor;
}

export type TimerMode = "focus" | "break";

export interface TaskHeading {
  id: string;
  title: string;
}

export interface FocusSession {
  id: string;
  /** Local date key in YYYY-MM-DD format. */
  date: string;
  durationMinutes: number;
  /** ISO timestamp when session completed. */
  completedAt: string;
  /** Optional assigned todo task ID (null if unassigned or deleted). */
  taskId?: string | null;
  /** Snapshot of the assigned todo task heading when the session ran. */
  taskTitle?: string | null;
}

export interface Habit {
  id: string;
  title: string;
  sortOrder?: number;
  /** Local YYYY-MM-DD creation date so new habits don't lower past days' scores. */
  createdDate?: string;
}

export interface HabitLog {
  habitId: string;
  /** Local date key in YYYY-MM-DD format. */
  date: string;
}
