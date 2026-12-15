"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import {
  HOUR_ROW_HEIGHT_PX,
  SCHEDULE_END_HOUR,
  SCHEDULE_START_HOUR,
  layoutDayEvents,
} from "@/lib/calendarLayout";
import {
  addDays,
  addMonths,
  formatDayHeaderBadge,
  formatMonthYearLabel,
  formatWeekRangeLabel,
  getLocalDateKey,
  getMonthGridDays,
  getWeekDays,
} from "@/lib/date";
import {
  STORAGE_KEYS,
  createId,
  getInitialEvents,
} from "@/lib/storage";
import type { CalendarEvent, CalendarView } from "@/lib/types";
import { useIsMounted, useLocalStore } from "@/lib/useLocalStore";
import { EventModal, eventToDraft, type EventDraft } from "./EventModal";
import styles from "./CalendarBoard.module.css";

const HOURS = Array.from(
  { length: SCHEDULE_END_HOUR - SCHEDULE_START_HOUR + 1 },
  (_, i) => SCHEDULE_START_HOUR + i,
);

const WEEKDAY_SHORT = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;
const SERVER_FALLBACK_DATE = new Date(2026, 0, 1);
const SERVER_FALLBACK_EVENTS: CalendarEvent[] = [];

function formatHourLabel(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

function buildDefaultDraft(dateKey: string, startHour = 9): EventDraft {
  const safeStart = Math.max(SCHEDULE_START_HOUR, Math.min(startHour, 20));
  return {
    title: "",
    date: dateKey,
    startTime: `${String(safeStart).padStart(2, "0")}:00`,
    endTime: `${String(safeStart + 1).padStart(2, "0")}:00`,
    category: "",
    color: "yellow",
  };
}

/** Interactive Day, Week, and Month calendar with hourly slots and event CRUD. */
export function CalendarBoard() {
  const mounted = useIsMounted();
  const [view, setView] = useState<CalendarView>("week");
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [events, setEvents] = useLocalStore<CalendarEvent[]>(
    STORAGE_KEYS.events,
    SERVER_FALLBACK_EVENTS,
    getInitialEvents,
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [modalDraft, setModalDraft] = useState<EventDraft>(() =>
    buildDefaultDraft("2026-01-01"),
  );

  const focusDate = selectedDate ?? (mounted ? new Date() : SERVER_FALLBACK_DATE);
  const todayKey = mounted ? getLocalDateKey() : "";

  const weekDays = getWeekDays(focusDate);
  const monthDays = getMonthGridDays(focusDate);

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
    setModalDraft(eventToDraft(event));
    setModalOpen(true);
  };

  const handleSaveEvent = (draft: EventDraft) => {
    if (draft.id) {
      setEvents((prev) =>
        prev.map((evt) =>
          evt.id === draft.id
            ? {
                id: evt.id,
                title: draft.title,
                date: draft.date,
                startTime: draft.startTime,
                endTime: draft.endTime,
                category: draft.category,
                color: draft.color,
              }
            : evt,
        ),
      );
    } else {
      const created: CalendarEvent = {
        id: createId("evt"),
        title: draft.title,
        date: draft.date,
        startTime: draft.startTime,
        endTime: draft.endTime,
        category: draft.category,
        color: draft.color,
      };
      setEvents((prev) => [...prev, created]);
    }
    setModalOpen(false);
  };

  const handleDeleteEvent = (eventId: string) => {
    setEvents((prev) => prev.filter((evt) => evt.id !== eventId));
    setModalOpen(false);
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
            aria-label={`Add event on ${dateKey} at ${formatHourLabel(hour)}`}
            className={styles.hourSlotBtn}
            style={{ height: `${HOUR_ROW_HEIGHT_PX}px` }}
          />
        ))}

        {positioned.map(({ event, topPx, heightPx, columnIndex, totalColumns }) => {
          const widthPct = 100 / totalColumns;
          const leftPct = columnIndex * widthPct;

          return (
            <button
              key={event.id}
              type="button"
              onClick={() => openEditEventModal(event)}
              className={`${styles.eventBlock} ${styles[`event-${event.color}`]}`}
              style={{
                top: `${topPx}px`,
                height: `${heightPx}px`,
                left: `calc(${leftPct}% + 2px)`,
                width: `calc(${widthPct}% - 4px)`,
              }}
              aria-label={`${event.title}, ${event.startTime} to ${event.endTime}${event.category ? `, ${event.category}` : ""}`}
            >
              <span className={styles.eventTitle}>{event.title}</span>
              <span className={styles.eventTime}>
                {event.startTime} – {event.endTime}
              </span>
              {event.category && heightPx >= 64 ? (
                <span className={styles.eventCategory}>{event.category}</span>
              ) : null}
            </button>
          );
        })}
      </div>
    );
  };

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
            <Button variant="primary" size="sm" onClick={handleToday}>
              Today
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

      {view === "day" && (
        <div className={styles.scheduleFrame}>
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
                  {formatHourLabel(hour)}
                </div>
              ))}
            </div>
            <div className={styles.singleDayTrack}>
              {renderHourlyColumn(focusDate)}
            </div>
          </div>
        </div>
      )}

      {view === "week" && (
        <div className={styles.weekScrollWrap}>
          <div className={styles.weekGridContainer}>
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
                      {WEEKDAY_SHORT[idx]} {mounted ? day.getDate() : ""}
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
                    {formatHourLabel(hour)}
                  </div>
                ))}
              </div>
              <div className={styles.weekColumns}>
                {weekDays.map((day) => renderHourlyColumn(day))}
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
                        <span className={styles.chipTime}>{evt.startTime}</span>{" "}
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

      {modalOpen ? (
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
