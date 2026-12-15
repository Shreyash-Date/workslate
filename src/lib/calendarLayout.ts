import { parseTimeToMinutes } from "./date";
import type { CalendarEvent } from "./types";

export const SCHEDULE_START_HOUR = 0;
export const SCHEDULE_END_HOUR = 23;
export const HOUR_ROW_HEIGHT_PX = 56;
export const SNAP_MINUTES = 15;

export interface PositionedEvent {
  event: CalendarEvent;
  topPx: number;
  heightPx: number;
  columnIndex: number;
  totalColumns: number;
}

/**
 * Computes vertical pixel coordinates and side-by-side lanes for overlapping
 * events within a single day's hourly schedule.
 */
export function layoutDayEvents(events: CalendarEvent[]): PositionedEvent[] {
  const scheduleStartMin = SCHEDULE_START_HOUR * 60;
  const scheduleEndMin = (SCHEDULE_END_HOUR + 1) * 60;

  const sorted = [...events].sort((a, b) => {
    const diff = parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime);
    if (diff !== 0) return diff;
    return parseTimeToMinutes(a.endTime) - parseTimeToMinutes(b.endTime);
  });

  type WorkingItem = {
    event: CalendarEvent;
    startMin: number;
    endMin: number;
    columnIndex: number;
    clusterId: number;
  };

  const items: WorkingItem[] = [];
  let active: WorkingItem[] = [];
  let currentClusterId = 0;

  for (const event of sorted) {
    const rawStart = parseTimeToMinutes(event.startTime);
    const rawEnd = parseTimeToMinutes(event.endTime);
    const startMin = Math.max(scheduleStartMin, Math.min(rawStart, scheduleEndMin - 15));
    const endMin = Math.min(scheduleEndMin, Math.max(rawEnd, startMin + 15));

    active = active.filter((item) => item.endMin > startMin);
    if (active.length === 0) {
      currentClusterId += 1;
    }

    const usedCols = new Set(active.map((a) => a.columnIndex));
    let columnIndex = 0;
    while (usedCols.has(columnIndex)) {
      columnIndex += 1;
    }

    const nextItem: WorkingItem = {
      event,
      startMin,
      endMin,
      columnIndex,
      clusterId: currentClusterId,
    };
    active.push(nextItem);
    items.push(nextItem);
  }

  const clusterMaxCol = new Map<number, number>();
  for (const item of items) {
    const prevMax = clusterMaxCol.get(item.clusterId) ?? 0;
    clusterMaxCol.set(item.clusterId, Math.max(prevMax, item.columnIndex + 1));
  }

  return items.map((item) => {
    const topPx = ((item.startMin - scheduleStartMin) / 60) * HOUR_ROW_HEIGHT_PX;
    const heightPx = Math.max(
      28,
      ((item.endMin - item.startMin) / 60) * HOUR_ROW_HEIGHT_PX,
    );
    return {
      event: item.event,
      topPx,
      heightPx,
      columnIndex: item.columnIndex,
      totalColumns: clusterMaxCol.get(item.clusterId) ?? 1,
    };
  });
}
