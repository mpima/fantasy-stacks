import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppHeader } from "@/components/app-header";
import { AppFooter } from "@/components/app-footer";
import { ToastProvider } from "@/components/ui/toast";
import { ScrollProgress } from "@/components/ui/scroll-progress";
import { RouteTransition } from "@/components/ui/route-transition";
import { CommandPalette } from "@/components/ui/command-palette";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://fantasystacks.app";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "FantasyStacks",
    template: "%s · FantasyStacks",
  },
  description: "Premium fantasy investing built for head-to-head stock matchups.",
  keywords: ["fantasy sports", "stock market", "leagues", "draft room", "fintech"],
  authors: [{ name: "FantasyStacks" }],
  creator: "FantasyStacks",
  openGraph: {
    type: "website",
    url: siteUrl,
    title: "FantasyStacks · Fantasy investing built for live stock matchups",
    description: "Create leagues, draft tickers, and track live head-to-head performance.",
    siteName: "FantasyStacks",
    images: [
      {
        url: "/window.svg",
        width: 1200,
        height: 630,
        alt: "FantasyStacks dashboard preview",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "FantasyStacks",
    description: "Head-to-head fantasy investing with live market energy.",
    images: ["/window.svg"],
  },
  icons: {
    icon: "/favicon.ico",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#eef2f7",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="app-shell antialiased" suppressHydrationWarning>
        <ToastProvider>
          <div className="app-backdrop" aria-hidden="true" />
          <AppHeader />
          <ScrollProgress />
          <CommandPalette />
          <main className="flex-1 pb-24">
            <RouteTransition>{children}</RouteTransition>
          </main>
          <AppFooter />
        </ToastProvider>
      </body>
    </html>
  );
}
