"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { getLocalDateKey } from "@/lib/date";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  fetchUserFocusSessions,
  insertUserFocusSession,
  isAuthExpiredError,
} from "@/lib/supabase/repositories";
import type { FocusSession, TimerMode } from "@/lib/types";

export interface TimerSyncError {
  message: string;
  retrySession?: FocusSession;
}

interface PersistedTimerState {
  mode: TimerMode;
  focusMinutes: number;
  breakMinutes: number;
  status: "idle" | "running" | "paused";
  remainingSeconds: number;
  endTimestamp: number | null;
  pendingSessionId: string | null;
}

const DEFAULT_TIMER_STATE: PersistedTimerState = {
  mode: "focus",
  focusMinutes: 25,
  breakMinutes: 5,
  status: "idle",
  remainingSeconds: 25 * 60,
  endTimestamp: null,
  pendingSessionId: null,
};

function getTimerStorageKey(userId: string): string {
  return `workslate:active-timer:${userId}`;
}

function readPersistedTimer(userId: string): PersistedTimerState {
  if (typeof window === "undefined") return DEFAULT_TIMER_STATE;
  try {
    const raw = window.localStorage.getItem(getTimerStorageKey(userId));
    if (!raw) return DEFAULT_TIMER_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedTimerState>;
    const mode: TimerMode = parsed.mode === "break" ? "break" : "focus";
    const focusMinutes =
      typeof parsed.focusMinutes === "number" && parsed.focusMinutes > 0
        ? parsed.focusMinutes
        : 25;
    const breakMinutes =
      typeof parsed.breakMinutes === "number" && parsed.breakMinutes > 0
        ? parsed.breakMinutes
        : 5;
    const status: "idle" | "running" | "paused" =
      parsed.status === "running" || parsed.status === "paused"
        ? parsed.status
        : "idle";
    const remainingSeconds =
      typeof parsed.remainingSeconds === "number" && parsed.remainingSeconds >= 0
        ? parsed.remainingSeconds
        : (mode === "focus" ? focusMinutes : breakMinutes) * 60;
    const endTimestamp =
      typeof parsed.endTimestamp === "number" ? parsed.endTimestamp : null;
    const pendingSessionId =
      typeof parsed.pendingSessionId === "string" ? parsed.pendingSessionId : null;

    return {
      mode,
      focusMinutes,
      breakMinutes,
      status,
      remainingSeconds,
      endTimestamp,
      pendingSessionId,
    };
  } catch {
    return DEFAULT_TIMER_STATE;
  }
}

