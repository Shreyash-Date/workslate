import type { Metadata } from "next";
import { PlaceholderSection } from "@/components/PlaceholderSection";
import { LinkButton } from "@/components/ui";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = {
  title: "Timer",
};

export default function TimerPage() {
  return (
    <PlaceholderSection
      badge="Phase 1 Placeholder"
      title="Timer"
      description="Placeholder for the 25-minute default focus timer, Break mode, session controls, and daily/weekly summaries."
      accent="green"
    >
      <div>
        <LinkButton href={ROUTES.today} variant="secondary" size="sm">
          Back to Today
        </LinkButton>
      </div>
    </PlaceholderSection>
  );
}
