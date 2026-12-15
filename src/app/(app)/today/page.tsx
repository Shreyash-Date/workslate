import type { Metadata } from "next";
import { PlaceholderSection } from "@/components/PlaceholderSection";
import { LinkButton } from "@/components/ui";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = {
  title: "Today",
};

export default function TodayPage() {
  return (
    <PlaceholderSection
      badge="Phase 1 Placeholder"
      title="Today"
      description="Placeholder for the local-timezone date header and editable sticky-note task workspace."
      accent="yellow"
    >
      <div>
        <LinkButton href={ROUTES.calendar} variant="secondary" size="sm">
          Go to Calendar
        </LinkButton>
      </div>
    </PlaceholderSection>
  );
}
