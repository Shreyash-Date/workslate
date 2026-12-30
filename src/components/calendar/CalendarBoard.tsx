"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui";
import {
  HOUR_ROW_HEIGHT_PX,
  SCHEDULE_END_HOUR,
  SCHEDULE_START_HOUR,
  SNAP_MINUTES,
  layoutDayEvents,
} from "@/lib/calendarLayout";
import {
  addDays,
  addMonths,
  formatDayHeaderBadge,
  formatHourAxisLabel,
  formatMonthYearLabel,
  formatTime12h,
  formatWeekRangeLabel,
  getLocalDateKey,
  getMonthGridDays,
  getWeekDays,
  minutesToTime24,
  parseTimeToMinutes,
} from "@/lib/date";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  deleteUserEvent,
  fetchUserEvents,
  isAuthExpiredError,
  upsertUserEvent,
} from "@/lib/supabase/repositories";
import type { CalendarEvent, CalendarView } from "@/lib/types";
import { useIsMounted } from "@/lib/useLocalStore";
import { EventModal, eventToDraft, type EventDraft } from "./EventModal";
import styles from "./CalendarBoard.module.css";

const HOURS = Array.from(
  { length: SCHEDULE_END_HOUR - SCHEDULE_START_HOUR + 1 },
  (_, i) => SCHEDULE_START_HOUR + i,
);

const WEEKDAY_SHORT = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;
const SERVER_FALLBACK_DATE = new Date(2026, 0, 1);
const MAX_DAY_MINUTES = 23 * 60 + 59;

function buildDefaultDraft(dateKey: string, startHour = 9): EventDraft {
  const safeStart = Math.max(SCHEDULE_START_HOUR, Math.min(startHour, 23));
  const startTime = `${String(safeStart).padStart(2, "0")}:00`;
  const endTime =
    safeStart === 23
      ? "23:59"
      : `${String(safeStart + 1).padStart(2, "0")}:00`;

  return {
    title: "",
    date: dateKey,
    startTime,
    endTime,
    category: "",
    color: "yellow",
  };
}

interface SyncErrorState {
  message: string;
  retryAction?:
    | { kind: "save"; event: CalendarEvent; isEdit: boolean }
    | { kind: "delete"; eventId: string };
}

interface DragPreview {
  eventId: string;
  date: string;
  startTime: string;
  endTime: string;
}

interface DragSession {
  event: CalendarEvent;
  mode: "move" | "resize";
  startClientX: number;
  startClientY: number;
  startScrollTop: number;
  origStartMin: number;
  origEndMin: number;
  hasMoved: boolean;
  requiresLongPress: boolean;
  longPressArmed: boolean;
  longPressTimerId: number | null;
  weekGridEl: HTMLDivElement | null;
  weekDateKeys: string[];
}

