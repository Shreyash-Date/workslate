"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui";
import { formatLocalLongDate, formatLocalWeekday, getLocalDateKey } from "@/lib/date";
import { NOTE_COLORS } from "@/lib/storage";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { trackTaskFlush } from "@/lib/supabase/pendingTaskFlushes";
import {
  deleteUserSubtask,
  deleteUserTask,
  insertUserSubtask,
  insertUserTask,
  isAuthExpiredError,
  loadOrSeedUserTasks,
  updateUserSubtask,
  updateUserTask,
} from "@/lib/supabase/repositories";
import type { NoteColor, TodayTask } from "@/lib/types";
import { useIsMounted } from "@/lib/useLocalStore";
import styles from "./TodayBoard.module.css";

const COLOR_LABELS: Record<NoteColor, string> = {
  yellow: "Yellow",
  red: "Red",
  blue: "Blue",
  green: "Green",
  orange: "Orange",
};

const NOTE_TILT_ANGLES = [-1.6, -1.1, -0.6, 0, 0.6, 1.1, 1.6, 0, -1.3, 1.3] as const;

function getNoteTiltDeg(taskId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < taskId.length; i += 1) {
    hash ^= taskId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return NOTE_TILT_ANGLES[(hash >>> 0) % NOTE_TILT_ANGLES.length];
}

function getPreviousSortOrder(items: ReadonlyArray<{ sortOrder?: number }>): number {
  if (items.length === 0) return 0;
  return Math.min(...items.map((item, idx) => item.sortOrder ?? idx)) - 1;
}

function getNextSortOrder(items: ReadonlyArray<{ sortOrder?: number }>): number {
  if (items.length === 0) return 0;
  return Math.max(...items.map((item, idx) => item.sortOrder ?? idx)) + 1;
}

