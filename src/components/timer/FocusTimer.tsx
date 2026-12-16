"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button, Card, SelectDropdown } from "@/components/ui";
import {
  formatHistoryDayLabel,
  formatMinutesDuration,
  formatSessionTimeRange,
  getLocalDateKey,
  getWeekDays,
} from "@/lib/date";
import { STORAGE_KEYS, createId } from "@/lib/storage";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  fetchUserFocusSessions,
  insertUserFocusSession,
  isAuthExpiredError,
} from "@/lib/supabase/repositories";
import type { FocusSession, TimerMode } from "@/lib/types";
import { useIsMounted, useLocalStore } from "@/lib/useLocalStore";
import styles from "./FocusTimer.module.css";

const FOCUS_LENGTHS = [15, 25, 45, 60] as const;
const BREAK_LENGTHS = [5, 10, 15] as const;
const WEEKDAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"] as const;
const SERVER_FALLBACK_SESSIONS: FocusSession[] = [];
const EMPTY_CLIENT_SESSIONS = () => [] as FocusSession[];

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

interface SyncErrorState {
  message: string;
  retrySession?: FocusSession;
}

/** Interactive Focus/Break countdown timer backed by Supabase when signed in or localStorage in demo mode. */
export function FocusTimer() {
  const mounted = useIsMounted();
  const { user, status: authStatus, sessionEpoch, handleSessionExpired } = useAuth();
  const isSignedIn = authStatus === "authenticated" && Boolean(user);
  const currentSessionKey = user ? `${user.id}:${sessionEpoch}` : null;

  const [mode, setMode] = useState<TimerMode>("focus");
  const [focusMinutes, setFocusMinutes] = useState<number>(25);
  const [breakMinutes, setBreakMinutes] = useState<number>(5);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(25 * 60);
  const [status, setStatus] = useState<"idle" | "running" | "paused">("idle");
  const [completionBanner, setCompletionBanner] = useState<string | null>(null);

  const [demoSessions, setDemoSessions] = useLocalStore<FocusSession[]>(
    STORAGE_KEYS.sessions,
    SERVER_FALLBACK_SESSIONS,
    EMPTY_CLIENT_SESSIONS,
  );
  const [remoteSessions, setRemoteSessions] = useState<FocusSession[]>([]);
  const [loadedSessionKey, setLoadedSessionKey] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<SyncErrorState | null>(null);
  const [tickDate, setTickDate] = useState<Date | null>(null);

  const endTimestampRef = useRef<number | null>(null);
  const completedGuardRef = useRef(false);
  const confirmedSessionsRef = useRef<FocusSession[]>([]);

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

  useEffect(() => {
    if (!isSignedIn || !user || !currentSessionKey) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    let cancelled = false;
    fetchUserFocusSessions(supabase, user.id)
      .then((rows) => {
        if (cancelled) return;
        confirmedSessionsRef.current = rows;
        setRemoteSessions(rows);
        setLoadedSessionKey(currentSessionKey);
        setSyncError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadedSessionKey(currentSessionKey);
        if (isAuthExpiredError(err as { code?: string; message?: string })) {
          handleSessionExpired();
        } else {
          setSyncError({
            message: "Could not load your focus session history from Supabase.",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isSignedIn, user, currentSessionKey, handleSessionExpired]);

  const persistFocusSession = useCallback(
    (logged: FocusSession) => {
      if (!isSignedIn || !user) return;
      const supabase = createSupabaseBrowserClient();
      if (!supabase) return;

      setRemoteSessions((prev) => [
        logged,
        ...prev.filter((s) => s.id !== logged.id),
      ]);
      setSyncError(null);
      setCompletionBanner(
        `Focus session complete — saving ${logged.durationMinutes} min...`,
      );

      void insertUserFocusSession(supabase, user.id, logged)
        .then(() => {
          confirmedSessionsRef.current = [
            logged,
            ...confirmedSessionsRef.current.filter((s) => s.id !== logged.id),
          ];
          setCompletionBanner(
            `Focus session complete — logged ${logged.durationMinutes} min.`,
          );
        })
        .catch((err) => {
          setRemoteSessions(confirmedSessionsRef.current);
          setCompletionBanner(null);
          if (isAuthExpiredError(err as { code?: string; message?: string })) {
            handleSessionExpired();
          } else {
            setSyncError({
              message: `Focus session finished (${logged.durationMinutes} min), but could not save to Supabase.`,
              retrySession: logged,
            });
          }
        });
    },
    [isSignedIn, user, handleSessionExpired],
  );

  const isLoadingRemote =
    authStatus === "loading" ||
    Boolean(isSignedIn && currentSessionKey && loadedSessionKey !== currentSessionKey);
  const sessions = isSignedIn ? remoteSessions : demoSessions;

  const referenceDate = tickDate ?? (mounted ? new Date() : null);
  const todayKey = referenceDate ? getLocalDateKey(referenceDate) : "";
  const weekKeys = referenceDate
    ? getWeekDays(referenceDate).map((d) => getLocalDateKey(d))
    : [];

  useEffect(() => {
    if (status !== "running") return;

    const tick = () => {
      if (endTimestampRef.current === null) return;
      const diffMs = endTimestampRef.current - Date.now();
      const nextSeconds = Math.max(0, Math.ceil(diffMs / 1000));
      setRemainingSeconds(nextSeconds);

      if (nextSeconds <= 0 && !completedGuardRef.current) {
        completedGuardRef.current = true;
        endTimestampRef.current = null;
        setStatus("idle");

        const finishedAt = new Date();
        setTickDate(finishedAt);
        const finishedDateKey = getLocalDateKey(finishedAt);

        if (mode === "focus") {
          const logged: FocusSession = {
            id:
              isSignedIn && typeof crypto !== "undefined" && crypto.randomUUID
                ? crypto.randomUUID()
                : createId("session"),
            date: finishedDateKey,
            durationMinutes: focusMinutes,
            completedAt: finishedAt.toISOString(),
          };

          if (isSignedIn && user) {
            persistFocusSession(logged);
          } else {
            setDemoSessions((prev) => [logged, ...prev]);
            setCompletionBanner(
              `Focus session complete — logged ${focusMinutes} min.`,
            );
          }
        } else {
          setCompletionBanner("Break complete — ready for your next focus block.");
        }
      }
    };

    tick();
    const interval = window.setInterval(tick, 250);
    return () => window.clearInterval(interval);
  }, [
    status,
    mode,
    focusMinutes,
    isSignedIn,
    user,
    setDemoSessions,
    persistFocusSession,
  ]);

  const activeMinutes = mode === "focus" ? focusMinutes : breakMinutes;
  const availableLengths = mode === "focus" ? FOCUS_LENGTHS : BREAK_LENGTHS;

  const handleModeChange = (nextMode: TimerMode) => {
    if (nextMode === mode) return;
    endTimestampRef.current = null;
    completedGuardRef.current = false;
    setStatus("idle");
    setCompletionBanner(null);
    setMode(nextMode);
    setRemainingSeconds((nextMode === "focus" ? focusMinutes : breakMinutes) * 60);
  };

  const handleLengthChange = (minutes: number) => {
    endTimestampRef.current = null;
    completedGuardRef.current = false;
    setStatus("idle");
    setCompletionBanner(null);
    if (mode === "focus") {
      setFocusMinutes(minutes);
    } else {
      setBreakMinutes(minutes);
    }
    setRemainingSeconds(minutes * 60);
  };

  const handleStart = () => {
    const startSeconds =
      remainingSeconds > 0 ? remainingSeconds : activeMinutes * 60;
    if (remainingSeconds <= 0) {
      setRemainingSeconds(startSeconds);
    }
    completedGuardRef.current = false;
    setCompletionBanner(null);
    endTimestampRef.current = Date.now() + startSeconds * 1000;
    setStatus("running");
  };

  const handlePause = () => {
    if (endTimestampRef.current !== null) {
      const nextSeconds = Math.max(
        0,
        Math.ceil((endTimestampRef.current - Date.now()) / 1000),
      );
      setRemainingSeconds(nextSeconds);
    }
    endTimestampRef.current = null;
    setStatus("paused");
  };

  const handleResume = () => {
    if (remainingSeconds <= 0) {
      handleStart();
      return;
    }
    completedGuardRef.current = false;
    endTimestampRef.current = Date.now() + remainingSeconds * 1000;
    setStatus("running");
  };

  const handleReset = () => {
    endTimestampRef.current = null;
    completedGuardRef.current = false;
    setStatus("idle");
    setCompletionBanner(null);
    setRemainingSeconds(activeMinutes * 60);
  };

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
  const primaryActionHandler =
    status === "running"
      ? handlePause
      : status === "paused"
        ? handleResume
        : handleStart;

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
            onClick={() => handleModeChange("focus")}
          >
            Focus
          </Button>
          <Button
            variant="flat"
            size="sm"
            active={mode === "break"}
            aria-pressed={mode === "break"}
            onClick={() => handleModeChange("break")}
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
                  persistFocusSession(syncError.retrySession)
                }
                className={styles.retryErrorBtn}
              >
                Retry save
              </button>
            ) : null}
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
              onChange={(nextMinutes) => handleLengthChange(nextMinutes)}
              ariaLabel="Session length"
              size="md"
            />
          </div>

          <div className={styles.actionButtons}>
            <Button variant="primary" size="md" onClick={primaryActionHandler}>
              {primaryActionLabel}
            </Button>
            <Button variant="secondary" size="md" onClick={handleReset}>
              Reset
            </Button>
          </div>
        </div>
      </Card>

      <div className={styles.summaryGrid}>
        <Card variant="yellow" shadow="lg" padding="md">
          <p className={styles.statEyebrow}>TODAY</p>
          <p className={styles.statValue} suppressHydrationWarning>
            {mounted && !isLoadingRemote ? formatMinutesDuration(todayMinutes) : "0m"}
          </p>
          <p className={styles.statMeta}>
            {isLoadingRemote
              ? "Loading..."
              : `${todaySessions.length} ${todaySessions.length === 1 ? "session" : "sessions"}`}
          </p>
        </Card>

        <Card variant="white" shadow="lg" padding="md">
          <p className={styles.statEyebrow}>THIS WEEK</p>
          <p className={styles.statValue} suppressHydrationWarning>
            {mounted && !isLoadingRemote ? formatMinutesDuration(weekMinutes) : "0m"}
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

      <section aria-labelledby="session-history-heading" className={styles.historySection}>
        <h2 id="session-history-heading" className={styles.historyHeading}>
          SESSION HISTORY
        </h2>

        <Card variant="white" shadow="none" padding="md">
          {isLoadingRemote ? (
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
                        <span className={styles.historyTimeRange}>
                          {formatSessionTimeRange(
                            session.completedAt,
                            session.durationMinutes,
                          )}
                        </span>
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
  );
}