/** Interactive Day, Week, and Month calendar with 12h AM/PM timeline, drag/resize, and Supabase sync. */
export function CalendarBoard() {
  const mounted = useIsMounted();
  const { user, status: authStatus, sessionEpoch, handleSessionExpired } = useAuth();
  const isSignedIn = authStatus === "authenticated" && Boolean(user);
  const currentSessionKey = user ? `${user.id}:${sessionEpoch}` : null;

  const [view, setView] = useState<CalendarView>("week");
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [tickDate, setTickDate] = useState<Date | null>(null);
  const [remoteEvents, setRemoteEvents] = useState<CalendarEvent[]>([]);
  const [loadedSessionKey, setLoadedSessionKey] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<SyncErrorState | null>(null);
  const [dragPreview, setDragPreview] = useState<DragPreview | null>(null);

  const confirmedEventsRef = useRef<CalendarEvent[]>([]);
  const scheduleScrollRef = useRef<HTMLDivElement | null>(null);
  const weekColumnsRef = useRef<HTMLDivElement | null>(null);
  const dragSessionRef = useRef<DragSession | null>(null);
  const dragPreviewRef = useRef<DragPreview | null>(null);
  const suppressNextClickRef = useRef(false);
  const suppressClickTimerRef = useRef<number | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalDraft, setModalDraft] = useState<EventDraft | null>(null);

  // Keep Today highlight and default view aligned when crossing local midnight.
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

  // Scroll 24h schedule to 8:00 AM initially so daytime slots are immediately visible.
  useEffect(() => {
    if (view === "month") return;
    const container = scheduleScrollRef.current;
    if (container && container.scrollTop === 0) {
      container.scrollTop = 8 * HOUR_ROW_HEIGHT_PX - 12;
    }
  }, [view]);

  useEffect(() => {
    if (!isSignedIn || !user || !currentSessionKey) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    let cancelled = false;
    fetchUserEvents(supabase, user.id)
      .then((rows) => {
        if (cancelled) return;
        confirmedEventsRef.current = rows;
        setRemoteEvents(rows);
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
            message: "Could not load your calendar events from Supabase.",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isSignedIn, user, currentSessionKey, handleSessionExpired]);

  const isLoadingRemote =
    authStatus === "loading" ||
    Boolean(isSignedIn && currentSessionKey && loadedSessionKey !== currentSessionKey);
  const events = dragPreview
    ? remoteEvents.map((evt) =>
        evt.id === dragPreview.eventId
          ? {
              ...evt,
              date: dragPreview.date,
              startTime: dragPreview.startTime,
              endTime: dragPreview.endTime,
            }
          : evt,
      )
    : remoteEvents;

  const currentNow = tickDate ?? (mounted ? new Date() : SERVER_FALLBACK_DATE);
  const focusDate = selectedDate ?? currentNow;
  const todayKey = mounted ? getLocalDateKey(currentNow) : "";

  const weekDays = getWeekDays(focusDate);
  const monthDays = getMonthGridDays(focusDate);

  const persistRemoteEvent = useCallback(
    (savedEvent: CalendarEvent, isEdit: boolean) => {
      if (!isSignedIn || !user) return;
      const supabase = createSupabaseBrowserClient();
      if (!supabase) return;

      const applyOptimistic = (list: CalendarEvent[]) =>
        isEdit
          ? list.map((evt) => (evt.id === savedEvent.id ? savedEvent : evt))
          : [...list, savedEvent];

      setRemoteEvents(applyOptimistic);
      setSyncError(null);

      void upsertUserEvent(supabase, user.id, savedEvent)
        .then(() => {
          confirmedEventsRef.current = applyOptimistic(confirmedEventsRef.current);
        })
        .catch((err) => {
          // Roll back only this event so unrelated in-flight edits stay intact.
          const confirmedEvent = confirmedEventsRef.current.find(
            (evt) => evt.id === savedEvent.id,
          );
          setRemoteEvents((prev) => {
            if (confirmedEvent) {
              const exists = prev.some((evt) => evt.id === savedEvent.id);
              return exists
                ? prev.map((evt) =>
                    evt.id === savedEvent.id ? confirmedEvent : evt,
                  )
                : [...prev, confirmedEvent];
            }
            return prev.filter((evt) => evt.id !== savedEvent.id);
          });
          if (isAuthExpiredError(err as { code?: string; message?: string })) {
            handleSessionExpired();
          } else {
            setSyncError({
              message:
                "Could not save calendar event to Supabase. Reverted that event.",
              retryAction: { kind: "save", event: savedEvent, isEdit },
            });
          }
        });
    },
    [isSignedIn, user, handleSessionExpired],
  );

  const commitUpdatedEvent = useCallback(
    (updated: CalendarEvent) => {
      if (!isSignedIn || !user) return;
      persistRemoteEvent(updated, true);
    },
    [isSignedIn, user, persistRemoteEvent],
  );

  // Global pointer drag/resize lifecycle for Google-Calendar-style time adjustment.
  useEffect(() => {
    const clearLongPressTimer = (session: DragSession | null) => {
      if (session?.longPressTimerId !== null && session?.longPressTimerId !== undefined) {
        window.clearTimeout(session.longPressTimerId);
        session.longPressTimerId = null;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      const session = dragSessionRef.current;
      // Block native scrolling once a touch long-press drag is armed.
      if (session?.requiresLongPress && session.longPressArmed) {
        e.preventDefault();
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session) return;

      const dx = e.clientX - session.startClientX;
      const scrollContainer = scheduleScrollRef.current;

      // On touch move drags, moving early yields to native calendar scrolling.
      if (session.requiresLongPress && !session.longPressArmed) {
        if (Math.hypot(dx, e.clientY - session.startClientY) > 6) {
          clearLongPressTimer(session);
          dragSessionRef.current = null;
        }
        return;
      }

      if (scrollContainer && (session.hasMoved || session.longPressArmed)) {
        const bounds = scrollContainer.getBoundingClientRect();
        const edgeThreshold = 48;
        const maxStep = 14;
        if (e.clientY < bounds.top + edgeThreshold) {
          const ratio = Math.min(1, (bounds.top + edgeThreshold - e.clientY) / edgeThreshold);
          scrollContainer.scrollTop = Math.max(0, scrollContainer.scrollTop - Math.ceil(maxStep * ratio));
        } else if (e.clientY > bounds.bottom - edgeThreshold) {
          const ratio = Math.min(1, (e.clientY - (bounds.bottom - edgeThreshold)) / edgeThreshold);
          scrollContainer.scrollTop += Math.ceil(maxStep * ratio);
        }
      }

      const scrollDelta = scrollContainer
        ? scrollContainer.scrollTop - session.startScrollTop
        : 0;
      const dy = e.clientY - session.startClientY + scrollDelta;

      if (!session.hasMoved) {
        if (Math.hypot(dx, dy) < 5) return;
        session.hasMoved = true;
      }

      const rawDeltaMin = (dy / HOUR_ROW_HEIGHT_PX) * 60;
      const snappedDeltaMin = Math.round(rawDeltaMin / SNAP_MINUTES) * SNAP_MINUTES;

      if (session.mode === "move") {
        const duration = Math.max(
          SNAP_MINUTES,
          session.origEndMin - session.origStartMin,
        );
        const maxStart = MAX_DAY_MINUTES - duration;
        const nextStart = Math.max(
          0,
          Math.min(
            maxStart,
            Math.round((session.origStartMin + snappedDeltaMin) / SNAP_MINUTES) *
              SNAP_MINUTES,
          ),
        );
        const nextEnd = Math.min(MAX_DAY_MINUTES, nextStart + duration);

        let nextDate = session.event.date;
        if (session.weekGridEl && session.weekDateKeys.length === 7) {
          const rect = session.weekGridEl.getBoundingClientRect();
          if (rect.width > 0) {
            const relX = e.clientX - rect.left;
            const colIdx = Math.max(
              0,
              Math.min(6, Math.floor((relX / rect.width) * 7)),
            );
            nextDate = session.weekDateKeys[colIdx];
          }
        }

        const preview: DragPreview = {
          eventId: session.event.id,
          date: nextDate,
          startTime: minutesToTime24(nextStart),
          endTime: minutesToTime24(nextEnd),
        };
        dragPreviewRef.current = preview;
        setDragPreview(preview);
      } else {
        const minEnd = session.origStartMin + SNAP_MINUTES;
        const rawEnd = session.origEndMin + snappedDeltaMin;
        const snappedEnd =
          rawEnd >= 23 * 60 + 50
            ? MAX_DAY_MINUTES
            : Math.max(
                minEnd,
                Math.min(
                  MAX_DAY_MINUTES,
                  Math.round(rawEnd / SNAP_MINUTES) * SNAP_MINUTES,
                ),
              );

        const preview: DragPreview = {
          eventId: session.event.id,
          date: session.event.date,
          startTime: session.event.startTime,
          endTime: minutesToTime24(snappedEnd),
        };
        dragPreviewRef.current = preview;
        setDragPreview(preview);
      }
    };

    const finishDrag = (commit: boolean) => {
      const session = dragSessionRef.current;
      clearLongPressTimer(session);
      const preview = dragPreviewRef.current;
      dragSessionRef.current = null;
      dragPreviewRef.current = null;
      setDragPreview(null);

      if (!session) return;

      if (session.hasMoved || session.longPressArmed) {
        suppressNextClickRef.current = true;
        if (suppressClickTimerRef.current !== null) {
          window.clearTimeout(suppressClickTimerRef.current);
        }
        suppressClickTimerRef.current = window.setTimeout(() => {
          suppressNextClickRef.current = false;
          suppressClickTimerRef.current = null;
        }, 400);

        if (
          commit &&
          preview &&
          (preview.date !== session.event.date ||
            preview.startTime !== session.event.startTime ||
            preview.endTime !== session.event.endTime)
        ) {
          commitUpdatedEvent({
            ...session.event,
            date: preview.date,
            startTime: preview.startTime,
            endTime: preview.endTime,
          });
        }
      }
    };

    const handlePointerUp = () => finishDrag(true);
    const handlePointerCancel = () => finishDrag(false);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dragSessionRef.current) {
        finishDrag(false);
      }
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("touchmove", handleTouchMove, { passive: false });
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      clearLongPressTimer(dragSessionRef.current);
      if (suppressClickTimerRef.current !== null) {
        window.clearTimeout(suppressClickTimerRef.current);
        suppressClickTimerRef.current = null;
      }
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [commitUpdatedEvent]);

  const startEventPointerDrag = (
    e: React.PointerEvent,
    event: CalendarEvent,
    mode: "move" | "resize",
  ) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (mode === "resize") {
      e.stopPropagation();
      e.preventDefault();
    }

    const requiresLongPress = mode === "move" && e.pointerType === "touch";
    const session: DragSession = {
      event,
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startScrollTop: scheduleScrollRef.current?.scrollTop ?? 0,
      origStartMin: parseTimeToMinutes(event.startTime),
      origEndMin: parseTimeToMinutes(event.endTime),
      hasMoved: false,
      requiresLongPress,
      longPressArmed: !requiresLongPress,
      longPressTimerId: null,
      weekGridEl: view === "week" ? weekColumnsRef.current : null,
      weekDateKeys: weekDays.map((d) => getLocalDateKey(d)),
    };

    if (requiresLongPress) {
      session.longPressTimerId = window.setTimeout(() => {
        if (dragSessionRef.current !== session) return;
        session.longPressArmed = true;
        session.longPressTimerId = null;
        const preview: DragPreview = {
          eventId: event.id,
          date: event.date,
          startTime: event.startTime,
          endTime: event.endTime,
        };
        dragPreviewRef.current = preview;
        setDragPreview(preview);
      }, 250);
    }

    dragSessionRef.current = session;
  };

  const handlePrev = () => {
    if (view === "day") setSelectedDate(addDays(focusDate, -1));
    else if (view === "week") setSelectedDate(addDays(focusDate, -7));
    else setSelectedDate(addMonths(focusDate, -1));
  };

  const handleNext = () => {
    if (view === "day") setSelectedDate(addDays(focusDate, 1));
    else if (view === "week") setSelectedDate(addDays(focusDate, 7));
    else setSelectedDate(addMonths(focusDate, 1));
  };

  const handleToday = () => {
    setSelectedDate(new Date());
  };

  const openNewEventModal = (dateKey?: string, startHour?: number) => {
    const targetDate = dateKey ?? getLocalDateKey(focusDate);
    setModalDraft(buildDefaultDraft(targetDate, startHour ?? 9));
    setModalOpen(true);
  };

  const openEditEventModal = (event: CalendarEvent) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      if (suppressClickTimerRef.current !== null) {
        window.clearTimeout(suppressClickTimerRef.current);
        suppressClickTimerRef.current = null;
      }
      return;
    }
    setModalDraft(eventToDraft(event));
    setModalOpen(true);
  };

  const handleSaveEvent = (draft: EventDraft) => {
    if (!isSignedIn || !user) return;
    const isEdit = Boolean(draft.id);
    const eventId = draft.id ?? crypto.randomUUID();

    const savedEvent: CalendarEvent = {
      id: eventId,
      title: draft.title,
      date: draft.date,
      startTime: draft.startTime,
      endTime: draft.endTime,
      category: draft.category,
      color: draft.color,
    };

    setModalOpen(false);
    persistRemoteEvent(savedEvent, isEdit);
  };

  const persistRemoteDelete = (eventId: string) => {
    if (!isSignedIn || !user) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    setRemoteEvents((prev) => prev.filter((evt) => evt.id !== eventId));
    setSyncError(null);

    void deleteUserEvent(supabase, user.id, eventId)
      .then(() => {
        confirmedEventsRef.current = confirmedEventsRef.current.filter(
          (evt) => evt.id !== eventId,
        );
      })
      .catch((err) => {
        // Restore only the deleted event if the delete fails.
        const confirmedEvent = confirmedEventsRef.current.find(
          (evt) => evt.id === eventId,
        );
        if (confirmedEvent) {
          setRemoteEvents((prev) =>
            prev.some((evt) => evt.id === eventId)
              ? prev
              : [...prev, confirmedEvent],
          );
        }
        if (isAuthExpiredError(err as { code?: string; message?: string })) {
          handleSessionExpired();
        } else {
          setSyncError({
            message:
              "Could not delete calendar event from Supabase. Restored that event.",
            retryAction: { kind: "delete", eventId },
          });
        }
      });
  };

  const handleDeleteEvent = (eventId: string) => {
    if (!isSignedIn || !user) return;
    setModalOpen(false);
    persistRemoteDelete(eventId);
  };

  const rangeLabel =
    view === "day"
      ? formatDayHeaderBadge(focusDate)
      : view === "week"
        ? formatWeekRangeLabel(weekDays)
        : formatMonthYearLabel(focusDate);

  const prevLabel =
    view === "day"
      ? "Previous day"
      : view === "week"
        ? "Previous week"
        : "Previous month";
  const currentPeriodLabel =
    view === "day"
      ? "Today"
      : view === "week"
        ? "This week"
        : "This month";
  const nextLabel =
    view === "day" ? "Next day" : view === "week" ? "Next week" : "Next month";

  const scheduleHeightPx = HOURS.length * HOUR_ROW_HEIGHT_PX;

  const renderHourlyColumn = (columnDate: Date) => {
    const dateKey = getLocalDateKey(columnDate);
    const dayEvents = events.filter((e) => e.date === dateKey);
    const positioned = layoutDayEvents(dayEvents);

    return (
      <div
        key={dateKey}
        className={styles.dayColumn}
        style={{ height: `${scheduleHeightPx}px` }}
      >
        {HOURS.map((hour) => (
          <button
            key={hour}
            type="button"
            onClick={() => openNewEventModal(dateKey, hour)}
            aria-label={`Add event on ${dateKey} at ${formatHourAxisLabel(hour)}`}
            className={styles.hourSlotBtn}
            style={{ height: `${HOUR_ROW_HEIGHT_PX}px` }}
          />
        ))}

        {positioned.map(({ event, topPx, heightPx, columnIndex, totalColumns }) => {
          const widthPct = 100 / totalColumns;
          const leftPct = columnIndex * widthPct;
          const isDraggingThis = dragPreview?.eventId === event.id;
          const timeRange12 = `${formatTime12h(event.startTime)} – ${formatTime12h(event.endTime)}`;

          return (
            <div
              key={event.id}
              className={`${styles.eventWrapper} ${styles[`event-${event.color}`]} ${isDraggingThis ? styles.eventDragging : ""}`}
              style={{
                top: `${topPx}px`,
                height: `${heightPx}px`,
                left: `calc(${leftPct}% + 2px)`,
                width: `calc(${widthPct}% - 4px)`,
              }}
              onPointerDown={(e) => startEventPointerDrag(e, event, "move")}
            >
              <button
                type="button"
                onClick={() => openEditEventModal(event)}
                className={styles.eventScrollBtn}
                aria-label={`${event.title}, ${timeRange12}${event.category ? `, ${event.category}` : ""}`}
              >
                <span className={styles.eventTitle}>{event.title}</span>
                <span className={styles.eventTime}>{timeRange12}</span>
                {event.category ? (
                  <span className={styles.eventCategory}>{event.category}</span>
                ) : null}
              </button>

              <div
                aria-hidden="true"
                title="Drag to adjust end time"
                className={styles.resizeHandle}
                onPointerDown={(e) => startEventPointerDrag(e, event, "resize")}
              />
            </div>
          );
        })}
      </div>
    );
  };

  if (!isSignedIn || !user) {
    return null;
  }

  return (
    <div className={styles.page}>
      <div className={styles.topRow}>
        <h1 className={styles.heading}>Calendar</h1>

        <div className={styles.viewSwitcher} role="group" aria-label="Calendar view">
          {(["day", "week", "month"] as const).map((mode) => (
            <Button
              key={mode}
              variant="flat"
              size="sm"
              active={view === mode}
              aria-pressed={view === mode}
              onClick={() => setView(mode)}
              className={styles.viewBtn}
            >
              {mode.charAt(0).toUpperCase() + mode.slice(1)}
            </Button>
          ))}
        </div>
      </div>

      <div className={styles.toolbar}>
        <div className={styles.navCluster}>
          <div className={styles.navButtons}>
            <Button
              variant="primary"
              size="sm"
              onClick={handlePrev}
              aria-label={prevLabel}
            >
              &lt;
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleToday}
              aria-label={`Jump to ${currentPeriodLabel.toLowerCase()}`}
            >
              {currentPeriodLabel}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleNext}
              aria-label={nextLabel}
            >
              &gt;
            </Button>
          </div>
          <p className={styles.rangeLabel} suppressHydrationWarning>
            {mounted ? rangeLabel : "\u00A0"}
          </p>
        </div>

        <Button variant="primary" size="sm" onClick={() => openNewEventModal()}>
          + New event
        </Button>
      </div>

      {isLoadingRemote ? (
        <p role="status" className={styles.loadingBanner}>
          Loading your calendar events...
        </p>
      ) : null}

      {syncError ? (
        <div role="alert" className={styles.errorBanner}>
          <span>{syncError.message}</span>
          <div className={styles.bannerActions}>
            {syncError.retryAction ? (
              <button
                type="button"
                onClick={() => {
                  const action = syncError.retryAction;
                  if (!action) return;
                  if (action.kind === "save") {
                    persistRemoteEvent(action.event, action.isEdit);
                  } else {
                    persistRemoteDelete(action.eventId);
                  }
                }}
                className={styles.retryErrorBtn}
              >
                Retry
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

      {view === "day" && (
        <div className={styles.scheduleFrame}>
          <div ref={scheduleScrollRef} className={styles.scheduleScrollBody}>
            <div className={styles.dayHeaderBar}>
              <div className={styles.gutterSpacer} />
              <div
                className={`${styles.dayColumnHeader} ${getLocalDateKey(focusDate) === todayKey ? styles.dayColumnHeaderToday : ""}`}
              >
                {mounted ? formatDayHeaderBadge(focusDate) : "\u00A0"}
              </div>
            </div>

            <div className={styles.scheduleBody}>
              <div className={styles.timeGutter}>
                {HOURS.map((hour) => (
                  <div
                    key={hour}
                    className={styles.timeLabel}
                    style={{ height: `${HOUR_ROW_HEIGHT_PX}px` }}
                  >
                    {formatHourAxisLabel(hour)}
                  </div>
                ))}
                <div className={styles.endOfDayLabel}>12 AM</div>
              </div>
              <div className={styles.singleDayTrack}>
                {renderHourlyColumn(focusDate)}
              </div>
            </div>
          </div>
        </div>
      )}

      {view === "week" && (
        <div className={styles.weekScrollWrap}>
          <div className={styles.weekGridContainer}>
            <div ref={scheduleScrollRef} className={styles.scheduleScrollBody}>
              <div className={styles.weekHeaderBar}>
                <div className={styles.gutterSpacer} />
                <div className={styles.weekHeaderDays}>
                  {weekDays.map((day, idx) => {
                    const key = getLocalDateKey(day);
                    const isToday = key === todayKey;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setSelectedDate(day);
                          setView("day");
                        }}
                        className={`${styles.weekHeaderCell} ${isToday ? styles.dayColumnHeaderToday : ""}`}
                      >
                        <span className={styles.weekDayName}>
                          {WEEKDAY_SHORT[idx]}
                        </span>{" "}
                        <span className={styles.weekDayNum}>
                          {mounted ? day.getDate() : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className={styles.scheduleBody}>
                <div className={styles.timeGutter}>
                  {HOURS.map((hour) => (
                    <div
                      key={hour}
                      className={styles.timeLabel}
                      style={{ height: `${HOUR_ROW_HEIGHT_PX}px` }}
                    >
                      {formatHourAxisLabel(hour)}
                    </div>
                  ))}
                  <div className={styles.endOfDayLabel}>12 AM</div>
                </div>
                <div ref={weekColumnsRef} className={styles.weekColumns}>
                  {weekDays.map((day) => renderHourlyColumn(day))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {view === "month" && (
        <div className={styles.monthScrollWrap}>
          <div className={styles.monthGrid}>
            {WEEKDAY_SHORT.map((label) => (
              <div key={label} className={styles.monthWeekdayHeader}>
                {label}
              </div>
            ))}

            {monthDays.map((day) => {
              const dateKey = getLocalDateKey(day);
              const isCurrentMonth = day.getMonth() === focusDate.getMonth();
              const isToday = dateKey === todayKey;
              const dayEvents = events
                .filter((e) => e.date === dateKey)
                .sort((a, b) => a.startTime.localeCompare(b.startTime));

              return (
                <div
                  key={dateKey}
                  className={`${styles.monthCell} ${!isCurrentMonth ? styles.monthCellMuted : ""} ${isToday ? styles.monthCellToday : ""}`}
                >
                  <div className={styles.monthCellTop}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDate(day);
                        setView("day");
                      }}
                      className={styles.monthDayBtn}
                      aria-label={`View ${dateKey} day schedule`}
                    >
                      {day.getDate()}
                    </button>
                    <button
                      type="button"
                      onClick={() => openNewEventModal(dateKey, 9)}
                      className={styles.monthAddBtn}
                      aria-label={`Add event on ${dateKey}`}
                      title="Add event"
                    >
                      +
                    </button>
                  </div>

                  <div className={styles.monthEventList}>
                    {dayEvents.map((evt) => (
                      <button
                        key={evt.id}
                        type="button"
                        onClick={() => openEditEventModal(evt)}
                        className={`${styles.monthEventChip} ${styles[`event-${evt.color}`]}`}
                      >
                        <span className={styles.chipTime}>
                          {formatTime12h(evt.startTime)}
                        </span>{" "}
                        {evt.title}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {modalOpen && modalDraft ? (
        <EventModal
          key={modalDraft.id ?? `new-${modalDraft.date}-${modalDraft.startTime}`}
          initialDraft={modalDraft}
          onSave={handleSaveEvent}
          onDelete={handleDeleteEvent}
          onClose={() => setModalOpen(false)}
        />
      ) : null}
    </div>
  );
}
