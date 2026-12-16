"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { PublicHeader } from "@/components/PublicHeader";
import { ROUTES } from "@/lib/routes";
import styles from "./authLayout.module.css";

export default function AuthLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { user, status } = useAuth();

  useEffect(() => {
    if (status === "authenticated" && user) {
      router.replace(ROUTES.today);
    }
  }, [status, user, router]);

  return (
    <div className={styles.shell}>
      <div className={styles.headerWrap}>
        <PublicHeader />
      </div>
      <main id="main-content" className={styles.main}>
        {children}
      </main>
    </div>
  );
}
