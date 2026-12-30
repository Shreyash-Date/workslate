import type { Metadata } from "next";
import { TodayBoard } from "@/components/today/TodayBoard";

// Auth-gated route: the parent layout and AppShell intentionally withhold
// children until the user's session is verified.
export const instant = false;

export const metadata: Metadata = {
  title: "Today",
};

export default function TodayPage() {
  return <TodayBoard />;
}
