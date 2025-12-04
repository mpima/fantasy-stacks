import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";

export default function TermsPage() {
  return (
    <div className="page-container page-stack">
      <PageHeader
        title="Terms of use"
        subtitle="FantasyStacks is an alpha prototype. Keep production decisions out of this environment and expect rapid iteration."
      />

      <PageSection
        eyebrow="Ground rules"
        title="Usage expectations"
        description="Use the app for evaluation and demos only. We don’t guarantee uptime, accuracy of market data, or long-term persistence."
      >
        <Card className="space-y-3 p-8 text-sm text-muted-foreground">
          <ul className="space-y-2">
            <li>Do not store sensitive production data in the demo database.</li>
            <li>Market data may be delayed or replaced with curated sample quotes.</li>
            <li>APIs and UI surfaces can change without notice while in alpha.</li>
          </ul>
        </Card>
      </PageSection>

      <PageSection
        eyebrow="Liability"
        title="Disclaimer"
        description="The experience is provided as-is without warranties. By using the alpha, you agree to operate it at your own risk."
      >
        <Card className="space-y-3 p-8 text-sm text-muted-foreground">
          <p>
            We are not responsible for financial decisions made using demo data. When deploying privately, ensure you comply with local
            regulations and secure your own infrastructure.
          </p>
        </Card>
      </PageSection>
    </div>
  );
}
