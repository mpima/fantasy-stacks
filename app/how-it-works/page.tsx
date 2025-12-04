import { ArrowRight, LineChart, ShieldCheck, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import {
  commissionerPlaybook,
  faqEntries,
  featureHighlights,
  howItWorksSteps,
} from "@/lib/marketing";

const featureIconMap = {
  Sparkles,
  LineChart,
  ShieldCheck,
} as const;

export default function HowItWorksPage() {
  return (
    <div className="page-container page-stack">
      <PageHeader
        title="How FantasyStacks works"
        subtitle="A single design system powers every league workflow—from onboarding to live matchups."
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <Button size="md" className="px-6" href="/leagues/new" trailingIcon={<ArrowRight className="h-4 w-4" />}>
              Create a league
            </Button>
            <Button size="md" intent="secondary" className="px-6" href="/leagues/demo">
              View demo league
            </Button>
          </div>
        }
      />

      <PageSection eyebrow="Flow" title="From signup to showdown" description="Each phase happens inside the same calm shell.">
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
          {howItWorksSteps.map((step) => (
            <Card key={step.step} className="h-full space-y-4 p-6">
              <span className="text-sm font-semibold text-muted-foreground">{step.step}</span>
              <h3 className="text-xl font-semibold text-foreground">{step.title}</h3>
              <p className="text-sm text-muted-foreground">{step.copy}</p>
            </Card>
          ))}
        </div>
      </PageSection>

      <PageSection
        eyebrow="Playbook"
        title="Commissioner essentials"
        description="Use these quick wins to make the most of the current alpha build."
      >
        <div className="grid gap-6 lg:grid-cols-3">
          {commissionerPlaybook.map((play) => (
            <Card key={play.title} className="space-y-3 p-6">
              <h3 className="text-lg font-semibold text-foreground">{play.title}</h3>
              <p className="text-sm text-muted-foreground">{play.detail}</p>
            </Card>
          ))}
        </div>
      </PageSection>

      <PageSection
        eyebrow="Highlights"
        title="Deliberate surfaces"
        description="Every module pulls from the same primitives so the experience feels premium across the board."
      >
        <div className="grid gap-6 lg:grid-cols-3">
          {featureHighlights.map((feature) => {
            const Icon = featureIconMap[feature.icon];
            return (
              <Card key={feature.title} className="h-full space-y-4 p-6">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-soft bg-surface-soft">
                  <Icon className="h-5 w-5 text-accent" />
                </span>
                <h3 className="text-lg font-semibold text-foreground">{feature.title}</h3>
                <p className="text-sm text-muted-foreground">{feature.copy}</p>
              </Card>
            );
          })}
        </div>
      </PageSection>

      <PageSection eyebrow="Questions" title="FAQ" description="The alpha has limits today, but here’s what’s planned next.">
        <div className="grid gap-6 lg:grid-cols-2">
          {faqEntries.map((entry) => (
            <Card key={entry.question} className="space-y-3 p-6">
              <h3 className="text-base font-semibold text-foreground">{entry.question}</h3>
              <p className="text-sm text-muted-foreground">{entry.answer}</p>
            </Card>
          ))}
        </div>
      </PageSection>
    </div>
  );
}
