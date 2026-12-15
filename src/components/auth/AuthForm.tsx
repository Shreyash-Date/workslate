"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button, Card, Input } from "@/components/ui";
import { ROUTES } from "@/lib/routes";
import {
  REQUIRED_SUPABASE_ENV_VARS,
  isSupabaseConfigured,
} from "@/lib/supabaseConfig";
import styles from "./AuthForm.module.css";

interface AuthFormProps {
  mode: "login" | "signup";
}

type AuthStatus =
  | { kind: "idle" }
  | { kind: "loading"; message: string }
  | { kind: "error"; message: string }
  | { kind: "success"; message: string };

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Reusable Log in / Sign up form with validation and honest provider status states. */
export function AuthForm({ mode }: AuthFormProps) {
  const isSignup = mode === "signup";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<AuthStatus>({ kind: "idle" });

  const envList = REQUIRED_SUPABASE_ENV_VARS.join(" and ");

  const runAuthCheck = (loadingMessage: string) => {
    setStatus({ kind: "loading", message: loadingMessage });

    window.setTimeout(() => {
      if (!isSupabaseConfigured()) {
        setStatus({
          kind: "error",
          message: `Supabase Auth is not configured yet (missing ${envList}). Local mode remains available on Today, Calendar, and Timer.`,
        });
        return;
      }

      setStatus({
        kind: "error",
        message: "Supabase Auth client is not wired yet.",
      });
    }, 250);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (isSignup && !trimmedName) {
      setStatus({ kind: "error", message: "Please enter your name." });
      return;
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setStatus({ kind: "error", message: "Please enter a valid email address." });
      return;
    }
    if (password.length < 6) {
      setStatus({
        kind: "error",
        message: "Password must be at least 6 characters.",
      });
      return;
    }

    runAuthCheck(isSignup ? "Creating account..." : "Signing in...");
  };

  const handleGoogleContinue = () => {
    runAuthCheck("Connecting to Google sign-in...");
  };

  const isLoading = status.kind === "loading";

  return (
    <Card variant="white" shadow="lg" padding="lg" className={styles.card}>
      <h1 className={styles.heading}>{isSignup ? "Sign up" : "Log in"}</h1>

      <div className={styles.googleSection}>
        <Button
          type="button"
          variant="flat"
          fullWidth
          onClick={handleGoogleContinue}
          aria-busy={isLoading}
        >
          Continue with Google
        </Button>
        <p className={styles.googleScopeNote}>
          Account authentication only — never requests Google Calendar access.
        </p>
      </div>

      <p className={styles.divider}>OR EMAIL</p>

      <form onSubmit={handleSubmit} noValidate className={styles.form}>
        {isSignup ? (
          <Input
            label="Name"
            name="name"
            type="text"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
          />
        ) : null}

        <Input
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
        />

        <Input
          label="Password"
          name="password"
          type="password"
          autoComplete={isSignup ? "new-password" : "current-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={isSignup ? "Create a password" : "Enter password"}
        />

        <Button type="submit" variant="primary" fullWidth aria-busy={isLoading}>
          {isLoading
            ? isSignup
              ? "Creating account..."
              : "Logging in..."
            : isSignup
              ? "Sign up"
              : "Log in"}
        </Button>
      </form>

      {status.kind !== "idle" ? (
        <div
          role={status.kind === "error" ? "alert" : "status"}
          aria-live="polite"
          className={`${styles.statusBanner} ${styles[`status-${status.kind}`]}`}
        >
          <p>{status.message}</p>
          {!isSupabaseConfigured() && status.kind === "error" ? (
            <Link href={ROUTES.today} className={styles.demoLink}>
              Continue in local mode →
            </Link>
          ) : null}
        </div>
      ) : null}

      <p className={styles.switchRow}>
        {isSignup ? "Already have an account?" : "New here?"}{" "}
        <Link
          href={isSignup ? ROUTES.login : ROUTES.signup}
          className={styles.switchLink}
        >
          {isSignup ? "Log in" : "Sign up"}
        </Link>
      </p>
    </Card>
  );
}
