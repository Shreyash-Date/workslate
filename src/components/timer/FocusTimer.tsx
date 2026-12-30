"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { useTimer } from "@/components/timer/TimerProvider";
import { Button, Card, SelectDropdown } from "@/components/ui";
import {
  formatHistoryDayLabel,
  formatMinutesDuration,
  formatSessionTimeRange,
  getLocalDateKey,
  getWeekDays,
} from "@/lib/date";
import { ROUTES } from "@/lib/routes";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { awaitPendingTaskFlushes } from "@/lib/supabase/pendingTaskFlushes";
import { fetchUserTaskHeadings } from "@/lib/supabase/repositories";
import type { FocusSession, TaskHeading } from "@/lib/types";
import { useIsMounted } from "@/lib/useLocalStore";
import styles from "./FocusTimer.module.css";

const FOCUS_LENGTHS = [15, 25, 45, 60] as const;
const BREAK_LENGTHS = [5, 10, 15] as const;
const WEEKDAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"] as const;

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/** Interactive Focus/Break countdown timer UI backed by TimerProvider for cross-route persistence. */
export function FocusTimer() {
  const mounted = useIsMounted();
  const pathname = usePathname();
  const { user, status: authStatus, sessionEpoch } = useAuth();
  const isSignedIn = authStatus === "authenticated" && Boolean(user);

  const {
    mode,
    focusMinutes,
    breakMinutes,
    remainingSeconds,
    status,
    selectedTaskId,
    selectedTaskTitle,
    completionBanner,
    sessions,
    isLoadingSessions,
    syncError,
    schemaWarning,
    setMode,
    setSessionLength,
    setSelectedTask,
    start,
    pause,
    resume,
    reset,
    retrySaveSession,
    dismissSyncError,
  } = useTimer();

  const [tickDate, setTickDate] = useState<Date | null>(null);
  const [taskHeadings, setTaskHeadings] = useState<TaskHeading[]>([]);
  const [loadedTasksKey, setLoadedTasksKey] = useState<string | null>(null);
  const currentTasksKey = user ? `${user.id}:${sessionEpoch}` : null;

  // Keep task headings fresh when entering /timer (including back from /today).
  useEffect(() => {
    if (!isSignedIn || !user || !currentTasksKey) return;
    if (pathname !== ROUTES.timer) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    let cancelled = false;
    const loadHeadings = () => {
      void awaitPendingTaskFlushes().then(() => {
        if (cancelled) return;
        fetchUserTaskHeadings(supabase, user.id)
          .then((headings) => {
            if (cancelled) return;
            setTaskHeadings(headings);
            setLoadedTasksKey(currentTasksKey);
          })
          .catch(() => {
            if (cancelled) return;
            setLoadedTasksKey(currentTasksKey);
          });
      });
    };

    loadHeadings();
    window.addEventListener("focus", loadHeadings);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", loadHeadings);
    };
  }, [isSignedIn, user, currentTasksKey, pathname]);

  // Roll Today / This Week summaries cleanly across local midnight.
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

  const referenceDate = tickDate ?? (mounted ? new Date() : null);
  const todayKey = referenceDate ? getLocalDateKey(referenceDate) : "";
  const weekKeys = referenceDate
    ? getWeekDays(referenceDate).map((d) => getLocalDateKey(d))
    : [];

  const activeMinutes = mode === "focus" ? focusMinutes : breakMinutes;
  const availableLengths = mode === "focus" ? FOCUS_LENGTHS : BREAK_LENGTHS;

  const todaySessions = sessions.filter((s) => s.date === todayKey);
  const todayMinutes = todaySessions.reduce((sum, s) => sum + s.durationMinutes, 0);

  const weekSet = new Set(weekKeys);
  const weekSessions = sessions.filter((s) => weekSet.has(s.date));
  const weekMinutes = weekSessions.reduce((sum, s) => sum + s.durationMinutes, 0);

  const groupedHistory = sessions.reduce<
    Array<{ date: string; totalMinutes: number; items: FocusSession[] }>
  >((groups, session) => {
    const existing = groups.find((g) => g.date === session.date);
    if (existing) {
      existing.items.push(session);
      existing.totalMinutes += session.durationMinutes;
    } else {
      groups.push({
        date: session.date,
        totalMinutes: session.durationMinutes,
        items: [session],
      });
    }
    return groups;
  }, []);

  const primaryActionLabel =
    status === "running" ? "Pause" : status === "paused" ? "Resume" : "Start";

  const matchedTask = selectedTaskId
    ? taskHeadings.find((t) => t.id === selectedTaskId)
    : undefined;
  const tasksLoaded = Boolean(currentTasksKey && loadedTasksKey === currentTasksKey);

  const primaryActionHandler = () => {
    if (status === "running") {
      pause();
    } else if (status === "paused") {
      resume();
    } else {
      if (tasksLoaded && selectedTaskId && !matchedTask) {
        setSelectedTask(null, null);
      } else if (matchedTask && matchedTask.title !== selectedTaskTitle) {
        setSelectedTask(matchedTask.id, matchedTask.title);
      }
      start();
    }
  };

  // Build dropdown options from todo card headings only (no subtasks).
  const taskOptions = [
    { value: "", label: "No task" },
    ...taskHeadings.map((task) => ({ value: task.id, label: task.title })),
  ];
  if (
    selectedTaskId &&
    selectedTaskTitle &&
    !matchedTask &&
    (!tasksLoaded || status !== "idle")
  ) {
    taskOptions.push({ value: selectedTaskId, label: selectedTaskTitle });
  }

  const effectiveSelectedTaskId =
    selectedTaskId &&
    (matchedTask || !tasksLoaded || status !== "idle")
      ? selectedTaskId
      : "";

  const handleTaskChange = (nextId: string) => {
    if (!nextId) {
      setSelectedTask(null, null);
      return;
    }
    const found = taskHeadings.find((t) => t.id === nextId);
    setSelectedTask(
      nextId,
      found?.title ?? (nextId === selectedTaskId ? selectedTaskTitle : null),
    );
  };

  if (!isSignedIn || !user) {
    return null;
  }

  return (
    <div className={styles.page}>
      <div className={styles.headerRow}>
        <div>
          <h1 className={styles.heading}>Timer</h1>
        </div>

        <div className={styles.modeGroup} role="group" aria-label="Timer mode">
          <Button
            variant="flat"
            size="sm"
            active={mode === "focus"}
            aria-pressed={mode === "focus"}
            onClick={() => setMode("focus")}
          >
            Focus
          </Button>
          <Button
            variant="flat"
            size="sm"
            active={mode === "break"}
            aria-pressed={mode === "break"}
            onClick={() => setMode("break")}
          >
            Break
          </Button>
        </div>
      </div>

      <div>
        <span
          className={`${styles.modeBadge} ${mode === "focus" ? styles.badgeFocus : styles.badgeBreak}`}
        >
          {mode === "focus" ? "FOCUS" : "BREAK"}
        </span>
      </div>

      {syncError ? (
        <div role="alert" className={styles.errorBanner}>
          <span>{syncError.message}</span>
          <div className={styles.bannerActions}>
            {syncError.retrySession ? (
              <button
                type="button"
                onClick={() =>
                  syncError.retrySession &&
                  retrySaveSession(syncError.retrySession)
                }
                className={styles.retryErrorBtn}
              >
                Retry save
              </button>
            ) : null}
            <button
              type="button"
              onClick={dismissSyncError}
              aria-label="Dismiss error"
              className={styles.dismissErrorBtn}
            >
              ×
            </button>
          </div>
        </div>
      ) : null}

      {schemaWarning ? (
        <div role="status" className={styles.warningBanner}>
          <span>{schemaWarning}</span>
        </div>
      ) : null}

      <div className={styles.contentLayout}>
        <div className={styles.mainColumn}>
          <Card variant="white" shadow="lg" padding="lg" className={styles.timerCard}>
            <p className={styles.sessionHeading}>
              {mode === "focus" ? "FOCUS SESSION" : "BREAK SESSION"}
            </p>

            <div
              className={styles.clockDisplay}
              aria-label={`Remaining time ${formatCountdown(remainingSeconds)}`}
            >
              {formatCountdown(remainingSeconds)}
            </div>

            {completionBanner ? (
              <p role="status" className={styles.completionBanner}>
                {completionBanner}
              </p>
            ) : null}

            <div className={styles.controlsRow}>
              <div className={styles.selectorsGroup}>
                <div className={styles.lengthWrap}>
                  <label htmlFor="session-length-select" className={styles.lengthLabel}>
                    SESSION LENGTH
                  </label>
                  <SelectDropdown
                    id="session-length-select"
                    value={activeMinutes}
                    options={availableLengths.map((len) => ({
                      value: len,
                      label: `${len} min`,
                    }))}
                    onChange={(nextMinutes) => setSessionLength(nextMinutes)}
                    ariaLabel="Session length"
                    size="md"
                  />
                </div>

                {mode === "focus" ? (
                  <div className={styles.taskSelectWrap}>
                    <label htmlFor="focus-task-select" className={styles.lengthLabel}>
                      TASK
                    </label>
                    <SelectDropdown
                      id="focus-task-select"
                      value={effectiveSelectedTaskId}
                      options={taskOptions}
                      onChange={handleTaskChange}
                      ariaLabel="Assign task for this focus session"
                      size="md"
                      className={styles.taskDropdown}
                    />
                  </div>
                ) : null}
              </div>

              <div className={styles.actionButtons}>
                <Button variant="primary" size="md" onClick={primaryActionHandler}>
                  {primaryActionLabel}
                </Button>
                <Button variant="secondary" size="md" onClick={reset}>
                  Reset
                </Button>
              </div>
            </div>
          </Card>

          <div className={styles.summaryGrid}>
            <Card variant="yellow" shadow="lg" padding="md">
              <p className={styles.statEyebrow}>TODAY</p>
              <p className={styles.statValue} suppressHydrationWarning>
                {mounted && !isLoadingSessions
                  ? formatMinutesDuration(todayMinutes)
                  : "0m"}
              </p>
              <p className={styles.statMeta}>
                {isLoadingSessions
                  ? "Loading..."
                  : `${todaySessions.length} ${todaySessions.length === 1 ? "session" : "sessions"}`}
              </p>
            </Card>

            <Card variant="white" shadow="lg" padding="md">
              <p className={styles.statEyebrow}>THIS WEEK</p>
              <p className={styles.statValue} suppressHydrationWarning>
                {mounted && !isLoadingSessions
                  ? formatMinutesDuration(weekMinutes)
                  : "0m"}
              </p>
              <div className={styles.weekDaysRow} aria-label="Weekly focus activity">
                {WEEKDAY_LETTERS.map((letter, idx) => {
                  const key = weekKeys[idx];
                  const dayTotal = key
                    ? sessions
                        .filter((s) => s.date === key)
                        .reduce((sum, s) => sum + s.durationMinutes, 0)
                    : 0;
                  return (
                    <span
                      key={`${letter}-${idx}`}
                      className={styles.weekDayItem}
                      title={dayTotal > 0 ? `${dayTotal}m focused` : "No sessions"}
                    >
                      <span>{letter}</span>
                      <span
                        className={`${styles.weekDot} ${dayTotal > 0 ? styles.weekDotActive : ""}`}
                        aria-hidden="true"
                      />
                    </span>
                  );
                })}
              </div>
            </Card>
          </div>
        </div>

        <section aria-labelledby="session-history-heading" className={styles.historySection}>
          <h2 id="session-history-heading" className={styles.historyHeading}>
            SESSION HISTORY
          </h2>

          <Card variant="white" shadow="none" padding="md" className={styles.historyCard}>
            {isLoadingSessions ? (
              <p className={styles.emptyHistory}>Loading focus history...</p>
            ) : sessions.length === 0 ? (
              <p className={styles.emptyHistory}>
                No completed focus sessions yet. Complete a Focus countdown to log
                your first session.
              </p>
            ) : (
              <div className={styles.historyGroups}>
                {groupedHistory.map((group) => (
                  <div key={group.date} className={styles.historyDayGroup}>
                    <div className={styles.historyDayHeader}>
                      <span className={styles.historyDayTitle}>
                        {formatHistoryDayLabel(group.date, todayKey)}
                      </span>
                      <span className={styles.historyDaySummary}>
                        {group.items.length}{" "}
                        {group.items.length === 1 ? "session" : "sessions"} ·{" "}
                        {formatMinutesDuration(group.totalMinutes)}
                      </span>
                    </div>

                    <ul className={styles.historyList}>
                      {group.items.map((session) => (
                        <li key={session.id} className={styles.historyItem}>
                          <div className={styles.historyMeta}>
                            <span className={styles.historyTimeRange}>
                              {formatSessionTimeRange(
                                session.completedAt,
                                session.durationMinutes,
                              )}
                            </span>
                            {session.taskTitle ? (
                              <span className={styles.historyTask}>
                                {session.taskTitle}
                              </span>
                            ) : null}
                          </div>
                          <span className={styles.historyDuration}>
                            {session.durationMinutes} min focus
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </section>
      </div>
    </div>
  );
}
