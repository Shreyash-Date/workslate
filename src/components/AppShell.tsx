"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { ROUTES } from "@/lib/routes";
import { TimerProvider } from "@/components/timer/TimerProvider";
import { TopNav } from "./TopNav";
import styles from "./AppShell.module.css";

interface AppShellProps {
  children: ReactNode;
  centered?: boolean;
}

/** Private application shell that blocks dashboard rendering unless authenticated. */
export function AppShell({ children, centered = false }: AppShellProps) {
  const router = useRouter();
  const { user, status, isSigningOut } = useAuth();

  useEffect(() => {
    if (status === "loading" || isSigningOut) return;
    if (status !== "authenticated" || !user) {
      router.replace(ROUTES.login);
    }
  }, [status, user, isSigningOut, router]);

  if (status !== "authenticated" || !user) {
    return (
      <div className={styles.shell}>
        <main id="main-content" className={`${styles.main} ${styles.centered}`}>
          <p role="status" className={styles.authGateNotice}>
            {isSigningOut ? "Signing out..." : "Verifying session..."}
          </p>
        </main>
      </div>
    );
  }

  return (
    <TimerProvider>
      <div className={styles.shell}>
        <TopNav />
        <main
          id="main-content"
          className={`${styles.main} ${centered ? styles.centered : ""}`}
        >
          {children}
        </main>
      </div>
    </TimerProvider>
  );
}
