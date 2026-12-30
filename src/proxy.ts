import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { ROUTES } from "@/lib/routes";
import { getSupabaseConfig } from "@/lib/supabaseConfig";
import type { Database } from "@/lib/supabase/database.types";

const PRIVATE_PREFIXES = [
  ROUTES.today,
  ROUTES.calendar,
  ROUTES.habits,
  ROUTES.timer,
] as const;

function isPrivateRoute(pathname: string): boolean {
  return PRIVATE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function isPublicAuthOrLanding(pathname: string): boolean {
  return (
    pathname === ROUTES.home ||
    pathname === ROUTES.login ||
    pathname === ROUTES.signup
  );
}

/** Enforces auth boundaries, refreshes Supabase cookies, and keeps signed-out visitors off private routes. */
export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const config = getSupabaseConfig();

  if (!config) {
    if (isPrivateRoute(pathname)) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = ROUTES.login;
      loginUrl.search = "";
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(config.url, config.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const redirectWithCookies = (targetPathname: string) => {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = targetPathname;
    redirectUrl.search = "";
    const redirectResponse = NextResponse.redirect(redirectUrl);
    for (const cookie of response.cookies.getAll()) {
      redirectResponse.cookies.set(cookie);
    }
    return redirectResponse;
  };

  if (!user && isPrivateRoute(pathname)) {
    return redirectWithCookies(ROUTES.login);
  }

  if (user && isPublicAuthOrLanding(pathname)) {
    return redirectWithCookies(ROUTES.today);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
