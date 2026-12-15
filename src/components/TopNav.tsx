"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button, LinkButton } from "@/components/ui";
import { PRIMARY_NAV_ITEMS, ROUTES } from "@/lib/routes";
import styles from "./TopNav.module.css";

/** Shared WorkSlate top navigation with signed-in profile control and signed-out auth actions. */
export function TopNav() {
  const pathname = usePathname();
  const { user, displayName, status, authError, signOut, clearAuthError } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);

  const isRouteActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  useEffect(() => {
    if (!menuOpen) return;

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };

    window.addEventListener("keydown", handleKey);
    window.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("mousedown", handleClickOutside);
    };
  }, [menuOpen]);

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await signOut();
      setMenuOpen(false);
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <nav aria-label="Primary" className={styles.navGroup}>
          {PRIMARY_NAV_ITEMS.map((item) => {
            const active = isRouteActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`${styles.navTab} ${active ? styles.navTabActive : ""}`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className={styles.accountGroup}>
          {status === "loading" ? (
            <span className={styles.loadingPill} aria-live="polite">
              Account...
            </span>
          ) : status === "authenticated" && user ? (
            <div className={styles.profileMenuWrap} ref={menuWrapRef}>
              <button
                type="button"
                className={styles.profileControl}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label={`Account menu for ${displayName ?? "user"}`}
                onClick={() => setMenuOpen((prev) => !prev)}
              >
                <span className={styles.profileName}>{displayName}</span>
                <span aria-hidden="true" className={styles.caret}>
                  {menuOpen ? "▲" : "▼"}
                </span>
              </button>

              {menuOpen ? (
                <div role="menu" className={styles.profileDropdown}>
                  <p className={styles.profileEmail}>{user.email}</p>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    fullWidth
                    disabled={signingOut}
                    onClick={handleLogout}
                  >
                    {signingOut ? "Logging out..." : "Log out"}
                  </Button>
                </div>
              ) : null}
            </div>
          ) : (
            <>
              <LinkButton
                href={ROUTES.login}
                variant="flat"
                size="sm"
                active={isRouteActive(ROUTES.login)}
                aria-current={isRouteActive(ROUTES.login) ? "page" : undefined}
                className={styles.accountButton}
              >
                Log in
              </LinkButton>
              <LinkButton
                href={ROUTES.signup}
                variant="primary"
                size="sm"
                aria-current={isRouteActive(ROUTES.signup) ? "page" : undefined}
                className={styles.accountButton}
              >
                Sign up
              </LinkButton>
            </>
          )}
        </div>
      </div>

      {authError ? (
        <div role="alert" className={styles.sessionBanner}>
          <span>{authError}</span>
          <div className={styles.sessionBannerActions}>
            <Link href={ROUTES.login} className={styles.sessionLoginLink}>
              Log in
            </Link>
            <button
              type="button"
              onClick={clearAuthError}
              aria-label="Dismiss session notice"
              className={styles.dismissBtn}
            >
              ×
            </button>
          </div>
        </div>
      ) : null}
    </header>
  );
}
