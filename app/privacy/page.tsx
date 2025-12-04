import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";

export default function PrivacyPage() {
  return (
    <div className="page-container page-stack">
      <PageHeader
        title="Privacy notice"
        subtitle="We keep the alpha build lightweight—no surprise collection, no ad trackers, and clear storage boundaries."
      />

      <PageSection
        eyebrow="What we store"
        title="Data handling"
        description="FantasyStacks only keeps the data required to keep your demo leagues running. Anything else stays on your device."
      >
        <Card className="space-y-4 p-8 text-sm text-muted-foreground">
          <ul className="space-y-3">
            <li>
              <strong className="text-foreground">Guest usernames</strong> live in your browser&rsquo;s local storage. Remove them anytime
              by clearing site data.
            </li>
            <li>
              <strong className="text-foreground">Market quotes</strong> cache to a local `.data/quotes.json` file to reduce API calls.
              Delete the file to reset cached prices.
            </li>
            <li>
              <strong className="text-foreground">League data</strong> persists in your Postgres instance. Nothing is sent to third
              parties.
            </li>
          </ul>
        </Card>
      </PageSection>

      <PageSection
        eyebrow="Your control"
        title="Managing your footprint"
        description="Clear cache, rotate your database, or run in full offline mode—the UI continues to function with graceful fallbacks."
      >
        <Card className="space-y-3 p-8 text-sm text-muted-foreground">
          <p>
            Delete `.data/quotes.json` to remove cached prices, or drop/reseed the database to wipe demo records. For hosted deployments,
            update environment variables and rotate credentials regularly.
          </p>
        </Card>
      </PageSection>
    </div>
  );
}
