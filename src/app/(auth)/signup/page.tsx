import type { Metadata } from "next";
import Link from "next/link";
import { Button, Card, Input } from "@/components/ui";
import { ROUTES } from "@/lib/routes";
import styles from "../authActions.module.css";

export const metadata: Metadata = {
  title: "Sign up",
};

export default function SignupPage() {
  return (
    <Card variant="white" shadow="lg" padding="lg" className={styles.authCard}>
      <h1 className={styles.heading}>Sign up</h1>
      <p className={styles.note}>
        Phase 1 placeholder layout. Authentication will be connected in Phase 2/3.
      </p>

      <div className={styles.stack}>
        <Button variant="flat" fullWidth disabled>
          Continue with Google
        </Button>

        <span className={styles.dividerLabel}>OR EMAIL</span>

        <Input
          label="Name"
          type="text"
          placeholder="Your name"
          disabled
        />
        <Input
          label="Email"
          type="email"
          placeholder="you@example.com"
          disabled
        />
        <Input
          label="Password"
          type="password"
          placeholder="Create a password"
          disabled
        />

        <Button variant="primary" fullWidth disabled>
          Sign up
        </Button>
      </div>

      <p className={styles.switchRow}>
        Already have an account?{" "}
        <Link href={ROUTES.login} className={styles.switchLink}>
          Log in
        </Link>
      </p>
    </Card>
  );
}
