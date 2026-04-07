import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import { CreateLeagueForm } from "@/components/leagues/create-league-form";

export default function NewLeaguePage() {
  return (
    <div className="page-container page-stack">
      <PageHeader
        title="Create a new league"
        subtitle="Choose a starter template or define custom settings, then continue into onboarding."
      />
      <PageSection>
        <CreateLeagueForm />
      </PageSection>
    </div>
  );
}
