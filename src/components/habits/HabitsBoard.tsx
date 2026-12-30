"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui";
import {
  formatLocalLongDate,
  formatMonthYearLabel,
  getLocalDateKey,
  getMonthCalendarData,
} from "@/lib/date";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  deleteUserHabit,
  fetchUserHabitLogs,
  fetchUserHabitLogsForDate,
  fetchUserHabits,
  insertUserHabit,
  isAuthExpiredError,
  isMissingHabitsTableError,
  setUserHabitCompleted,
} from "@/lib/supabase/repositories";
import type { Habit, HabitLog } from "@/lib/types";
import { useIsMounted } from "@/lib/useLocalStore";
import styles from "./HabitsBoard.module.css";

const WEEKDAY_HEADERS = ["M", "T", "W", "T", "F", "S", "S"] as const;
const HEATMAP_LEVELS = [0, 1, 2, 3, 4] as const;
const MIGRATION_MESSAGE =
  "Run the latest Supabase migration (20261230000002_habits_schema.sql) in the SQL Editor to save habits and monthly activity.";

function getNextSortOrder(items: ReadonlyArray<{ sortOrder?: number }>): number {
  if (items.length === 0) return 0;
  return Math.max(...items.map((item, idx) => item.sortOrder ?? idx)) + 1;
}

function getActivityLevel(completedCount: number, totalHabits: number): 0 | 1 | 2 | 3 | 4 {
  if (totalHabits <= 0 || completedCount <= 0) return 0;
  const ratio = Math.min(1, completedCount / totalHabits);
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

function buildLogsByDate(rows: HabitLog[]): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  for (const row of rows) {
    const existing = map[row.date];
    if (existing) {
      if (!existing.includes(row.habitId)) {
        existing.push(row.habitId);
      }
    } else {
      map[row.date] = [row.habitId];
    }
  }
  return map;
}

