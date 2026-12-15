import type { Metadata } from "next";
import { PlaceholderSection } from "@/components/PlaceholderSection";
import { LinkButton } from "@/components/ui";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = {
  title: "Calendar",
};

export default function CalendarPage() {
  return (
    <PlaceholderSection
      badge="Phase 1 Placeholder"
      title="Calendar"
      description="Placeholder for Day, Week, and Month views with an hourly schedule and event management."
      accent="blue"
    >
      <div>
        <LinkButton href={ROUTES.timer} variant="secondary" size="sm">
          Go to Timer
        </LinkButton>
      </div>
    </PlaceholderSection>
  );
}
