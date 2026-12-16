"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LinkButton } from "@/components/ui";
import { ROUTES } from "@/lib/routes";
import styles from "./PublicHeader.module.css";

/** Public-facing header showing only the WorkSlate brand and Log in / Sign up actions. */
export function PublicHeader() {
  const pathname = usePathname();
  const isLogin = pathname === ROUTES.login;
  const isSignup = pathname === ROUTES.signup;

  return (
    <header className={styles.header}>
      <Link href={ROUTES.home} className={styles.brand} aria-label="WorkSlate home">
        <span className={styles.logoTile} aria-hidden="true">
          <span className={styles.logoDot} />
          <span className={styles.logoDot} />
          <span className={styles.logoDot} />
          <span className={styles.logoDot} />
        </span>
        <span className={styles.wordmark}>workslate</span>
      </Link>

      <nav aria-label="Account" className={styles.actions}>
        <LinkButton
          href={ROUTES.login}
          variant="flat"
          size="sm"
          active={isLogin}
          aria-current={isLogin ? "page" : undefined}
          className={styles.actionBtn}
        >
          Log in
        </LinkButton>
        <LinkButton
          href={ROUTES.signup}
          variant="primary"
          size="sm"
          aria-current={isSignup ? "page" : undefined}
          className={styles.actionBtn}
        >
          Sign up
        </LinkButton>
      </nav>
    </header>
  );
}
