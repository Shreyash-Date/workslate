"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { PublicHeader } from "@/components/PublicHeader";
import { ROUTES } from "@/lib/routes";
import styles from "./LandingPage.module.css";

/** Single-screen public landing page for signed-out WorkSlate visitors. */
export function LandingPage() {
  const router = useRouter();
  const { user, status } = useAuth();

  useEffect(() => {
    if (status === "authenticated" && user) {
      router.replace(ROUTES.today);
    }
  }, [status, user, router]);

  return (
    <div className={styles.viewport}>
      <div className={styles.outerFrame}>
        <div className={styles.innerFrame}>
          <PublicHeader />

          <main id="main-content" className={styles.hero}>
            <div className={styles.slateCard}>
              <div className={styles.tapeTab} aria-hidden="true" />

              <div className={styles.emblemWrap} aria-hidden="true">
                <div className={styles.circle}>
                  <svg
                    width="64"
                    height="64"
                    viewBox="0 0 64 64"
                    fill="none"
                    focusable="false"
                  >
                    <line
                      x1="32"
                      y1="8"
                      x2="32"
                      y2="56"
                      stroke="#000000"
                      strokeWidth="3.2"
                    />
                    <line
                      x1="8"
                      y1="32"
                      x2="56"
                      y2="32"
                      stroke="#000000"
                      strokeWidth="3.2"
                    />
                    <line
                      x1="15"
                      y1="15"
                      x2="49"
                      y2="49"
                      stroke="#000000"
                      strokeWidth="3.2"
                    />
                    <line
                      x1="49"
                      y1="15"
                      x2="15"
                      y2="49"
                      stroke="#000000"
                      strokeWidth="3.2"
                    />
                  </svg>
                </div>

                <span className={styles.plusBadge}>+</span>
              </div>

              <p className={styles.cardEyebrow}>A FRESH START, EVERY DAY</p>
            </div>

            <h1 className={styles.headline}>Your space to begin.</h1>
          </main>

          <div className={styles.cornerRow} aria-hidden="true">
            <span className={styles.cornerBlue} />
            <span className={styles.cornerYellow} />
          </div>
        </div>
      </div>
    </div>
  );
}
