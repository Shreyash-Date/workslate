import type { Metadata } from "next";
import { HabitsBoard } from "@/components/habits/HabitsBoard";

// Auth-gated route: the parent layout and AppShell intentionally withhold
// children until the user's session is verified.
export const instant = false;

export const metadata: Metadata = {
  title: "Habits",
};

export default function HabitsPage() {
  return <HabitsBoard />;
}
