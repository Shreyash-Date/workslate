import type { ReactNode } from "react";
import { Card, type CardVariant } from "@/components/ui";
import styles from "./PlaceholderSection.module.css";

interface PlaceholderSectionProps {
  badge: string;
  title: string;
  description: string;
  accent?: CardVariant;
  children?: ReactNode;
}

/** Phase 1 placeholder section built on the reusable WorkSlate Card primitive. */
export function PlaceholderSection({
  badge,
  title,
  description,
  accent = "yellow",
  children,
}: PlaceholderSectionProps) {
  return (
    <Card variant="white" shadow="lg" padding="lg" className={styles.card}>
      <span className={`${styles.badge} ${styles[accent]}`}>{badge}</span>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.description}>{description}</p>
      {children ? <div className={styles.body}>{children}</div> : null}
    </Card>
  );
}
