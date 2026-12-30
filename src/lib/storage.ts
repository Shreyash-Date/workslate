import type { NoteColor, TodayTask } from "./types";

export const NOTE_COLORS: readonly NoteColor[] = [
  "yellow",
  "red",
  "blue",
  "green",
  "orange",
];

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
