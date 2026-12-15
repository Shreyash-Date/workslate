import { addDays, getLocalDateKey, getStartOfWeek } from "./date";
import type { CalendarEvent, FocusSession, NoteColor, TodayTask } from "./types";

export const STORAGE_KEYS = {
  tasks: "workslate:v1:tasks",
  events: "workslate:v1:events",
  sessions: "workslate:v1:sessions",
} as const;

export const NOTE_COLORS: readonly NoteColor[] = [
  "yellow",
  "red",
  "blue",
  "green",
  "orange",
];

export function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Exactly one editable sticky-note task on initial load, per WorkSlate requirements. */
export function getInitialTasks(): TodayTask[] {
  return [
    {
      id: "task_initial_1",
      title: "Biology — cell structure",
      category: "BIOLOGY",
      color: "yellow",
      completed: false,
      subtasks: [
        { id: "sub_1", title: "Read chapter 4 notes", completed: false },
        { id: "sub_2", title: "Solve 8 practice problems", completed: false },
        { id: "sub_3", title: "Review key terms", completed: false },
      ],
    },
  ];
}

export function getInitialEvents(referenceDate: Date = new Date()): CalendarEvent[] {
  const monday = getStartOfWeek(referenceDate);
  const todayKey = getLocalDateKey(referenceDate);
  const wednesdayKey = getLocalDateKey(addDays(monday, 2));
  const fridayKey = getLocalDateKey(addDays(monday, 4));

  return [
    {
      id: "evt_sample_1",
      title: "Cell structure reading",
      date: todayKey,
      startTime: "09:00",
      endTime: "10:45",
      category: "Biology",
      color: "yellow",
    },
    {
      id: "evt_sample_2",
      title: "Integration problem set",
      date: wednesdayKey,
      startTime: "11:00",
      endTime: "12:15",
      category: "Math",
      color: "blue",
    },
    {
      id: "evt_sample_3",
      title: "Primary source analysis",
      date: fridayKey,
      startTime: "13:00",
      endTime: "14:15",
      category: "History",
      color: "red",
    },
  ];
}

function readJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function loadTasks(): TodayTask[] {
  const stored = readJson<TodayTask[]>(STORAGE_KEYS.tasks);
  if (Array.isArray(stored)) return stored;
  return getInitialTasks();
}

export function saveTasks(tasks: TodayTask[]): void {
  writeJson(STORAGE_KEYS.tasks, tasks);
}

export function loadEvents(): CalendarEvent[] {
  const stored = readJson<CalendarEvent[]>(STORAGE_KEYS.events);
  if (Array.isArray(stored)) return stored;
  return getInitialEvents();
}

export function saveEvents(events: CalendarEvent[]): void {
  writeJson(STORAGE_KEYS.events, events);
}

export function loadFocusSessions(): FocusSession[] {
  const stored = readJson<FocusSession[]>(STORAGE_KEYS.sessions);
  if (Array.isArray(stored)) return stored;
  return [];
}

export function saveFocusSessions(sessions: FocusSession[]): void {
  writeJson(STORAGE_KEYS.sessions, sessions);
}
