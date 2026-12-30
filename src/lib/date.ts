/** Local-timezone date and calendar grid helpers (avoids UTC day-shift bugs). */

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseLocalDateKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

export function addDays(date: Date, amount: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount);
  return next;
}

export function addMonths(date: Date, amount: number): Date {
  const targetMonth = date.getMonth() + amount;
  const firstOfTarget = new Date(date.getFullYear(), targetMonth, 1);
  const lastDay = new Date(
    firstOfTarget.getFullYear(),
    firstOfTarget.getMonth() + 1,
    0,
  ).getDate();
  return new Date(
    firstOfTarget.getFullYear(),
    firstOfTarget.getMonth(),
    Math.min(date.getDate(), lastDay),
  );
}

/** Monday-first start of week for the given local date. */
export function getStartOfWeek(date: Date): Date {
  const day = date.getDay(); // 0 = Sun, 1 = Mon, ...
  const diff = day === 0 ? -6 : 1 - day;
  return addDays(date, diff);
}

export function getWeekDays(date: Date): Date[] {
  const start = getStartOfWeek(date);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Returns 35 or 42 local Date cells for a Monday-first month grid. */
export function getMonthGridDays(date: Date): Date[] {
  const firstOfMonth = new Date(date.getFullYear(), date.getMonth(), 1);
  const lastOfMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  const gridStart = getStartOfWeek(firstOfMonth);
  const endDay = lastOfMonth.getDay();
  const trailingDays = endDay === 0 ? 0 : 7 - endDay;
  const gridEnd = addDays(lastOfMonth, trailingDays);

  const days: Date[] = [];
  let cursor = gridStart;
  while (cursor <= gridEnd) {
    days.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return days;
}

/**
 * Returns a Monday-first layout for a single month:
 * leadingEmptySlots (0 = Mon .. 6 = Sun) and Date objects for each day 1..N.
 */
export function getMonthCalendarData(year: number, monthIndex: number): {
  leadingEmptySlots: number;
  days: Date[];
  startKey: string;
  endKey: string;
} {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const jsDay = firstOfMonth.getDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const leadingEmptySlots = (jsDay + 6) % 7;
  const totalDays = new Date(year, monthIndex + 1, 0).getDate();
  const days = Array.from(
    { length: totalDays },
    (_, idx) => new Date(year, monthIndex, idx + 1),
  );
  return {
    leadingEmptySlots,
    days,
    startKey: getLocalDateKey(days[0]),
    endKey: getLocalDateKey(days[days.length - 1]),
  };
}

export function formatLocalWeekday(date: Date): string {
  return new Intl.DateTimeFormat("en-US", { weekday: "long" })
    .format(date)
    .toUpperCase();
}

export function formatLocalLongDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function formatDayHeaderBadge(date: Date): string {
  const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short" })
    .format(date)
    .toUpperCase();
  const datePart = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
  return `${weekday} · ${datePart}`;
}

export function formatWeekRangeLabel(weekDays: Date[]): string {
  const first = weekDays[0];
  const last = weekDays[weekDays.length - 1];
  const sameMonth = first.getMonth() === last.getMonth();
  const sameYear = first.getFullYear() === last.getFullYear();

  const firstMonth = new Intl.DateTimeFormat("en-US", { month: "long" }).format(first);
  const lastMonth = new Intl.DateTimeFormat("en-US", { month: "long" }).format(last);

  if (sameMonth && sameYear) {
    return `${firstMonth} ${first.getDate()} – ${last.getDate()}, ${first.getFullYear()}`;
  }
  if (sameYear) {
    return `${firstMonth} ${first.getDate()} – ${lastMonth} ${last.getDate()}, ${last.getFullYear()}`;
  }
  return `${firstMonth} ${first.getDate()}, ${first.getFullYear()} – ${lastMonth} ${last.getDate()}, ${last.getFullYear()}`;
}

export function formatMonthYearLabel(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(date);
}

export function parseTimeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTime24(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function to12hParts(time24: string): {
  hour12: number;
  minute: number;
  period: "AM" | "PM";
} {
  const [rawH, rawM] = time24.split(":").map(Number);
  const h24 = Number.isFinite(rawH) ? ((rawH % 24) + 24) % 24 : 9;
  const minute = Number.isFinite(rawM) ? Math.max(0, Math.min(59, rawM)) : 0;
  const period: "AM" | "PM" = h24 >= 12 ? "PM" : "AM";
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return { hour12, minute, period };
}

export function from12hParts(
  hour12: number,
  minute: number,
  period: "AM" | "PM",
): string {
  const normalizedHour = ((hour12 % 12) + 12) % 12;
  const h24 = period === "PM" ? normalizedHour + 12 : normalizedHour;
  return `${String(h24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function formatTime12h(time24: string): string {
  const { hour12, minute, period } = to12hParts(time24);
  return `${hour12}:${String(minute).padStart(2, "0")} ${period}`;
}

export function formatHourAxisLabel(hour24: number): string {
  const normalized = ((hour24 % 24) + 24) % 24;
  if (normalized === 0) return "12 AM";
  if (normalized < 12) return `${normalized} AM`;
  if (normalized === 12) return "12 PM";
  return `${normalized - 12} PM`;
}

export function formatMinutesDuration(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export function formatTimeFromIso(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

export function formatSessionTimeRange(
  completedAtIso: string,
  durationMinutes: number,
): string {
  const end = new Date(completedAtIso);
  if (Number.isNaN(end.getTime())) return "";
  const start = new Date(end.getTime() - durationMinutes * 60_000);
  const fmt = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return `${fmt.format(start)} – ${fmt.format(end)}`;
}

export function formatHistoryDayLabel(dateKey: string, todayKey: string): string {
  if (dateKey === todayKey) return "Today";
  const parsed = parseLocalDateKey(dateKey);
  if (Number.isNaN(parsed.getTime())) return dateKey;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
}
