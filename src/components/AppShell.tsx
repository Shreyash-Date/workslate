import type { ReactNode } from "react";
import { TopNav } from "./TopNav";
import styles from "./AppShell.module.css";

interface AppShellProps {
  children: ReactNode;
  centered?: boolean;
}

/** Shared application shell containing the top navigation and main content container. */
export function AppShell({ children, centered = false }: AppShellProps) {
  return (
    <div className={styles.shell}>
      <TopNav />
      <main
        id="main-content"
        className={`${styles.main} ${centered ? styles.centered : ""}`}
      >
        {children}
      </main>
    </div>
  );
}
