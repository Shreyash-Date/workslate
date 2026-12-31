"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Card, Input } from "@/components/ui";
import { ROUTES } from "@/lib/routes";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { REQUIRED_SUPABASE_ENV_VARS } from "@/lib/supabaseConfig";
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

const CALLBACK_ERROR_MESSAGES: Record<string, string> = {
  oauth_error: "Google sign-in could not be completed. Please try again.",
  auth_config: "Authentication is not configured yet.",
  exchange_failed: "Your sign-in link expired or is invalid. Please try again.",
  missing_code: "Missing authentication code. Please sign in again.",
};

function getCallbackErrorMessage(rawCode: string | null): string | null {
  if (!rawCode) return null;
  return (
    CALLBACK_ERROR_MESSAGES[rawCode] ??
    "Authentication could not be completed. Please try again."
  );
}

/** Reusable Log in / Sign up form wired to Supabase Email + Google Identity Auth. */
export function AuthForm({ mode }: AuthFormProps) {
  const isSignup = mode === "signup";
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackError = getCallbackErrorMessage(searchParams.get("error"));

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [status, setStatus] = useState<AuthStatus>(() =>
    callbackError ? { kind: "error", message: callbackError } : { kind: "idle" },
  );

  const envList = REQUIRED_SUPABASE_ENV_VARS.join(" and ");

  const handleSubmit = async (e: FormEvent) => {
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

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setStatus({
        kind: "error",
        message: `Supabase Auth is not configured yet (missing ${envList}).`,
      });
      return;
    }

    setStatus({
      kind: "loading",
      message: isSignup ? "Creating your account..." : "Signing you in...",
    });

    try {
      if (isSignup) {
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            data: { full_name: trimmedName },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${ROUTES.today}`,
          },
        });

        if (error) {
          setStatus({ kind: "error", message: error.message });
          return;
        }

        if (data.session) {
          setStatus({
            kind: "success",
            message: "Account created. Redirecting to Today...",
          });
          router.push(ROUTES.today);
          router.refresh();
          return;
        }

        setStatus({
          kind: "success",
          message: `Account created. Check ${trimmedEmail} to confirm your email before logging in.`,
        });
        return;
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        setStatus({ kind: "error", message: error.message });
        return;
      }

      if (data.session) {
        setStatus({
          kind: "success",
          message: "Signed in. Redirecting to Today...",
        });
        router.push(ROUTES.today);
        router.refresh();
      } else {
        setStatus({
          kind: "error",
          message: "Unable to start a session. Please verify your account and try again.",
        });
      }
    } catch {
      setStatus({
        kind: "error",
        message: "Network error while contacting Supabase Auth. Please try again.",
      });
    }
  };

  const handleGoogleContinue = async () => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setStatus({
        kind: "error",
        message: `Supabase Auth is not configured yet (missing ${envList}).`,
      });
      return;
    }

    setStatus({ kind: "loading", message: "Redirecting to Google sign-in..." });

    try {
      // Account identity only; intentionally omits Google Calendar scopes.
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${ROUTES.today}`,
        },
      });

      if (error) {
        setStatus({ kind: "error", message: error.message });
      }
    } catch {
      setStatus({
        kind: "error",
        message: "Unable to start Google sign-in. Please try again.",
      });
    }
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
          disabled={isLoading}
          onClick={handleGoogleContinue}
          aria-busy={isLoading}
          className={styles.googleButton}
        >
          <span className={styles.googleIconBox} aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" focusable="false">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.09.73-2.48 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.13H1.02v3.14C3.05 21.19 7.21 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.03 14.02c-.25-.73-.39-1.51-.39-2.32s.14-1.59.39-2.32V6.24H1.02A11.98 11.98 0 0 0 0 11.7c0 1.94.46 3.77 1.02 5.46l4.01-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.79 0 3.4.62 4.67 1.83l3.5-3.5C18.07 1.19 15.3 0 12 0 7.21 0 3.05 2.81 1.02 6.86l4.01 3.14c.98-2.94 3.73-5.25 6.97-5.25Z"
              />
            </svg>
          </span>
          <span>Continue with Google</span>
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
          type={showPassword ? "text" : "password"}
          autoComplete={isSignup ? "new-password" : "current-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={isSignup ? "Create a password" : "Enter password"}
          endAdornment={
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              title={showPassword ? "Hide password" : "Show password"}
              className={styles.passwordToggle}
            >
              {showPassword ? (
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="square"
                  strokeLinejoin="miter"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20C5 20 1 12 1 12a21.77 21.77 0 0 1 5.06-5.94" />
                  <path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-2.16 3.19" />
                  <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                  <line x1="2" y1="2" x2="22" y2="22" />
                </svg>
              ) : (
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="square"
                  strokeLinejoin="miter"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              )}
            </button>
          }
        />

        <Button
          type="submit"
          variant="primary"
          fullWidth
          disabled={isLoading}
          aria-busy={isLoading}
        >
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
