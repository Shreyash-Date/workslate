import { NextResponse, type NextRequest } from "next/server";
import { ROUTES } from "@/lib/routes";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function sanitizeNextPath(rawNext: string | null): string {
  if (!rawNext || !rawNext.startsWith("/") || rawNext.startsWith("//")) {
    return ROUTES.today;
  }
  return rawNext;
}

/** Handles PKCE code exchange for Google OAuth and email confirmation redirects. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const nextPath = sanitizeNextPath(searchParams.get("next"));
  const oauthError = searchParams.get("error_description") || searchParams.get("error");

  if (oauthError) {
    const loginUrl = new URL(ROUTES.login, origin);
    loginUrl.searchParams.set("error", oauthError);
    return NextResponse.redirect(loginUrl);
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    const loginUrl = new URL(ROUTES.login, origin);
    loginUrl.searchParams.set("error", "Supabase is not configured.");
    return NextResponse.redirect(loginUrl);
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(nextPath, origin));
    }

    const loginUrl = new URL(ROUTES.login, origin);
    loginUrl.searchParams.set("error", error.message);
    return NextResponse.redirect(loginUrl);
  }

  const loginUrl = new URL(ROUTES.login, origin);
  loginUrl.searchParams.set("error", "Missing authentication code.");
  return NextResponse.redirect(loginUrl);
}
