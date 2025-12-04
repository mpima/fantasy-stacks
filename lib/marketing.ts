export const heroBullets = ["Live scoring", "Private leagues", "Weekly matchups"] as const;

export type HowItWorksStep = {
  step: string;
  title: string;
  copy: string;
};

export const howItWorksSteps: HowItWorksStep[] = [
  {
    step: "01",
    title: "Create or join a league",
    copy: "Spin up a private market league with friends or join a curated public circuit.",
  },
  {
    step: "02",
    title: "Draft your portfolio",
    copy: "Run a calm, snake-style draft with timers, queues, and commissioner controls.",
  },
  {
    step: "03",
    title: "Compete every week",
    copy: "Weekly matchups track live market performance with projections and insights.",
  },
  {
    step: "04",
    title: "Chase the title",
    copy: "Climb standings, manage waivers, and close the season with playoff energy.",
  },
];

type FeatureIcon = "Sparkles" | "LineChart" | "ShieldCheck";

export type FeatureHighlight = {
  icon: FeatureIcon;
  title: string;
  copy: string;
};

export const featureHighlights: FeatureHighlight[] = [
  {
    icon: "Sparkles",
    title: "Live Draft Room",
    copy: "Immersive snake drafts with pick timers, queues, and commissioner controls.",
  },
  {
    icon: "LineChart",
    title: "Performance Insights",
    copy: "Track volatility, sector exposure, and week-over-week trends in one calm dashboard.",
  },
  {
    icon: "ShieldCheck",
    title: "Seamless Onboarding",
    copy: "Guest mode, quick invites, and delightful flows keep everyone synced from day one.",
  },
];

export type CommissionerPlay = {
  title: string;
  detail: string;
};

export const commissionerPlaybook: CommissionerPlay[] = [
  {
    title: "Set the vibe",
    detail: "Pick a theme, season length, and scoring format—everything updates consistently across the UI.",
  },
  {
    title: "Draft without friction",
    detail: "Use the live draft room to keep everyone on the same clock. Queues, timers, and summaries are baked in.",
  },
  {
    title: "Share live matchups",
    detail: "Surface weekly pairings and projections so your league can follow along without spreadsheets.",
  },
];

export type FAQEntry = {
  question: string;
  answer: string;
};

export const faqEntries: FAQEntry[] = [
  {
    question: "Is FantasyStacks multiplayer-ready?",
    answer:
      "Today’s build is a polished prototype with sample data. Drafts, leagues, and matchups run locally until the hosted backend ships.",
  },
  {
    question: "Do I need an API key?",
    answer:
      "Add a Finnhub API key to your .env.local file for live quotes. Without it, the UI falls back to curated static data.",
  },
  {
    question: "Can I invite friends?",
    answer:
      "Guest access lets you explore the flows now. Account creation, invites, and shared persistence are on the immediate roadmap.",
  },
];
