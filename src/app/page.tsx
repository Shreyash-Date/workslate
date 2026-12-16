import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/LandingPage";

export const metadata: Metadata = {
  title: "WorkSlate — Your space to begin",
  description: "WorkSlate study planner. Log in or sign up to access your workspace.",
};

export default function HomePage() {
  return <LandingPage />;
}
