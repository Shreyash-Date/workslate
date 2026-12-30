"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Button, Input, SelectDropdown } from "@/components/ui";
import {
  formatMinutesDuration,
  formatTime12h,
  from12hParts,
  parseTimeToMinutes,
  to12hParts,
} from "@/lib/date";
import { NOTE_COLORS } from "@/lib/storage";
import type { CalendarEvent, NoteColor } from "@/lib/types";
import styles from "./EventModal.module.css";

export interface EventDraft {
  id?: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  category: string;
  color: NoteColor;
}

interface EventModalProps {
  initialDraft: EventDraft;
  onSave: (draft: EventDraft) => void;
  onDelete?: (eventId: string) => void;
  onClose: () => void;
}

const COLOR_NAMES: Record<NoteColor, string> = {
  yellow: "Yellow",
  blue: "Blue",
  red: "Red",
  green: "Green",
  orange: "Orange",
};

const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
const MINUTE_STEPS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55] as const;

interface TimeField12hProps {
  label: string;
  value24: string;
  onChange24: (next24: string) => void;
}

function TimeField12h({ label, value24, onChange24 }: TimeField12hProps) {
  const { hour12, minute, period } = to12hParts(value24);
  const minuteOptions = MINUTE_STEPS.includes(
    minute as (typeof MINUTE_STEPS)[number],
  )
    ? MINUTE_STEPS
    : [...MINUTE_STEPS, minute].sort((a, b) => a - b);

  const hourOptions = HOURS_12.map((h) => ({ value: h, label: String(h) }));
  const minuteSelectOptions = minuteOptions.map((m) => ({
    value: m,
    label: String(m).padStart(2, "0"),
  }));

  return (
    <fieldset className={styles.timeFieldset}>
      <legend className={styles.timeLegend}>{label}</legend>
      <div className={styles.timeControls}>
        <SelectDropdown
          ariaLabel={`${label} hour`}
          value={hour12}
          options={hourOptions}
          onChange={(nextHour) =>
            onChange24(from12hParts(nextHour, minute, period))
          }
          size="sm"
        />

        <span className={styles.timeColon} aria-hidden="true">
          :
        </span>

        <SelectDropdown
          ariaLabel={`${label} minute`}
          value={minute}
          options={minuteSelectOptions}
          onChange={(nextMinute) =>
            onChange24(from12hParts(hour12, nextMinute, period))
          }
          size="sm"
        />

        <div className={styles.periodGroup} role="group" aria-label={`${label} AM or PM`}>
          {(["AM", "PM"] as const).map((p) => {
            const active = period === p;
            return (
              <button
                key={p}
                type="button"
                aria-pressed={active}
                onClick={() => onChange24(from12hParts(hour12, minute, p))}
                className={`${styles.periodBtn} ${active ? styles.periodBtnActive : ""}`}
              >
                {p}
              </button>
            );
          })}
        </div>
      </div>
    </fieldset>
  );
}

/** Accessible dialog for creating, editing, or deleting calendar events with AM/PM time controls. */
export function EventModal({
  initialDraft,
  onSave,
  onDelete,
  onClose,
}: EventModalProps) {
  const [title, setTitle] = useState(initialDraft.title);
  const [date, setDate] = useState(initialDraft.date);
  const [startTime, setStartTime] = useState(initialDraft.startTime);
  const [endTime, setEndTime] = useState(initialDraft.endTime);
  const [category, setCategory] = useState(initialDraft.category);
  const [color, setColor] = useState<NoteColor>(initialDraft.color);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  // Restore keyboard focus to the trigger when the modal closes.
  useEffect(() => {
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    return () => {
      previouslyFocused?.focus();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const handleDialogKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab" || !dialogRef.current) return;
    const focusables = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => el.offsetParent !== null);
    if (focusables.length === 0) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;

    if (e.shiftKey && (!active || active === first || !dialogRef.current.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (!active || active === last || !dialogRef.current.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  };

  const isEditing = Boolean(initialDraft.id);
  const startMin = parseTimeToMinutes(startTime);
  const endMin = parseTimeToMinutes(endTime);
  const durationMinutes = endMin - startMin;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError("Please enter an event title.");
      return;
    }
    if (!date) {
      setError("Please choose a date.");
      return;
    }
    if (durationMinutes <= 0) {
      setError("End time must be after start time.");
      return;
    }

    onSave({
      id: initialDraft.id,
      title: trimmedTitle,
      date,
      startTime,
      endTime,
      category: category.trim(),
      color,
    });
  };

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="event-modal-title"
        onKeyDown={handleDialogKeyDown}
        className={styles.dialog}
      >
        <div className={styles.header}>
          <h2 id="event-modal-title" className={styles.title}>
            {isEditing ? "Edit event" : "New event"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className={styles.closeBtn}
            aria-label="Close event dialog"
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} className={styles.form}>
          <Input
            label="Title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Study session or class"
            autoFocus
          />

          <Input
            label="Date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />

          <div className={styles.timeStack}>
            <TimeField12h
              label="Start time"
              value24={startTime}
              onChange24={(next) => {
                setStartTime(next);
                setError(null);
              }}
            />
            <TimeField12h
              label="End time"
              value24={endTime}
              onChange24={(next) => {
                setEndTime(next);
                setError(null);
              }}
            />
            <p className={styles.timeSummary}>
              {durationMinutes > 0
                ? `${formatTime12h(startTime)} – ${formatTime12h(endTime)} (${formatMinutesDuration(durationMinutes)})`
                : `${formatTime12h(startTime)} – ${formatTime12h(endTime)} (End time must be after start)`}
            </p>
          </div>

          <Input
            label="Category (optional)"
            type="text"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Biology, Math, Exam prep..."
          />

          <fieldset className={styles.colorFieldset}>
            <legend className={styles.colorLegend}>Color</legend>
            <div className={styles.colorOptions}>
              {NOTE_COLORS.map((swatch) => {
                const selected = color === swatch;
                return (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setColor(swatch)}
                    aria-pressed={selected}
                    aria-label={COLOR_NAMES[swatch]}
                    className={`${styles.colorBtn} ${styles[`swatch-${swatch}`]} ${selected ? styles.colorSelected : ""}`}
                  >
                    {selected ? "✓" : ""}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {error ? (
            <p role="alert" className={styles.errorBanner}>
              {error}
            </p>
          ) : null}

          <div className={styles.actions}>
            {isEditing && initialDraft.id && onDelete ? (
              <Button
                type="button"
                variant="flat"
                size="sm"
                className={styles.deleteBtn}
                onClick={() => onDelete(initialDraft.id!)}
              >
                Delete
              </Button>
            ) : (
              <span />
            )}

            <div className={styles.rightActions}>
              <Button type="button" variant="secondary" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm">
                {isEditing ? "Save changes" : "Create event"}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export function eventToDraft(event: CalendarEvent): EventDraft {
  return {
    id: event.id,
    title: event.title,
    date: event.date,
    startTime: event.startTime,
    endTime: event.endTime,
    category: event.category,
    color: event.color,
  };
}
