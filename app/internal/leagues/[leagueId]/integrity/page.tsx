import { forbidden, notFound, redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { IntegrityOperatorConsole } from "@/components/leagues/integrity-operator-console";
import { assertLeagueAccess } from "@/lib/authz";
import { requireRequestUser, isAuthError } from "@/lib/current-user";
import { prisma } from "@/lib/db/client";
import { isHttpError } from "@/lib/http-error";
import { parseIntegrityConsoleUrlState } from "@/lib/integrity-operator-console-url-state";
import { getOperatorIntegrityReport } from "@/lib/operator-integrity-surface";

type IntegrityOperatorPageProps = {
  params: Promise<{ leagueId: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function IntegrityOperatorPage({
  params,
  searchParams,
}: IntegrityOperatorPageProps) {
  const { leagueId } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : undefined;

  let user: Awaited<ReturnType<typeof requireRequestUser>>;
  try {
    user = await requireRequestUser();
  } catch (error) {
    if (isAuthError(error)) {
      redirect(
        `/login?callbackUrl=${encodeURIComponent(
          `/internal/leagues/${leagueId}/integrity`
        )}`
      );
    }

    throw error;
  }

  try {
    const league = await assertLeagueAccess(user.id, leagueId);
    if (league.ownerId !== user.id) {
      forbidden();
    }
  } catch (error) {
    if (isHttpError(error)) {
      if (error.status === 403) forbidden();
      if (error.status === 404) notFound();
    }
    throw error;
  }

  const teams = await prisma.team.findMany({
    where: { leagueId },
    select: {
      id: true,
      name: true,
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  const initialViewState = parseIntegrityConsoleUrlState(resolvedSearchParams, {
    validTeamIds: teams.map((team) => team.id),
  });
  const initialTeamId = initialViewState.teamId || undefined;
  const report = await getOperatorIntegrityReport(
    leagueId,
    initialTeamId ? { teamId: initialTeamId } : undefined
  );

  return (
    <div className="page-container page-stack">
      <PageHeader
        title="Integrity console"
        subtitle="Internal operator surface for diagnostics, dry-run previews, and explicit repairs. All execution is still gated by the existing backend contract."
        actions={
          <div className="flex flex-wrap gap-3">
            <Button intent="secondary" href={`/leagues/${leagueId}`}>
              Back to league
            </Button>
          </div>
        }
      />

      <IntegrityOperatorConsole
        leagueId={leagueId}
        initialReport={report}
        teams={teams}
        initialTeamId={initialTeamId}
        initialViewState={initialViewState}
      />
    </div>
  );
}
