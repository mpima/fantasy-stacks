import Link from "next/link";
import { Container } from "@/components/ui/container";

export function AppFooter() {
  return (
    <footer
      className="border-t"
      style={{
        borderColor: "var(--color-border-soft)",
        backgroundColor: "var(--color-background-soft)",
      }}
    >
      <Container className="flex flex-col gap-4 py-10 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <span className="font-semibold tracking-[0.3em] text-foreground">FantasyStacks · ALPHA</span>
        <div className="flex flex-wrap gap-6">
          <Link href="/privacy" className="transition-colors hover:text-foreground">
            Privacy
          </Link>
          <Link href="/terms" className="transition-colors hover:text-foreground">
            Terms
          </Link>
          <Link href="/support" className="transition-colors hover:text-foreground">
            Support
          </Link>
        </div>
      </Container>
    </footer>
  );
}
