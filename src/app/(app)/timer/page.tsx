import type { Metadata } from "next";
import { FocusTimer } from "@/components/timer/FocusTimer";

export const metadata: Metadata = {
  title: "Timer",
};

export default function TimerPage() {
  return <FocusTimer />;
}
