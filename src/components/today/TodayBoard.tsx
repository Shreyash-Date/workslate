"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { formatLocalLongDate, formatLocalWeekday, getLocalDateKey } from "@/lib/date";
import {
  NOTE_COLORS,
  STORAGE_KEYS,
  createId,
  getInitialTasks,
} from "@/lib/storage";
import type { NoteColor, TodayTask } from "@/lib/types";
import { useIsMounted, useLocalStore } from "@/lib/useLocalStore";
import styles from "./TodayBoard.module.css";

const COLOR_LABELS: Record<NoteColor, string> = {
  yellow: "Yellow",
  red: "Red",
  blue: "Blue",
  green: "Green",
  orange: "Orange",
};

const SERVER_FALLBACK_TASKS: TodayTask[] = getInitialTasks();

/** Interactive Today sticky-note workspace with local-timezone date header. */
export function TodayBoard() {
  const mounted = useIsMounted();
  const [tasks, setTasks] = useLocalStore<TodayTask[]>(
    STORAGE_KEYS.tasks,
    SERVER_FALLBACK_TASKS,
    getInitialTasks,
  );
  const [tickDate, setTickDate] = useState<Date | null>(null);
  const [newSubtaskDrafts, setNewSubtaskDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    // Keep weekday and date accurate across local midnight while open.
    const interval = window.setInterval(() => {
      const current = new Date();
      setTickDate((prev) => {
        if (!prev || getLocalDateKey(prev) !== getLocalDateKey(current)) {
          return current;
        }
        return prev;
      });
    }, 30_000);

    return () => window.clearInterval(interval);
  }, []);

  const currentDate = tickDate ?? (mounted ? new Date() : null);
  const completedCount = tasks.filter((task) => task.completed).length;

  const handleAddTask = () => {
    const nextColor = NOTE_COLORS[tasks.length % NOTE_COLORS.length];
    const newTask: TodayTask = {
      id: createId("task"),
      title: "New study task",
      category: "GENERAL",
      color: nextColor,
      completed: false,
      subtasks: [],
    };
    setTasks((prev) => [...prev, newTask]);
  };

  const updateTask = (taskId: string, updater: (task: TodayTask) => TodayTask) => {
    setTasks((prev) => prev.map((t) => (t.id === taskId ? updater(t) : t)));
  };

  const handleDeleteTask = (taskId: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
  };

  const handleCycleColor = (taskId: string) => {
    updateTask(taskId, (task) => {
      const idx = NOTE_COLORS.indexOf(task.color);
      const nextColor = NOTE_COLORS[(idx + 1) % NOTE_COLORS.length];
      return { ...task, color: nextColor };
    });
  };

  const handleToggleSubtask = (taskId: string, subtaskId: string) => {
    updateTask(taskId, (task) => {
      const subtasks = task.subtasks.map((sub) =>
        sub.id === subtaskId ? { ...sub, completed: !sub.completed } : sub,
      );
      const allDone = subtasks.length > 0 && subtasks.every((s) => s.completed);
      return { ...task, subtasks, completed: allDone };
    });
  };

  const handleSubtaskTitleChange = (
    taskId: string,
    subtaskId: string,
    title: string,
  ) => {
    updateTask(taskId, (task) => ({
      ...task,
      subtasks: task.subtasks.map((sub) =>
        sub.id === subtaskId ? { ...sub, title } : sub,
      ),
    }));
  };

  const handleRemoveSubtask = (taskId: string, subtaskId: string) => {
    updateTask(taskId, (task) => {
      const subtasks = task.subtasks.filter((sub) => sub.id !== subtaskId);
      const completed =
        subtasks.length > 0 ? subtasks.every((s) => s.completed) : task.completed;
      return { ...task, subtasks, completed };
    });
  };

  const handleAddSubtask = (taskId: string) => {
    const draft = (newSubtaskDrafts[taskId] ?? "").trim();
    if (!draft) return;

    updateTask(taskId, (task) => ({
      ...task,
      completed: false,
      subtasks: [
        ...task.subtasks,
        { id: createId("sub"), title: draft, completed: false },
      ],
    }));

    setNewSubtaskDrafts((prev) => ({ ...prev, [taskId]: "" }));
  };

  const weekdayLabel = currentDate ? formatLocalWeekday(currentDate) : "TODAY";
  const dateLabel = currentDate ? formatLocalLongDate(currentDate) : "\u00A0";

  return (
    <div className={styles.page}>
      <header className={styles.headerRow}>
        <div>
          <p className={styles.weekday}>{weekdayLabel}</p>
          <h1 className={styles.dateHeading} suppressHydrationWarning>
            {dateLabel}
          </h1>
          <p className={styles.summary}>
            {tasks.length} {tasks.length === 1 ? "task" : "tasks"} · {completedCount}{" "}
            complete
          </p>
        </div>

        <div className={styles.mobileAddWrap}>
          <Button
            variant="blue"
            size="icon"
            onClick={handleAddTask}
            aria-label="Add task"
            title="Add task"
          >
            +
          </Button>
        </div>
      </header>

      <div className={styles.workspace}>
        <div className={styles.desktopAddColumn}>
          <Button
            variant="blue"
            size="icon"
            onClick={handleAddTask}
            aria-label="Add task"
            title="Add task"
          >
            +
          </Button>
        </div>

        <div className={styles.notesGrid}>
          {tasks.length === 0 ? (
            <div className={styles.emptyState}>
              <p className={styles.emptyTitle}>No tasks on your slate.</p>
              <p className={styles.emptyHint}>
                Use the + button to create a sticky-note task for today.
              </p>
              <Button variant="yellow" size="sm" onClick={handleAddTask}>
                + Add task
              </Button>
            </div>
          ) : (
            tasks.map((task, index) => {
              const subCompleted = task.subtasks.filter((s) => s.completed).length;
              const staggerClass =
                index % 3 === 1
                  ? styles.staggerDown
                  : index % 3 === 2
                    ? styles.staggerUp
                    : "";

              return (
                <article
                  key={task.id}
                  className={`${styles.noteCard} ${styles[`note-${task.color}`]} ${staggerClass} ${task.completed ? styles.noteCompleted : ""}`}
                  aria-label={`Task: ${task.title || "Untitled task"}`}
                >
                  <div className={styles.notePin} aria-hidden="true" />

                  <div className={styles.cardTopRow}>
                    <input
                      type="text"
                      value={task.title}
                      onChange={(e) =>
                        updateTask(task.id, (t) => ({ ...t, title: e.target.value }))
                      }
                      aria-label="Task title"
                      placeholder="Task title"
                      className={`${styles.titleInput} ${task.completed ? styles.titleCompleted : ""}`}
                    />

                    <div className={styles.cardControls}>
                      <button
                        type="button"
                        onClick={() => handleCycleColor(task.id)}
                        className={styles.iconAction}
                        aria-label={`Change note color (currently ${COLOR_LABELS[task.color]})`}
                        title={`Color: ${COLOR_LABELS[task.color]}`}
                      >
                        <span
                          className={`${styles.colorSwatch} ${styles[`swatch-${task.color}`]}`}
                          aria-hidden="true"
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteTask(task.id)}
                        className={styles.iconAction}
                        aria-label={`Delete task ${task.title || "Untitled"}`}
                        title="Delete task"
                      >
                        ×
                      </button>
                    </div>
                  </div>

                  <div className={styles.metaRow}>
                    <input
                      type="text"
                      value={task.category}
                      onChange={(e) =>
                        updateTask(task.id, (t) => ({
                          ...t,
                          category: e.target.value.toUpperCase(),
                        }))
                      }
                      aria-label="Task category"
                      placeholder="CATEGORY"
                      className={styles.categoryInput}
                    />

                    <button
                      type="button"
                      onClick={() =>
                        updateTask(task.id, (t) => ({
                          ...t,
                          completed: !t.completed,
                        }))
                      }
                      aria-pressed={task.completed}
                      aria-label={
                        task.completed
                          ? `Mark ${task.title || "task"} incomplete`
                          : `Mark ${task.title || "task"} complete`
                      }
                      className={`${styles.completeToggle} ${task.completed ? styles.completeToggleDone : ""}`}
                    >
                      {task.completed ? "✓ Done" : "Mark done"}
                    </button>
                  </div>

                  <ul className={styles.subtaskList}>
                    {task.subtasks.map((sub) => (
                      <li key={sub.id} className={styles.subtaskRow}>
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={sub.completed}
                          aria-label={`Toggle subtask ${sub.title || "untitled"}`}
                          onClick={() => handleToggleSubtask(task.id, sub.id)}
                          className={`${styles.checkbox} ${sub.completed ? styles.checkboxChecked : ""}`}
                        >
                          {sub.completed ? (
                            <span aria-hidden="true" className={styles.checkmark}>
                              ✓
                            </span>
                          ) : null}
                        </button>

                        <input
                          type="text"
                          value={sub.title}
                          onChange={(e) =>
                            handleSubtaskTitleChange(task.id, sub.id, e.target.value)
                          }
                          aria-label="Subtask title"
                          placeholder="Subtask"
                          className={`${styles.subtaskInput} ${sub.completed ? styles.subtaskDone : ""}`}
                        />

                        <button
                          type="button"
                          onClick={() => handleRemoveSubtask(task.id, sub.id)}
                          aria-label={`Remove subtask ${sub.title || "untitled"}`}
                          className={styles.removeSubtaskBtn}
                          title="Remove subtask"
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>

                  <form
                    className={styles.addSubtaskForm}
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleAddSubtask(task.id);
                    }}
                  >
                    <input
                      type="text"
                      value={newSubtaskDrafts[task.id] ?? ""}
                      onChange={(e) =>
                        setNewSubtaskDrafts((prev) => ({
                          ...prev,
                          [task.id]: e.target.value,
                        }))
                      }
                      aria-label={`New subtask for ${task.title || "task"}`}
                      placeholder="+ Add subtask"
                      className={styles.addSubtaskInput}
                    />
                    <button
                      type="submit"
                      className={styles.addSubtaskSubmit}
                      aria-label={`Add subtask to ${task.title || "task"}`}
                    >
                      Add
                    </button>
                  </form>

                  <footer className={styles.cardFooter}>
                    <span className={styles.progressText}>
                      {task.subtasks.length > 0
                        ? `${subCompleted} / ${task.subtasks.length} complete`
                        : task.completed
                          ? "Completed"
                          : "No subtasks"}
                    </span>
                    {task.completed ? (
                      <span className={styles.doneBadge}>COMPLETE</span>
                    ) : null}
                  </footer>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
