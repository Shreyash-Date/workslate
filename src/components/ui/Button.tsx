import Link, { type LinkProps } from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import styles from "./Button.module.css";

export type ButtonVariant = "primary" | "secondary" | "yellow" | "blue" | "flat";
export type ButtonSize = "sm" | "md" | "icon";

interface ButtonStyleOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  active?: boolean;
  className?: string;
}

/** Shared class-name builder so button and link controls render identically. */
export function getButtonClassName({
  variant = "primary",
  size = "md",
  fullWidth = false,
  active = false,
  className = "",
}: ButtonStyleOptions): string {
  return [
    styles.button,
    styles[variant],
    styles[size],
    fullWidth ? styles.fullWidth : "",
    active ? styles.active : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  active?: boolean;
  children: ReactNode;
}

/** Reusable neubrutalist button with default, hover, pressed, and focus states. */
export function Button({
  variant = "primary",
  size = "md",
  fullWidth = false,
  active = false,
  type = "button",
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={getButtonClassName({ variant, size, fullWidth, active, className })}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface LinkButtonProps
  extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">,
    LinkProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  active?: boolean;
  children: ReactNode;
}

/** Link styled as a WorkSlate button for route navigation. */
export function LinkButton({
  variant = "secondary",
  size = "md",
  fullWidth = false,
  active = false,
  className,
  children,
  ...rest
}: LinkButtonProps) {
  return (
    <Link
      className={getButtonClassName({ variant, size, fullWidth, active, className })}
      {...rest}
    >
      {children}
    </Link>
  );
}
