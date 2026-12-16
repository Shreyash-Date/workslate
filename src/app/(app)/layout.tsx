import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { ROUTES } from "@/lib/routes";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function AuthenticatedAppGate({ children }: { children: ReactNode }) {
  // Auth checks depend on request cookies and Supabase may read the current
  // time while validating token expiry. Keep this work out of the prerender.
  await connection();

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    redirect(ROUTES.login);
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    redirect(ROUTES.login);
  }

  return <AppShell>{children}</AppShell>;
}

export default function AppGroupLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div
          style={{
            minHeight: "100vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontWeight: 700,
          }}
        >
          Verifying session...
        </div>
      }
    >
      <AuthenticatedAppGate>{children}</AuthenticatedAppGate>
    </Suspense>
  );
}
