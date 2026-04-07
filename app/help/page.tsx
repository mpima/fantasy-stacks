import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";

export default function HelpPage() {
  return (
    <div className="page-container page-stack">
      <PageHeader
        title="Help center"
        subtitle="One place for league, draft, scoring, and troubleshooting guidance."
      />

      <PageSection
        eyebrow="League"
        title="League workflow"
        description="Use this sequence for new leagues."
      >
        <Card className="space-y-3 p-6 text-sm text-muted-foreground">
          <p>1. Create league and add at least two teams.</p>
          <p>2. Open the draft room and make picks while teams are on the clock.</p>
          <p>3. Run scoring to populate matchup results and standings.</p>
          <p>4. Review transactions and trade settlement status.</p>
        </Card>
      </PageSection>

      <PageSection
        eyebrow="Draft"
        title="Draft behavior"
        description="How picks are validated and applied."
      >
        <Card className="space-y-3 p-6 text-sm text-muted-foreground">
          <p>Snake order is computed server-side from standings.</p>
          <p>Only the on-clock team can submit a valid pick.</p>
          <p>Concurrent/stale picks return conflict responses (409) and do not mutate state.</p>
          <p>Each accepted pick updates holdings and budget atomically.</p>
        </Card>
      </PageSection>

      <PageSection
        eyebrow="Scoring"
        title="Scoring and quotes"
        description="How results are generated."
      >
        <Card className="space-y-3 p-6 text-sm text-muted-foreground">
          <p>Scoring is server-authoritative and based on team holdings market value.</p>
          <p>Quotes come from DB cache first, then Finnhub/fallback source if needed.</p>
          <p>Trust indicators show quote freshness and fallback usage.</p>
        </Card>
      </PageSection>

      <PageSection
        eyebrow="API"
        title="Common response codes"
        description="Useful for debugging app/API behavior."
      >
        <Card className="space-y-3 p-6 text-sm text-muted-foreground">
          <p>401: not authenticated.</p>
          <p>403: authenticated but forbidden for that league/team resource.</p>
          <p>404: resource does not exist.</p>
          <p>409: conflict (stale draft state, version conflict, idempotency conflict).</p>
        </Card>
      </PageSection>

      <PageSection
        eyebrow="Troubleshooting"
        title="Quick fixes"
        description="Most common local dev issues."
      >
        <Card className="space-y-3 p-6 text-sm text-muted-foreground">
          <p>Run migrations and seed before first use: `npm run db:migrate:deploy` then `npm run db:seed`.</p>
          <p>If tests fail on a Next lock, stop old dev servers and rerun tests.</p>
          <p>Use `npm run verify:release` for full local health check.</p>
        </Card>
      </PageSection>
    </div>
  );
}
