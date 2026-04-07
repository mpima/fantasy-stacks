import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";

export default function SupportPage() {
  return (
    <div className="page-container page-stack">
      <PageHeader
        title="Support & feedback"
        subtitle="Technical help and issue reporting."
        actions={
          <Button intent="secondary" href="/help">
            Open help center
          </Button>
        }
      />

      <PageSection
        eyebrow="Contact"
        title="Still need help?"
        description="Reach out with logs, request IDs, steps to reproduce, and your environment."
      >
        <Card className="space-y-3 p-8 text-sm text-muted-foreground">
          <p>
            Email <a className="text-accent hover:text-accent/80" href="mailto:support@fantasystacks.app">support@fantasystacks.app</a>{" "}
            for assistance. Include console errors and screenshots so we can resolve issues quickly.
          </p>
        </Card>
      </PageSection>
    </div>
  );
}
