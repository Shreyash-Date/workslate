import type { Metadata } from "next";
import Link from "next/link";
import { Button, Card, Input } from "@/components/ui";
import { ROUTES } from "@/lib/routes";
import styles from "../authActions.module.css";

export const metadata: Metadata = {
  title: "Log in",
};

export default function LoginPage() {
  return (
    <Card variant="white" shadow="lg" padding="lg" className={styles.authCard}>
      <h1 className={styles.heading}>Log in</h1>
      <p className={styles.note}>
        Phase 1 placeholder layout. Authentication will be connected in Phase 2/3.
      </p>

      <div className={styles.stack}>
        <Button variant="flat" fullWidth disabled>
          Continue with Google
        </Button>

        <span className={styles.dividerLabel}>OR EMAIL</span>

        <Input
          label="Email"
          type="email"
          placeholder="you@example.com"
          disabled
        />
        <Input
          label="Password"
          type="password"
          placeholder="Enter password"
          disabled
        />

        <Button variant="primary" fullWidth disabled>
          Log in
        </Button>
      </div>

      <p className={styles.switchRow}>
        New here?{" "}
        <Link href={ROUTES.signup} className={styles.switchLink}>
          Sign up
        </Link>
      </p>
    </Card>
  );
}
