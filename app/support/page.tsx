import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";

export default function SupportPage() {
  return (
    <div className="page-container page-stack">
      <PageHeader
        title="Support & feedback"
        subtitle="Get unstuck fast—self-serve guides for setup, plus a direct line for reporting issues during the alpha."
      />

      <PageSection
        eyebrow="Setup"
        title="Troubleshooting quick hits"
        description="Most hiccups come from database connectivity or missing seeds. Run through these steps before reaching out."
      >
        <Card className="space-y-3 p-8 text-sm text-muted-foreground">
          <ol className="space-y-2 list-decimal list-inside text-foreground/80">
            <li>Ensure Postgres is running (see `docker compose up -d db`).</li>
            <li>Run `npx prisma migrate dev` and `npx prisma db seed` to populate demo data.</li>
            <li>Set `FINNHUB_API_KEY` for live quotes or let the built-in fallbacks handle pricing.</li>
          </ol>
        </Card>
      </PageSection>

      <PageSection
        eyebrow="Contact"
        title="Still need help?"
        description="Reach out with logs, steps to reproduce, and the environment you’re running on."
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
