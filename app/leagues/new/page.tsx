import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import { CreateLeagueForm } from "@/components/leagues/create-league-form";

export default function NewLeaguePage() {
  return (
    <div className="page-container page-stack">
      <PageHeader
        title="Create a new league"
        subtitle="Drop in a name, format, and commissioner details—we'll keep it stored locally until backend sync arrives."
      />
      <PageSection>
        <CreateLeagueForm />
      </PageSection>
    </div>
  );
}