function writePersistedTimer(userId: string, state: PersistedTimerState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getTimerStorageKey(userId), JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

interface TimerContextValue {
  mode: TimerMode;
  focusMinutes: number;
  breakMinutes: number;
  remainingSeconds: number;
  status: "idle" | "running" | "paused";
  completionBanner: string | null;
  sessions: FocusSession[];
  isLoadingSessions: boolean;
  syncError: TimerSyncError | null;
  setMode: (nextMode: TimerMode) => void;
  setSessionLength: (minutes: number) => void;
  start: () => void;
  pause: () => void;
  resume: () => void;
  reset: () => void;
  retrySaveSession: (session: FocusSession) => void;
  dismissSyncError: () => void;
}

const TimerContext = createContext<TimerContextValue | null>(null);

/** Keeps the active countdown and session completion alive across route switches and reloads. */
export function TimerProvider({ children }: { children: ReactNode }) {
  const { user, status: authStatus, sessionEpoch, handleSessionExpired } = useAuth();
  const isSignedIn = authStatus === "authenticated" && Boolean(user);
  const currentSessionKey = user ? `${user.id}:${sessionEpoch}` : null;

  const [timer, setTimer] = useState<PersistedTimerState>(DEFAULT_TIMER_STATE);
  const [hydratedUserId, setHydratedUserId] = useState<string | null>(null);
  const [completionBanner, setCompletionBanner] = useState<string | null>(null);

  const [sessions, setSessions] = useState<FocusSession[]>([]);
  const [loadedSessionKey, setLoadedSessionKey] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<TimerSyncError | null>(null);

  const completedGuardIdRef = useRef<string | null>(null);

  const persistFocusSession = useCallback(
    (logged: FocusSession) => {
      if (!isSignedIn || !user) return;
      const supabase = createSupabaseBrowserClient();
      if (!supabase) return;

      setSessions((prev) => [
        logged,
        ...prev.filter((s) => s.id !== logged.id),
      ]);
      setSyncError(null);
      setCompletionBanner(
        `Focus session complete — saving ${logged.durationMinutes} min...`,
      );

      void insertUserFocusSession(supabase, user.id, logged)
        .then(() => {
          setCompletionBanner(
            `Focus session complete — logged ${logged.durationMinutes} min.`,
          );
        })
        .catch((err) => {
          // Roll back only this session so unrelated sessions stay intact.
          setSessions((prev) => prev.filter((s) => s.id !== logged.id));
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

  // Fetch saved focus sessions per authenticated session epoch.
  useEffect(() => {
    if (!isSignedIn || !user || !currentSessionKey) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    let cancelled = false;
    fetchUserFocusSessions(supabase, user.id)
      .then((rows) => {
        if (cancelled) return;
        setSessions(rows);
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

  // Restore persisted active timer on mount / user switch (async tick avoids setState-in-effect).
  useEffect(() => {
    if (!isSignedIn || !user) return;

    const timeoutId = window.setTimeout(() => {
      const restored = readPersistedTimer(user.id);
      if (restored.status === "running" && restored.endTimestamp !== null) {
        const diffMs = restored.endTimestamp - Date.now();
        if (diffMs <= 0) {
          const finishedAt = new Date(restored.endTimestamp);
          const sessionId = restored.pendingSessionId ?? crypto.randomUUID();
          const idleState: PersistedTimerState = {
            ...restored,
            status: "idle",
            remainingSeconds: 0,
            endTimestamp: null,
            pendingSessionId: null,
          };
          writePersistedTimer(user.id, idleState);
          setTimer(idleState);
          setHydratedUserId(user.id);

          if (
            restored.mode === "focus" &&
            completedGuardIdRef.current !== sessionId
          ) {
            completedGuardIdRef.current = sessionId;
            persistFocusSession({
              id: sessionId,
              date: getLocalDateKey(finishedAt),
              durationMinutes: restored.focusMinutes,
              completedAt: finishedAt.toISOString(),
            });
          } else if (restored.mode === "break") {
            setCompletionBanner(
              "Break complete — ready for your next focus block.",
            );
          }
          return;
        }

        setTimer({
          ...restored,
          remainingSeconds: Math.max(0, Math.ceil(diffMs / 1000)),
        });
      } else {
        setTimer(restored);
      }
      setHydratedUserId(user.id);
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [isSignedIn, user, persistFocusSession]);

  // Drive active countdown globally while authenticated (survives route navigation).
  useEffect(() => {
    if (!isSignedIn || !user || hydratedUserId !== user.id) return;
    if (timer.status !== "running" || timer.endTimestamp === null) return;

    const endTs = timer.endTimestamp;

    const tick = () => {
      const diffMs = endTs - Date.now();
      const nextSeconds = Math.max(0, Math.ceil(diffMs / 1000));

      if (nextSeconds <= 0) {
        const sessionId = timer.pendingSessionId ?? crypto.randomUUID();
        if (completedGuardIdRef.current === sessionId) return;
        completedGuardIdRef.current = sessionId;

        const finishedAt = new Date();
        const nextState: PersistedTimerState = {
          ...timer,
          status: "idle",
          remainingSeconds: 0,
          endTimestamp: null,
          pendingSessionId: null,
        };
        writePersistedTimer(user.id, nextState);
        setTimer(nextState);

        if (timer.mode === "focus") {
          persistFocusSession({
            id: sessionId,
            date: getLocalDateKey(finishedAt),
            durationMinutes: timer.focusMinutes,
            completedAt: finishedAt.toISOString(),
          });
        } else {
          setCompletionBanner("Break complete — ready for your next focus block.");
        }
        return;
      }

      setTimer((prev) =>
        prev.remainingSeconds === nextSeconds
          ? prev
          : { ...prev, remainingSeconds: nextSeconds },
      );
    };

    tick();
    const interval = window.setInterval(tick, 250);
    return () => window.clearInterval(interval);
  }, [isSignedIn, user, hydratedUserId, timer, persistFocusSession]);

  const commitTimer = useCallback(
    (updater: (prev: PersistedTimerState) => PersistedTimerState) => {
      setTimer((prev) => {
        const next = updater(prev);
        if (user) {
          writePersistedTimer(user.id, next);
        }
        return next;
      });
    },
    [user],
  );

  const setMode = useCallback(
    (nextMode: TimerMode) => {
      setCompletionBanner(null);
      commitTimer((prev) => {
        if (prev.mode === nextMode) return prev;
        return {
          ...prev,
          mode: nextMode,
          status: "idle",
          endTimestamp: null,
          pendingSessionId: null,
          remainingSeconds:
            (nextMode === "focus" ? prev.focusMinutes : prev.breakMinutes) * 60,
        };
      });
    },
    [commitTimer],
  );

  const setSessionLength = useCallback(
    (minutes: number) => {
      setCompletionBanner(null);
      commitTimer((prev) => ({
        ...prev,
        focusMinutes: prev.mode === "focus" ? minutes : prev.focusMinutes,
        breakMinutes: prev.mode === "break" ? minutes : prev.breakMinutes,
        status: "idle",
        endTimestamp: null,
        pendingSessionId: null,
        remainingSeconds: minutes * 60,
      }));
    },
    [commitTimer],
  );

  const start = useCallback(() => {
    setCompletionBanner(null);
    commitTimer((prev) => {
      const activeMinutes =
        prev.mode === "focus" ? prev.focusMinutes : prev.breakMinutes;
      const startSeconds =
        prev.remainingSeconds > 0 ? prev.remainingSeconds : activeMinutes * 60;
      return {
        ...prev,
        status: "running",
        remainingSeconds: startSeconds,
        endTimestamp: Date.now() + startSeconds * 1000,
        pendingSessionId: prev.mode === "focus" ? crypto.randomUUID() : null,
      };
    });
  }, [commitTimer]);

  const pause = useCallback(() => {
    commitTimer((prev) => {
      const nextSeconds =
        prev.endTimestamp !== null
          ? Math.max(0, Math.ceil((prev.endTimestamp - Date.now()) / 1000))
          : prev.remainingSeconds;
      return {
        ...prev,
        status: "paused",
        remainingSeconds: nextSeconds,
        endTimestamp: null,
      };
    });
  }, [commitTimer]);

  const resume = useCallback(() => {
    commitTimer((prev) => {
      const activeMinutes =
        prev.mode === "focus" ? prev.focusMinutes : prev.breakMinutes;
      const startSeconds =
        prev.remainingSeconds > 0 ? prev.remainingSeconds : activeMinutes * 60;
      return {
        ...prev,
        status: "running",
        remainingSeconds: startSeconds,
        endTimestamp: Date.now() + startSeconds * 1000,
        pendingSessionId:
          prev.mode === "focus"
            ? prev.pendingSessionId ?? crypto.randomUUID()
            : null,
      };
    });
  }, [commitTimer]);

  const reset = useCallback(() => {
    setCompletionBanner(null);
    commitTimer((prev) => {
      const activeMinutes =
        prev.mode === "focus" ? prev.focusMinutes : prev.breakMinutes;
      return {
        ...prev,
        status: "idle",
        remainingSeconds: activeMinutes * 60,
        endTimestamp: null,
        pendingSessionId: null,
      };
    });
  }, [commitTimer]);

  const dismissSyncError = useCallback(() => {
    setSyncError(null);
  }, []);

  const isLoadingSessions =
    authStatus === "loading" ||
    Boolean(isSignedIn && currentSessionKey && loadedSessionKey !== currentSessionKey);

  return (
    <TimerContext.Provider
      value={{
        mode: timer.mode,
        focusMinutes: timer.focusMinutes,
        breakMinutes: timer.breakMinutes,
        remainingSeconds: timer.remainingSeconds,
        status: timer.status,
        completionBanner,
        sessions,
        isLoadingSessions,
        syncError,
        setMode,
        setSessionLength,
        start,
        pause,
        resume,
        reset,
        retrySaveSession: persistFocusSession,
        dismissSyncError,
      }}
    >
      {children}
    </TimerContext.Provider>
  );
}

export function useTimer(): TimerContextValue {
  const ctx = useContext(TimerContext);
  if (!ctx) {
    throw new Error("useTimer must be used inside TimerProvider");
  }
  return ctx;
}
