import type { Metadata } from "next";
import { TodayBoard } from "@/components/today/TodayBoard";

export const metadata: Metadata = {
  title: "Today",
};

export default function TodayPage() {
  return <TodayBoard />;
}