function sortTasksByOrder(items: TodayTask[]): TodayTask[] {
  return [...items].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

interface PendingDebouncedWrite {
  timerId: number;
  taskId: string;
  flush: () => Promise<void>;
}

/** Interactive Today sticky-note workspace backed by Supabase when signed in or localStorage in demo mode. */
export function TodayBoard() {
  const mounted = useIsMounted();
  const { user, status: authStatus, sessionEpoch, handleSessionExpired } = useAuth();
  const isSignedIn = authStatus === "authenticated" && Boolean(user);
  const currentSessionKey = user ? `${user.id}:${sessionEpoch}` : null;

  const [tasks, setTasks] = useState<TodayTask[]>([]);
  const [loadedSessionKey, setLoadedSessionKey] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [tickDate, setTickDate] = useState<Date | null>(null);
  const [newSubtaskDrafts, setNewSubtaskDrafts] = useState<Record<string, string>>({});
  const [newlyAddedTaskId, setNewlyAddedTaskId] = useState<string | null>(null);

  const pendingDebouncedRef = useRef<Map<string, PendingDebouncedWrite>>(new Map());
  const taskWriteQueueRef = useRef<Map<string, Promise<void>>>(new Map());
  const confirmedTasksRef = useRef<TodayTask[]>([]);
  const stickAnimTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (stickAnimTimerRef.current !== null) {
        window.clearTimeout(stickAnimTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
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

  const refreshFromServer = useCallback(async () => {
    if (!isSignedIn || !user || !currentSessionKey) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    try {
      const rows = await loadOrSeedUserTasks(supabase, user.id);
      confirmedTasksRef.current = rows;
      setTasks(rows);
      setLoadedSessionKey(currentSessionKey);
      setSyncError(null);
    } catch (err: unknown) {
      setLoadedSessionKey(currentSessionKey);
      if (isAuthExpiredError(err as { code?: string; message?: string })) {
        handleSessionExpired();
      } else {
        setSyncError("Could not load your tasks from Supabase. Please try again.");
      }
    }
  }, [isSignedIn, user, currentSessionKey, handleSessionExpired]);

  useEffect(() => {
    if (!isSignedIn || !user || !currentSessionKey) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    let cancelled = false;
    loadOrSeedUserTasks(supabase, user.id)
      .then((rows) => {
        if (cancelled) return;
        confirmedTasksRef.current = rows;
        setTasks(rows);
        setLoadedSessionKey(currentSessionKey);
        setSyncError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadedSessionKey(currentSessionKey);
        if (isAuthExpiredError(err as { code?: string; message?: string })) {
          handleSessionExpired();
        } else {
          setSyncError("Could not load your tasks from Supabase. Please try again.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isSignedIn, user, currentSessionKey, handleSessionExpired]);

  const flushDebouncedKey = useCallback((key: string) => {
    const entry = pendingDebouncedRef.current.get(key);
    if (!entry) return;
    window.clearTimeout(entry.timerId);
    pendingDebouncedRef.current.delete(key);
    trackTaskFlush(entry.flush());
  }, []);

  const flushAllDebounced = useCallback(() => {
    if (pendingDebouncedRef.current.size === 0) return;
    const entries = Array.from(pendingDebouncedRef.current.values());
    for (const entry of entries) {
      window.clearTimeout(entry.timerId);
    }
    pendingDebouncedRef.current.clear();
    for (const entry of entries) {
      trackTaskFlush(entry.flush());
    }
  }, []);

  const cancelDebouncedKey = useCallback((key: string) => {
    const entry = pendingDebouncedRef.current.get(key);
    if (!entry) return;
    window.clearTimeout(entry.timerId);
    pendingDebouncedRef.current.delete(key);
  }, []);

  const cancelDebouncedForTask = useCallback((taskId: string) => {
    for (const [key, entry] of pendingDebouncedRef.current.entries()) {
      if (entry.taskId === taskId) {
        window.clearTimeout(entry.timerId);
        pendingDebouncedRef.current.delete(key);
      }
    }
  }, []);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushAllDebounced();
      }
    };
    const handlePageHide = () => {
      flushAllDebounced();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      flushAllDebounced();
    };
  }, [flushAllDebounced]);

  const isLoadingRemote =
    authStatus === "loading" ||
    Boolean(isSignedIn && currentSessionKey && loadedSessionKey !== currentSessionKey);

  const handleSupabaseWriteFailure = (
    taskId: string,
    err: unknown,
    fallbackMessage: string,
  ) => {
    // Roll back only the failed task so unrelated in-flight edits stay intact.
    const confirmedTask = confirmedTasksRef.current.find((t) => t.id === taskId);
    setTasks((prev) => {
      if (confirmedTask) {
        const exists = prev.some((t) => t.id === taskId);
        return exists
          ? prev.map((t) => (t.id === taskId ? confirmedTask : t))
          : sortTasksByOrder([...prev, confirmedTask]);
      }
      return prev.filter((t) => t.id !== taskId);
    });

    if (isAuthExpiredError(err as { code?: string; message?: string })) {
      handleSessionExpired();
    } else {
      setSyncError(`${fallbackMessage} Reverted that task to its last saved state.`);
    }
  };

  /** Serializes remote mutations per taskId so subtasks never race ahead of task inserts. */
  const enqueueTaskWrite = (
    taskId: string,
    operation: () => Promise<void>,
    onSuccessSnapshot: () => TodayTask[],
    errorMessage: string,
  ) => {
    const prev = taskWriteQueueRef.current.get(taskId) ?? Promise.resolve();
    const next = prev
      .catch(() => undefined)
      .then(async () => {
        await operation();
        confirmedTasksRef.current = onSuccessSnapshot();
      })
      .catch((err: unknown) => {
        handleSupabaseWriteFailure(taskId, err, errorMessage);
        throw err;
      });

    const tracked = next.catch(() => undefined);
    taskWriteQueueRef.current.set(taskId, tracked);
    trackTaskFlush(tracked);
    void tracked.finally(() => {
      if (taskWriteQueueRef.current.get(taskId) === tracked) {
        taskWriteQueueRef.current.delete(taskId);
      }
    });
  };

  const scheduleDebounced = (
    key: string,
    taskId: string,
    flush: () => Promise<void>,
  ) => {
    const prevEntry = pendingDebouncedRef.current.get(key);
    if (prevEntry) window.clearTimeout(prevEntry.timerId);
    const timerId = window.setTimeout(() => {
      pendingDebouncedRef.current.delete(key);
      void flush();
    }, 350);
    pendingDebouncedRef.current.set(key, { timerId, taskId, flush });
  };

  const currentDate = tickDate ?? (mounted ? new Date() : null);
  const completedCount = tasks.filter((task) => task.completed).length;

  const handleAddTask = () => {
    if (isLoadingRemote) return;
    const nextColor = NOTE_COLORS[tasks.length % NOTE_COLORS.length];
    const nextOrder = getPreviousSortOrder(tasks);
    const newTask: TodayTask = {
      id: crypto.randomUUID(),
      title: "New study task",
      category: "GENERAL",
      color: nextColor,
      completed: false,
      sortOrder: nextOrder,
      subtasks: [],
    };
    const optimisticSnapshot = [newTask, ...tasks];
    setTasks(() => optimisticSnapshot);
    setNewlyAddedTaskId(newTask.id);
    if (stickAnimTimerRef.current !== null) {
      window.clearTimeout(stickAnimTimerRef.current);
    }
    stickAnimTimerRef.current = window.setTimeout(() => {
      setNewlyAddedTaskId((curr) => (curr === newTask.id ? null : curr));
      stickAnimTimerRef.current = null;
    }, 360);
    setSyncError(null);

    if (isSignedIn && user) {
      const supabase = createSupabaseBrowserClient();
      if (supabase) {
        enqueueTaskWrite(
          newTask.id,
          () => insertUserTask(supabase, user.id, newTask, nextOrder),
          () => [newTask, ...confirmedTasksRef.current],
          "Failed to save new task.",
        );
      }
    }
  };

  const updateTaskLocal = (taskId: string, updater: (task: TodayTask) => TodayTask) => {
    setTasks((prev) => prev.map((t) => (t.id === taskId ? updater(t) : t)));
  };

  const handleTaskTitleChange = (taskId: string, title: string) => {
    updateTaskLocal(taskId, (t) => ({ ...t, title }));
    setSyncError(null);
    if (isSignedIn && user) {
      const supabase = createSupabaseBrowserClient();
      if (supabase) {
        scheduleDebounced(`task-title-${taskId}`, taskId, async () => {
          enqueueTaskWrite(
            taskId,
            () => updateUserTask(supabase, user.id, taskId, { title }),
            () =>
              confirmedTasksRef.current.map((t) =>
                t.id === taskId ? { ...t, title } : t,
              ),
            "Failed to save task title.",
          );
        });
      }
    }
  };

  const handleTaskCategoryChange = (taskId: string, rawCategory: string) => {
    const category = rawCategory.toUpperCase();
    updateTaskLocal(taskId, (t) => ({ ...t, category }));
    setSyncError(null);
    if (isSignedIn && user) {
      const supabase = createSupabaseBrowserClient();
      if (supabase) {
        scheduleDebounced(`task-cat-${taskId}`, taskId, async () => {
          enqueueTaskWrite(
            taskId,
            () => updateUserTask(supabase, user.id, taskId, { category }),
            () =>
              confirmedTasksRef.current.map((t) =>
                t.id === taskId ? { ...t, category } : t,
              ),
            "Failed to save task category.",
          );
        });
      }
    }
  };

  const handleToggleTaskComplete = (task: TodayTask) => {
    const nextCompleted = !task.completed;
    updateTaskLocal(task.id, (t) => ({ ...t, completed: nextCompleted }));
    setSyncError(null);

    if (isSignedIn && user) {
      const supabase = createSupabaseBrowserClient();
      if (supabase) {
        enqueueTaskWrite(
          task.id,
          () =>
            updateUserTask(supabase, user.id, task.id, {
              completed: nextCompleted,
            }),
          () =>
            confirmedTasksRef.current.map((t) =>
              t.id === task.id ? { ...t, completed: nextCompleted } : t,
            ),
          "Failed to update task status.",
        );
      }
    }
  };

  const handleDeleteTask = (taskId: string) => {
    cancelDebouncedForTask(taskId);
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    setSyncError(null);

    if (isSignedIn && user) {
      const supabase = createSupabaseBrowserClient();
      if (supabase) {
        enqueueTaskWrite(
          taskId,
          () => deleteUserTask(supabase, user.id, taskId),
          () => confirmedTasksRef.current.filter((t) => t.id !== taskId),
          "Failed to delete task.",
        );
      }
    }
  };

  const handleCycleColor = (task: TodayTask) => {
    const idx = NOTE_COLORS.indexOf(task.color);
    const nextColor = NOTE_COLORS[(idx + 1) % NOTE_COLORS.length];
    updateTaskLocal(task.id, (t) => ({ ...t, color: nextColor }));
    setSyncError(null);

    if (isSignedIn && user) {
      const supabase = createSupabaseBrowserClient();
      if (supabase) {
        enqueueTaskWrite(
          task.id,
          () => updateUserTask(supabase, user.id, task.id, { color: nextColor }),
          () =>
            confirmedTasksRef.current.map((t) =>
              t.id === task.id ? { ...t, color: nextColor } : t,
            ),
          "Failed to update note color.",
        );
      }
    }
  };

  const handleToggleSubtask = (task: TodayTask, subtaskId: string) => {
    const targetSub = task.subtasks.find((s) => s.id === subtaskId);
    if (!targetSub) return;

    const nextSubCompleted = !targetSub.completed;
    const nextSubtasks = task.subtasks.map((sub) =>
      sub.id === subtaskId ? { ...sub, completed: nextSubCompleted } : sub,
    );
    const allDone =
      nextSubtasks.length > 0 && nextSubtasks.every((s) => s.completed);

    updateTaskLocal(task.id, (t) => ({
      ...t,
      subtasks: nextSubtasks,
      completed: allDone,
    }));
    setSyncError(null);

    if (isSignedIn && user) {
      const supabase = createSupabaseBrowserClient();
      if (supabase) {
        enqueueTaskWrite(
          task.id,
          async () => {
            await updateUserSubtask(supabase, user.id, subtaskId, {
              completed: nextSubCompleted,
            });
            if (allDone !== task.completed) {
              await updateUserTask(supabase, user.id, task.id, {
                completed: allDone,
              });
            }
          },
          () =>
            confirmedTasksRef.current.map((t) => {
              if (t.id !== task.id) return t;
              const subs = t.subtasks.map((s) =>
                s.id === subtaskId ? { ...s, completed: nextSubCompleted } : s,
              );
              const done = subs.length > 0 && subs.every((s) => s.completed);
              return { ...t, subtasks: subs, completed: done };
            }),
          "Failed to update subtask.",
        );
      }
    }
  };

  const handleSubtaskTitleChange = (
    taskId: string,
    subtaskId: string,
    title: string,
  ) => {
    updateTaskLocal(taskId, (task) => ({
      ...task,
      subtasks: task.subtasks.map((sub) =>
        sub.id === subtaskId ? { ...sub, title } : sub,
      ),
    }));
    setSyncError(null);

    if (isSignedIn && user) {
      const supabase = createSupabaseBrowserClient();
      if (supabase) {
        scheduleDebounced(`sub-title-${subtaskId}`, taskId, async () => {
          enqueueTaskWrite(
            taskId,
            () => updateUserSubtask(supabase, user.id, subtaskId, { title }),
            () =>
              confirmedTasksRef.current.map((t) =>
                t.id === taskId
                  ? {
                      ...t,
                      subtasks: t.subtasks.map((s) =>
                        s.id === subtaskId ? { ...s, title } : s,
                      ),
                    }
                  : t,
              ),
            "Failed to save subtask title.",
          );
        });
      }
    }
  };

  const handleRemoveSubtask = (task: TodayTask, subtaskId: string) => {
    cancelDebouncedKey(`sub-title-${subtaskId}`);

    const nextSubtasks = task.subtasks.filter((sub) => sub.id !== subtaskId);
    const nextCompleted =
      nextSubtasks.length > 0
        ? nextSubtasks.every((s) => s.completed)
        : task.completed;

    updateTaskLocal(task.id, (t) => ({
      ...t,
      subtasks: nextSubtasks,
      completed: nextCompleted,
    }));
    setSyncError(null);

    if (isSignedIn && user) {
      const supabase = createSupabaseBrowserClient();
      if (supabase) {
        enqueueTaskWrite(
          task.id,
          async () => {
            await deleteUserSubtask(supabase, user.id, subtaskId);
            if (nextCompleted !== task.completed) {
              await updateUserTask(supabase, user.id, task.id, {
                completed: nextCompleted,
              });
            }
          },
          () =>
            confirmedTasksRef.current.map((t) => {
              if (t.id !== task.id) return t;
              const subs = t.subtasks.filter((s) => s.id !== subtaskId);
              const done =
                subs.length > 0 ? subs.every((s) => s.completed) : t.completed;
              return { ...t, subtasks: subs, completed: done };
            }),
          "Failed to remove subtask.",
        );
      }
    }
  };

  const handleAddSubtask = (task: TodayTask) => {
    const draft = (newSubtaskDrafts[task.id] ?? "").trim();
    if (!draft) return;

    const nextOrder = getNextSortOrder(task.subtasks);
    const newSub = {
      id: crypto.randomUUID(),
      title: draft,
      completed: false,
      sortOrder: nextOrder,
    };

    updateTaskLocal(task.id, (t) => ({
      ...t,
      completed: false,
      subtasks: [...t.subtasks, newSub],
    }));
    setNewSubtaskDrafts((prev) => ({ ...prev, [task.id]: "" }));
    setSyncError(null);

    if (isSignedIn && user) {
      const supabase = createSupabaseBrowserClient();
      if (supabase) {
        enqueueTaskWrite(
          task.id,
          async () => {
            await insertUserSubtask(supabase, user.id, task.id, newSub, nextOrder);
            if (task.completed) {
              await updateUserTask(supabase, user.id, task.id, {
                completed: false,
              });
            }
          },
          () =>
            confirmedTasksRef.current.map((t) =>
              t.id === task.id
                ? {
                    ...t,
                    completed: false,
                    subtasks: [...t.subtasks, newSub],
                  }
                : t,
            ),
          "Failed to save new subtask.",
        );
      }
    }
  };

  if (!isSignedIn || !user) {
    return null;
  }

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
            {isLoadingRemote
              ? "Loading tasks..."
              : `${tasks.length} ${tasks.length === 1 ? "task" : "tasks"} · ${completedCount} complete`}
          </p>
        </div>

        <div className={styles.mobileAddWrap}>
          <Button
            variant="blue"
            size="icon"
            disabled={isLoadingRemote}
            onClick={handleAddTask}
            aria-label="Add task"
            title="Add task"
          >
            +
          </Button>
        </div>
      </header>

      {syncError ? (
        <div role="alert" className={styles.errorBanner}>
          <span>{syncError}</span>
          <div className={styles.bannerActions}>
            <button
              type="button"
              onClick={() => void refreshFromServer()}
              className={styles.reloadErrorBtn}
            >
              Reload
            </button>
            <button
              type="button"
              onClick={() => setSyncError(null)}
              aria-label="Dismiss error"
              className={styles.dismissErrorBtn}
            >
              ×
            </button>
          </div>
        </div>
      ) : null}

      <div className={styles.workspace}>
        <div className={styles.desktopAddColumn}>
          <Button
            variant="blue"
            size="icon"
            disabled={isLoadingRemote}
            onClick={handleAddTask}
            aria-label="Add task"
            title="Add task"
          >
            +
          </Button>
        </div>

        <div className={styles.notesGrid}>
          {isLoadingRemote ? (
            <div className={styles.emptyState}>
              <p className={styles.emptyTitle}>Loading your tasks...</p>
            </div>
          ) : tasks.length === 0 ? (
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

              const tiltDeg = getNoteTiltDeg(task.id);
              const isNewlyAdded = task.id === newlyAddedTaskId;

              return (
                <article
                  key={task.id}
                  style={{ "--note-rotate": `${tiltDeg}deg` } as CSSProperties}
                  className={`${styles.noteCard} ${styles[`note-${task.color}`]} ${staggerClass} ${task.completed ? styles.noteCompleted : ""} ${isNewlyAdded ? styles.noteStickIn : ""}`}
                  aria-label={`Task: ${task.title || "Untitled task"}`}
                >
                  <div className={styles.notePin} aria-hidden="true" />

                  <div className={styles.cardTopRow}>
                    <input
                      type="text"
                      value={task.title}
                      onChange={(e) => handleTaskTitleChange(task.id, e.target.value)}
                      onBlur={() => flushDebouncedKey(`task-title-${task.id}`)}
                      aria-label="Task title"
                      placeholder="Task title"
                      className={`${styles.titleInput} ${task.completed ? styles.titleCompleted : ""}`}
                    />

                    <div className={styles.cardControls}>
                      <button
                        type="button"
                        onClick={() => handleCycleColor(task)}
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
                        handleTaskCategoryChange(task.id, e.target.value)
                      }
                      onBlur={() => flushDebouncedKey(`task-cat-${task.id}`)}
                      aria-label="Task category"
                      placeholder="CATEGORY"
                      className={styles.categoryInput}
                    />

                    <button
                      type="button"
                      onClick={() => handleToggleTaskComplete(task)}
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
                          onClick={() => handleToggleSubtask(task, sub.id)}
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
                          onBlur={() => flushDebouncedKey(`sub-title-${sub.id}`)}
                          aria-label="Subtask title"
                          placeholder="Subtask"
                          className={`${styles.subtaskInput} ${sub.completed ? styles.subtaskDone : ""}`}
                        />

                        <button
                          type="button"
                          onClick={() => handleRemoveSubtask(task, sub.id)}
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
                      handleAddSubtask(task);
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
