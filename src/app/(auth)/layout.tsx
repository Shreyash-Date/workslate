import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <AppShell centered>{children}</AppShell>;
}
