"use client";

import type { User } from "@supabase/supabase-js";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ROUTES } from "@/lib/routes";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabaseConfig";

export type AuthStatus =
  | "loading"
  | "authenticated"
  | "unauthenticated"
  | "unconfigured";

interface AuthContextValue {
  user: User | null;
  displayName: string | null;
  status: AuthStatus;
  isSigningOut: boolean;
  sessionEpoch: number;
  authError: string | null;
  signOut: () => Promise<void>;
  clearAuthError: () => void;
  handleSessionExpired: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function deriveDisplayName(user: User | null): string | null {
  if (!user) return null;
  const metaName =
    (typeof user.user_metadata?.full_name === "string" &&
      user.user_metadata.full_name.trim()) ||
    (typeof user.user_metadata?.name === "string" &&
      user.user_metadata.name.trim());
  if (metaName) return metaName;
  if (user.email) return user.email.split("@")[0] || user.email;
  return "Account";
}

/** Provides reactive Supabase auth state across navigation and feature workspaces. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>(() =>
    isSupabaseConfigured() ? "loading" : "unconfigured",
  );
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const [authError, setAuthError] = useState<string | null>(null);

  const wasAuthenticatedRef = useRef(false);
  const manualSignOutRef = useRef(false);

  // Clear signing-out state once navigation reaches a public route.
  useEffect(() => {
    const onPublicRoute =
      pathname === ROUTES.home ||
      pathname === ROUTES.login ||
      pathname === ROUTES.signup;
    if (!onPublicRoute) return;
    const timeoutId = window.setTimeout(() => {
      setIsSigningOut(false);
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [pathname]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    let cancelled = false;

    supabase.auth
      .getUser()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          wasAuthenticatedRef.current = false;
          setUser(null);
          setStatus("unauthenticated");
          return;
        }
        const nextUser = data.user ?? null;
        wasAuthenticatedRef.current = Boolean(nextUser);
        setUser(nextUser);
        setStatus(nextUser ? "authenticated" : "unauthenticated");
      })
      .catch(() => {
        if (cancelled) return;
        wasAuthenticatedRef.current = false;
        setUser(null);
        setStatus("unauthenticated");
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;

      if (event === "SIGNED_OUT") {
        const unexpected =
          wasAuthenticatedRef.current && !manualSignOutRef.current;
        wasAuthenticatedRef.current = false;
        manualSignOutRef.current = false;
        setUser(null);
        setStatus("unauthenticated");
        setSessionEpoch((n) => n + 1);
        if (unexpected) {
          setAuthError("Your session expired. Please log in again to continue.");
        }
        return;
      }

      if (session?.user) {
        wasAuthenticatedRef.current = true;
        setIsSigningOut(false);
        setUser(session.user);
        setStatus("authenticated");
        setAuthError(null);
        if (event === "SIGNED_IN") {
          setSessionEpoch((n) => n + 1);
        }
      } else {
        wasAuthenticatedRef.current = false;
        setUser(null);
        setStatus("unauthenticated");
      }
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  const signOut = useCallback(async () => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    manualSignOutRef.current = true;
    setIsSigningOut(true);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        manualSignOutRef.current = false;
        setIsSigningOut(false);
        setAuthError(error.message);
        return;
      }

      wasAuthenticatedRef.current = false;
      setUser(null);
      setStatus("unauthenticated");
      setSessionEpoch((n) => n + 1);
      setAuthError(null);
      router.replace(ROUTES.home);
      router.refresh();
    } catch {
      manualSignOutRef.current = false;
      setIsSigningOut(false);
      setAuthError("Unable to log out right now. Please try again.");
    }
  }, [router]);

  const handleSessionExpired = useCallback(() => {
    wasAuthenticatedRef.current = false;
    setUser(null);
    setStatus(isSupabaseConfigured() ? "unauthenticated" : "unconfigured");
    setSessionEpoch((n) => n + 1);
    setAuthError("Your session expired. Please log in again to continue.");
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        displayName: deriveDisplayName(user),
        status,
        isSigningOut,
        sessionEpoch,
        authError,
        signOut,
        clearAuthError,
        handleSessionExpired,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
