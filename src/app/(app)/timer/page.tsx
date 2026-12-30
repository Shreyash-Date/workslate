import type { Metadata } from "next";
import { FocusTimer } from "@/components/timer/FocusTimer";

// Auth-gated route: the parent layout and AppShell intentionally withhold
// children until the user's session is verified.
export const instant = false;

export const metadata: Metadata = {
  title: "Timer",
};

export default function TimerPage() {
  return <FocusTimer />;
}
