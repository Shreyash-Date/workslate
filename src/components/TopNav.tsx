"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LinkButton } from "@/components/ui";
import { PRIMARY_NAV_ITEMS, ROUTES } from "@/lib/routes";
import styles from "./TopNav.module.css";

export interface TopNavProps {
  /** Optional profile display name shown when signed in (wired in Phase 3). */
  userLabel?: string | null;
}

/** Shared WorkSlate top navigation matching the desktop and mobile header references. */
export function TopNav({ userLabel = null }: TopNavProps) {
  const pathname = usePathname();

  const isRouteActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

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
          {userLabel ? (
            <span className={styles.profileControl}>{userLabel}</span>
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
    </header>
  );
}