/** Habit Tracker workspace with daily checklist and accurate Monday-first monthly heatmap. */
export function HabitsBoard() {
  const mounted = useIsMounted();
  const { user, status: authStatus, sessionEpoch, handleSessionExpired } = useAuth();
  const isSignedIn = authStatus === "authenticated" && Boolean(user);

  const [tickDate, setTickDate] = useState<Date | null>(null);
  const [monthOffset, setMonthOffset] = useState(0);
  const [newHabitTitle, setNewHabitTitle] = useState("");

  const [habits, setHabits] = useState<Habit[]>([]);
  const [todayLogIds, setTodayLogIds] = useState<string[]>([]);
  const [monthLogsByDate, setMonthLogsByDate] = useState<Record<string, string[]>>({});

  const [loadedHabitsKey, setLoadedHabitsKey] = useState<string | null>(null);
  const [loadedMonthKey, setLoadedMonthKey] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const confirmedHabitsRef = useRef<Habit[]>([]);
  const confirmedTodayLogsRef = useRef<Record<string, string[]>>({});
  const habitWriteQueueRef = useRef<Map<string, Promise<void>>>(new Map());

  // Roll local today highlight and checklist cleanly across local midnight.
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

  const todayDate = useMemo(
    () => tickDate ?? (mounted ? new Date() : null),
    [tickDate, mounted],
  );
  const todayKey = todayDate ? getLocalDateKey(todayDate) : "";

  const displayMonthDate = useMemo(() => {
    if (!todayDate) return null;
    return new Date(todayDate.getFullYear(), todayDate.getMonth() + monthOffset, 1);
  }, [todayDate, monthOffset]);

  const monthData = useMemo(() => {
    if (!displayMonthDate) return null;
    return getMonthCalendarData(
      displayMonthDate.getFullYear(),
      displayMonthDate.getMonth(),
    );
  }, [displayMonthDate]);

  const currentHabitsKey = user && todayKey ? `${user.id}:${sessionEpoch}:${todayKey}` : null;
  const currentMonthKey =
    user && monthData
      ? `${user.id}:${sessionEpoch}:${monthData.startKey}`
      : null;

  const isLoadingHabits =
    authStatus === "loading" ||
    Boolean(isSignedIn && currentHabitsKey && loadedHabitsKey !== currentHabitsKey);
  const isLoadingMonth =
    Boolean(isSignedIn && currentMonthKey && loadedMonthKey !== currentMonthKey);

  const monthIncludesToday = Boolean(
    monthData && todayKey && monthData.startKey <= todayKey && todayKey <= monthData.endKey,
  );

  // Load user habits (and today's logs only when the displayed month does not contain today).
  useEffect(() => {
    if (!isSignedIn || !user || !todayKey || !currentHabitsKey) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    let cancelled = false;
    const loadHabitsPromise = fetchUserHabits(supabase, user.id);
    const loadTodayPromise = monthIncludesToday
      ? null
      : fetchUserHabitLogsForDate(supabase, user.id, todayKey);

    Promise.all([loadHabitsPromise, loadTodayPromise])
      .then(([habitRows, logIds]) => {
        if (cancelled) return;
        confirmedHabitsRef.current = habitRows;
        if (logIds !== null) {
          confirmedTodayLogsRef.current = {
            ...confirmedTodayLogsRef.current,
            [todayKey]: logIds,
          };
          setTodayLogIds(logIds);
        }
        setHabits(habitRows);
        setSchemaMissing(false);
        setSyncError(null);
        setLoadedHabitsKey(currentHabitsKey);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadedHabitsKey(currentHabitsKey);
        if (isMissingHabitsTableError(err as { code?: string; message?: string })) {
          setSchemaMissing(true);
          setSyncError(null);
        } else if (isAuthExpiredError(err as { code?: string; message?: string })) {
          handleSessionExpired();
        } else {
          setSyncError("Could not load your habits from Supabase. Please try again.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isSignedIn, user, todayKey, currentHabitsKey, monthIncludesToday, handleSessionExpired]);

  // Load activity logs for the currently displayed month (reusing them for today when in range).
  useEffect(() => {
    if (!isSignedIn || !user || !monthData || !currentMonthKey) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    let cancelled = false;
    fetchUserHabitLogs(supabase, user.id, monthData.startKey, monthData.endKey)
      .then((rows) => {
        if (cancelled) return;
        const grouped = buildLogsByDate(rows);
        setMonthLogsByDate(grouped);
        if (todayKey && monthData.startKey <= todayKey && todayKey <= monthData.endKey) {
          const todayIds = grouped[todayKey] ?? [];
          confirmedTodayLogsRef.current = {
            ...confirmedTodayLogsRef.current,
            [todayKey]: todayIds,
          };
          setTodayLogIds(todayIds);
        }
        setSchemaMissing(false);
        setLoadedMonthKey(currentMonthKey);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadedMonthKey(currentMonthKey);
        if (isMissingHabitsTableError(err as { code?: string; message?: string })) {
          setSchemaMissing(true);
        } else if (isAuthExpiredError(err as { code?: string; message?: string })) {
          handleSessionExpired();
        } else {
          setSyncError("Could not load monthly habit activity from Supabase.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isSignedIn, user, monthData, currentMonthKey, todayKey, handleSessionExpired]);

  const refreshFromServer = useCallback(async () => {
    if (!isSignedIn || !user || !todayKey || !monthData) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    try {
      const [habitRows, todayIds, monthRows] = await Promise.all([
        fetchUserHabits(supabase, user.id),
        fetchUserHabitLogsForDate(supabase, user.id, todayKey),
        fetchUserHabitLogs(supabase, user.id, monthData.startKey, monthData.endKey),
      ]);
      confirmedHabitsRef.current = habitRows;
      confirmedTodayLogsRef.current = {
        ...confirmedTodayLogsRef.current,
        [todayKey]: todayIds,
      };
      setHabits(habitRows);
      setTodayLogIds(todayIds);
      setMonthLogsByDate(buildLogsByDate(monthRows));
      setSchemaMissing(false);
      setSyncError(null);
    } catch (err: unknown) {
      if (isMissingHabitsTableError(err as { code?: string; message?: string })) {
        setSchemaMissing(true);
        setSyncError(null);
      } else if (isAuthExpiredError(err as { code?: string; message?: string })) {
        handleSessionExpired();
      } else {
        setSyncError("Could not reload your habits from Supabase. Please try again.");
      }
    }
  }, [isSignedIn, user, todayKey, monthData, handleSessionExpired]);

  const enqueueHabitWrite = (
    habitId: string,
    operation: () => Promise<void>,
    onSuccess: () => void,
    onFailure: (err: unknown) => void,
  ) => {
    const prev = habitWriteQueueRef.current.get(habitId) ?? Promise.resolve();
    const next = prev
      .catch(() => undefined)
      .then(async () => {
        await operation();
        onSuccess();
      })
      .catch((err: unknown) => {
        onFailure(err);
        throw err;
      });

    const tracked = next.catch(() => undefined);
    habitWriteQueueRef.current.set(habitId, tracked);
    void tracked.finally(() => {
      if (habitWriteQueueRef.current.get(habitId) === tracked) {
        habitWriteQueueRef.current.delete(habitId);
      }
    });
  };

  const handleAddHabit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = newHabitTitle.trim();
    if (!trimmed || !isSignedIn || !user || isLoadingHabits) return;
    if (schemaMissing) {
      setSyncError(MIGRATION_MESSAGE);
      return;
    }

    const nextOrder = getNextSortOrder(habits);
    const newHabit: Habit = {
      id: crypto.randomUUID(),
      title: trimmed,
      sortOrder: nextOrder,
      createdDate: todayKey || undefined,
    };

    setHabits((prev) => [...prev, newHabit]);
    setNewHabitTitle("");
    setSyncError(null);

    const supabase = createSupabaseBrowserClient();
    if (supabase) {
      enqueueHabitWrite(
        newHabit.id,
        () => insertUserHabit(supabase, user.id, newHabit, nextOrder),
        () => {
          confirmedHabitsRef.current = [...confirmedHabitsRef.current, newHabit];
        },
        (err) => {
          setHabits((prev) => prev.filter((h) => h.id !== newHabit.id));
          if (isMissingHabitsTableError(err as { code?: string; message?: string })) {
            setSchemaMissing(true);
          } else if (isAuthExpiredError(err as { code?: string; message?: string })) {
            handleSessionExpired();
          } else {
            setSyncError("Failed to save new habit. Reverted to your saved list.");
          }
        },
      );
    }
  };

  const handleToggleHabit = (habitId: string) => {
    if (!isSignedIn || !user || !todayKey) return;
    if (schemaMissing) {
      setSyncError(MIGRATION_MESSAGE);
      return;
    }

    const targetDate = todayKey;
    const isCurrentlyDone = todayLogIds.includes(habitId);
    const nextCompleted = !isCurrentlyDone;

    const applyToggleState = (
      ids: string[],
      id: string,
      completed: boolean,
    ): string[] => {
      if (completed) {
        return ids.includes(id) ? ids : [...ids, id];
      }
      return ids.filter((x) => x !== id);
    };

    setTodayLogIds((prev) => applyToggleState(prev, habitId, nextCompleted));
    setMonthLogsByDate((prev) => {
      const existing = prev[targetDate] ?? [];
      return {
        ...prev,
        [targetDate]: applyToggleState(existing, habitId, nextCompleted),
      };
    });
    setSyncError(null);

    const supabase = createSupabaseBrowserClient();
    if (supabase) {
      enqueueHabitWrite(
        habitId,
        () => setUserHabitCompleted(supabase, user.id, habitId, targetDate, nextCompleted),
        () => {
          const prevConfirmed = confirmedTodayLogsRef.current[targetDate] ?? [];
          confirmedTodayLogsRef.current = {
            ...confirmedTodayLogsRef.current,
            [targetDate]: applyToggleState(prevConfirmed, habitId, nextCompleted),
          };
        },
        (err) => {
          // Roll back only this habit's toggle for targetDate.
          setTodayLogIds((prev) => applyToggleState(prev, habitId, isCurrentlyDone));
          setMonthLogsByDate((prev) => {
            const existing = prev[targetDate] ?? [];
            return {
              ...prev,
              [targetDate]: applyToggleState(existing, habitId, isCurrentlyDone),
            };
          });
          if (isMissingHabitsTableError(err as { code?: string; message?: string })) {
            setSchemaMissing(true);
          } else if (isAuthExpiredError(err as { code?: string; message?: string })) {
            handleSessionExpired();
          } else {
            setSyncError("Failed to update habit completion. Reverted that toggle.");
          }
        },
      );
    }
  };

  const handleDeleteHabit = (habitId: string) => {
    if (!isSignedIn || !user) return;
    if (schemaMissing) {
      setSyncError(MIGRATION_MESSAGE);
      return;
    }

    const removedHabit = habits.find((h) => h.id === habitId);
    const wasDoneToday = todayLogIds.includes(habitId);
    const removedMonthDates = Object.entries(monthLogsByDate)
      .filter(([, ids]) => ids.includes(habitId))
      .map(([dateKey]) => dateKey);

    setHabits((prev) => prev.filter((h) => h.id !== habitId));
    setTodayLogIds((prev) => prev.filter((id) => id !== habitId));
    setMonthLogsByDate((prev) => {
      const next: Record<string, string[]> = {};
      for (const [dateKey, ids] of Object.entries(prev)) {
        next[dateKey] = ids.filter((id) => id !== habitId);
      }
      return next;
    });
    setSyncError(null);

    const supabase = createSupabaseBrowserClient();
    if (supabase) {
      enqueueHabitWrite(
        habitId,
        () => deleteUserHabit(supabase, user.id, habitId),
        () => {
          confirmedHabitsRef.current = confirmedHabitsRef.current.filter(
            (h) => h.id !== habitId,
          );
          if (todayKey) {
            const prevIds = confirmedTodayLogsRef.current[todayKey] ?? [];
            confirmedTodayLogsRef.current = {
              ...confirmedTodayLogsRef.current,
              [todayKey]: prevIds.filter((id) => id !== habitId),
            };
          }
        },
        (err) => {
          if (removedHabit) {
            setHabits((prev) =>
              prev.some((h) => h.id === habitId)
                ? prev
                : [...prev, removedHabit].sort(
                    (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0),
                  ),
            );
          }
          if (wasDoneToday && todayKey) {
            setTodayLogIds((prev) => (prev.includes(habitId) ? prev : [...prev, habitId]));
          }
          if (removedMonthDates.length > 0) {
            setMonthLogsByDate((prev) => {
              const next = { ...prev };
              for (const dateKey of removedMonthDates) {
                const existing = next[dateKey] ?? [];
                if (!existing.includes(habitId)) {
                  next[dateKey] = [...existing, habitId];
                }
              }
              return next;
            });
          }
          if (isMissingHabitsTableError(err as { code?: string; message?: string })) {
            setSchemaMissing(true);
          } else if (isAuthExpiredError(err as { code?: string; message?: string })) {
            handleSessionExpired();
          } else {
            setSyncError("Failed to delete habit. Restored it to your list.");
          }
        },
      );
    }
  };

  if (!isSignedIn || !user) {
    return null;
  }

  const habitIdSet = new Set(habits.map((h) => h.id));
  const completedTodayCount = todayLogIds.filter((id) => habitIdSet.has(id)).length;
  const totalHabits = habits.length;
  const allCompleteToday = totalHabits > 0 && completedTodayCount === totalHabits;
  const monthHeading = displayMonthDate ? formatMonthYearLabel(displayMonthDate) : "\u00A0";

  return (
    <div className={styles.page}>
      <h1 className={styles.heading}>Habit Tracker</h1>

      {schemaMissing ? (
        <div role="status" className={styles.warningBanner}>
          <span>{MIGRATION_MESSAGE}</span>
        </div>
      ) : null}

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

      <div className={styles.contentLayout}>
        <section aria-labelledby="habits-panel-heading" className={styles.habitsCard}>
          <h2 id="habits-panel-heading" className={styles.panelTitle}>
            Habits
          </h2>

          <form onSubmit={handleAddHabit} className={styles.addForm}>
            <input
              type="text"
              value={newHabitTitle}
              onChange={(e) => setNewHabitTitle(e.target.value)}
              placeholder="Add a habit"
              aria-label="New habit name"
              className={styles.addInput}
              disabled={isLoadingHabits}
              maxLength={120}
            />
            <button
              type="submit"
              className={styles.addButton}
              disabled={isLoadingHabits || newHabitTitle.trim().length === 0}
            >
              Add
            </button>
          </form>

          {isLoadingHabits ? (
            <div className={styles.emptyState}>
              <p className={styles.emptyTitle}>Loading habits...</p>
            </div>
          ) : totalHabits === 0 ? (
            <div className={styles.emptyState}>
              <p className={styles.emptyTitle}>No habits added yet.</p>
              <p className={styles.emptyHint}>Add your first habit to start tracking.</p>
            </div>
          ) : (
            <>
              <ul className={styles.habitList}>
                {habits.map((habit) => {
                  const completed = todayLogIds.includes(habit.id);
                  return (
                    <li key={habit.id} className={styles.habitRow}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={completed}
                        aria-label={
                          completed
                            ? `Mark ${habit.title} incomplete for today`
                            : `Mark ${habit.title} complete for today`
                        }
                        onClick={() => handleToggleHabit(habit.id)}
                        className={styles.habitToggle}
                      >
                        <span
                          className={`${styles.circle} ${completed ? styles.circleDone : ""}`}
                          aria-hidden="true"
                        >
                          {completed ? "✓" : ""}
                        </span>
                        <span className={styles.habitTitle}>{habit.title}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteHabit(habit.id)}
                        aria-label={`Delete habit ${habit.title}`}
                        title="Delete habit"
                        className={styles.deleteBtn}
                      >
                        ×
                      </button>
                    </li>
                  );
                })}
              </ul>

              <footer className={styles.habitsFooter}>
                <span className={styles.progressText}>
                  {completedTodayCount} of {totalHabits} completed today
                </span>
                {allCompleteToday ? (
                  <span className={styles.allCompleteBadge}>✓ All complete</span>
                ) : null}
              </footer>
            </>
          )}
        </section>

        <section aria-labelledby="monthly-activity-heading" className={styles.calendarCard}>
          <header className={styles.calendarHeader}>
            <div className={styles.calendarTitleWrap}>
              <h2 id="monthly-activity-heading" className={styles.calendarTitle} suppressHydrationWarning>
                {monthHeading}
              </h2>
              <p className={styles.calendarSubtitle}>Monthly activity</p>
            </div>

            <div className={styles.monthNav} role="group" aria-label="Change month">
              <Button
                variant="primary"
                size="sm"
                onClick={() => setMonthOffset((m) => m - 1)}
                aria-label="Previous month"
                className={styles.monthNavBtn}
              >
                &lt;
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setMonthOffset(0)}
                aria-label="Go to current month"
                className={styles.monthTodayBtn}
              >
                This month
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setMonthOffset((m) => m + 1)}
                aria-label="Next month"
                className={styles.monthNavBtn}
              >
                &gt;
              </Button>
            </div>
          </header>

          <div className={styles.weekdaysRow} aria-hidden="true">
            {WEEKDAY_HEADERS.map((letter, idx) => (
              <span
                key={`${letter}-${idx}`}
                className={`${styles.weekdayLabel} ${idx === 6 ? styles.weekdaySunday : ""}`}
              >
                {letter}
              </span>
            ))}
          </div>

          <div
            className={styles.calendarGrid}
            role="grid"
            aria-label={`${monthHeading} habit activity`}
          >
            {monthData ? (
              <>
                {Array.from({ length: monthData.leadingEmptySlots }).map((_, idx) => (
                  <div
                    key={`empty-${idx}`}
                    className={styles.emptySlot}
                    aria-hidden="true"
                  />
                ))}

                {monthData.days.map((dateObj) => {
                  const dateKey = getLocalDateKey(dateObj);
                  const isToday = dateKey === todayKey;
                  const isFuture = todayKey !== "" && dateKey > todayKey;
                  const rawDayIds = isToday
                    ? todayLogIds
                    : (monthLogsByDate[dateKey] ?? []);
                  const completedCount = rawDayIds.filter((id) => habitIdSet.has(id)).length;
                  const activeForDay = isToday
                    ? totalHabits
                    : Math.max(
                        completedCount,
                        habits.filter((h) => !h.createdDate || h.createdDate <= dateKey)
                          .length,
                      );
                  const level = isFuture ? 0 : getActivityLevel(completedCount, activeForDay);
                  const fullLabel = formatLocalLongDate(dateObj);
                  const titleText = isFuture
                    ? `${fullLabel} (upcoming)`
                    : isLoadingMonth && !isToday
                      ? `${fullLabel}: loading...`
                      : activeForDay === 0
                        ? `${fullLabel}: no habits tracked`
                        : `${fullLabel}: ${completedCount} of ${activeForDay} completed`;

                  return (
                    <div
                      key={dateKey}
                      role="gridcell"
                      aria-label={titleText}
                      aria-current={isToday ? "date" : undefined}
                      title={titleText}
                      className={`${styles.dayTile} ${isFuture ? styles.dayFuture : styles[`level${level}`]} ${isToday ? styles.dayToday : ""}`}
                    >
                      <span className={styles.dayNumber}>{dateObj.getDate()}</span>
                    </div>
                  );
                })}
              </>
            ) : null}
          </div>

          <div className={styles.legend} aria-hidden="true">
            <span className={styles.legendLabel}>Less</span>
            <div className={styles.legendSwatches}>
              {HEATMAP_LEVELS.map((level) => (
                <span
                  key={level}
                  className={`${styles.legendSwatch} ${styles[`level${level}`]}`}
                />
              ))}
            </div>
            <span className={styles.legendLabel}>More</span>
          </div>
        </section>
      </div>
    </div>
  );
}
