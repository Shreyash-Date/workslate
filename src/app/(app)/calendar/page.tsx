import type { Metadata } from "next";
import { CalendarBoard } from "@/components/calendar/CalendarBoard";

// Auth-gated route: the parent layout and AppShell intentionally withhold
// children until the user's session is verified.
export const instant = false;

export const metadata: Metadata = {
  title: "Calendar",
};

export default function CalendarPage() {
  return <CalendarBoard />;
}
