import { NextResponse, type NextRequest } from "next/server";
import { ROUTES } from "@/lib/routes";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function sanitizeNextPath(rawNext: string | null, origin: string): string {
  if (
    !rawNext ||
    !rawNext.startsWith("/") ||
    rawNext.startsWith("//") ||
    rawNext.includes("\\")
  ) {
    return ROUTES.today;
  }
  try {
    const resolved = new URL(rawNext, origin);
    if (resolved.origin !== origin) {
      return ROUTES.today;
    }
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return ROUTES.today;
  }
}

/** Handles PKCE code exchange for Google OAuth and email confirmation redirects. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const nextPath = sanitizeNextPath(searchParams.get("next"), origin);
  const oauthError = searchParams.get("error_description") || searchParams.get("error");

  if (oauthError) {
    const loginUrl = new URL(ROUTES.login, origin);
    loginUrl.searchParams.set("error", "oauth_error");
    return NextResponse.redirect(loginUrl);
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    const loginUrl = new URL(ROUTES.login, origin);
    loginUrl.searchParams.set("error", "auth_config");
    return NextResponse.redirect(loginUrl);
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(nextPath, origin));
    }

    const loginUrl = new URL(ROUTES.login, origin);
    loginUrl.searchParams.set("error", "exchange_failed");
    return NextResponse.redirect(loginUrl);
  }

  const loginUrl = new URL(ROUTES.login, origin);
  loginUrl.searchParams.set("error", "missing_code");
  return NextResponse.redirect(loginUrl);
}
