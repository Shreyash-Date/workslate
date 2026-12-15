import type { HTMLAttributes, ReactNode } from "react";
import styles from "./Card.module.css";

export type CardVariant = "white" | "cream" | "yellow" | "red" | "blue" | "green";
export type CardShadow = "none" | "md" | "lg";
export type CardPadding = "sm" | "md" | "lg";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  shadow?: CardShadow;
  padding?: CardPadding;
  children: ReactNode;
}

/** Reusable neubrutalist surface card with 3px black border and optional hard shadow. */
export function Card({
  variant = "white",
  shadow = "lg",
  padding = "lg",
  className = "",
  children,
  ...rest
}: CardProps) {
  const classes = [
    styles.card,
    styles[variant],
    styles[`shadow-${shadow}`],
    styles[`pad-${padding}`],
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classes} {...rest}>
      {children}
    </div>
  );
}
