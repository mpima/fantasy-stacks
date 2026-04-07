import Link from "next/link";
import { Container } from "@/components/ui/container";

export function AppFooter() {
  return (
    <footer
      className="border-t"
      style={{
        borderColor: "var(--color-border-soft)",
        backgroundColor: "rgba(255, 255, 255, 0.7)",
        boxShadow: "0 -1px 0 rgba(255,255,255,0.7)",
      }}
    >
      <Container className="flex flex-col gap-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <span className="font-medium tracking-tight text-foreground">FantasyStacks</span>
        <div className="flex flex-wrap gap-5">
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
