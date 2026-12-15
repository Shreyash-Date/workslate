"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button, Input } from "@/components/ui";
import { NOTE_COLORS } from "@/lib/storage";
import { parseTimeToMinutes } from "@/lib/date";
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

/** Accessible dialog for creating, editing, or deleting calendar events. */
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

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const isEditing = Boolean(initialDraft.id);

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
    if (parseTimeToMinutes(endTime) <= parseTimeToMinutes(startTime)) {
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
        role="dialog"
        aria-modal="true"
        aria-labelledby="event-modal-title"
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

          <div className={styles.timeRow}>
            <Input
              label="Start time"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
            />
            <Input
              label="End time"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
            />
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
