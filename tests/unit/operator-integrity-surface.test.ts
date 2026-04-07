import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApplyPayloadFromDryRun } from "@/lib/integrity-repair-workflow";

const originalEnv = { ...process.env };

const { headersMock, cookiesMock, fetchMock } = vi.hoisted(() => ({
  headersMock: vi.fn(),
  cookiesMock: vi.fn(),
  fetchMock: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: headersMock,
  cookies: cookiesMock,
}));

vi.mock("server-only", () => ({}));

describe("operator integrity surface passthrough", () => {
  afterEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.env = { ...originalEnv };
  });

  it("forwards integrity report reads with the current request cookies", async () => {
    headersMock.mockResolvedValue(
      new Headers({
        host: "fantasystacks.local",
        "x-forwarded-proto": "https",
      })
    );
    cookiesMock.mockResolvedValue({
      toString: () => "next-auth.session-token=test-session",
    });
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          requestId: "req-1",
          data: {
            leagueId: "league-1",
            generatedAt: "2026-03-26T18:00:00.000Z",
            scoringBlocked: false,
            integrityGuardEnforced: true,
            summary: {
              highestSeverity: null,
              primaryIssueCount: 0,
              ledgerDiagnosticCount: 0,
              budgetPlanningCount: 0,
              matchupDiagnosticCount: 0,
              repairPrimitiveCount: 0,
            },
            primaryIssues: {
              count: 0,
              highestSeverity: null,
              severityCounts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0 },
              affectedEntities: {
                teamIds: [],
                assetIds: [],
                matchupIds: [],
                transactionIds: [],
              },
              sample: [],
            },
            ledgerDiagnostics: {
              count: 0,
              highestSeverity: null,
              severityCounts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0 },
              affectedEntities: {
                teamIds: [],
                assetIds: [],
                matchupIds: [],
                transactionIds: [],
              },
              sample: [],
            },
            budgetPlanning: {
              count: 0,
              highestSeverity: null,
              severityCounts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0 },
              affectedEntities: {
                teamIds: [],
                assetIds: [],
                matchupIds: [],
                transactionIds: [],
              },
              sample: [],
            },
            matchupDiagnostics: {
              count: 0,
              highestSeverity: null,
              severityCounts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0 },
              affectedEntities: {
                teamIds: [],
                assetIds: [],
                matchupIds: [],
                transactionIds: [],
              },
              sample: [],
            },
            repairPrimitives: [],
          },
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json",
          },
        }
      )
    );
    global.fetch = fetchMock as typeof fetch;

    const { getOperatorIntegrityReport } = await import(
      "@/lib/operator-integrity-surface"
    );
    await getOperatorIntegrityReport("league-1", { teamId: "team-1" });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://fantasystacks.local/api/leagues/league-1/integrity?teamId=team-1",
      expect.objectContaining({
        method: "GET",
        cache: "no-store",
        headers: expect.any(Headers),
      })
    );

    const requestHeaders = fetchMock.mock.calls[0]?.[1]?.headers as Headers;
    expect(requestHeaders.get("cookie")).toBe("next-auth.session-token=test-session");
    expect(requestHeaders.get("x-internal-operations-secret")).toBeNull();
  });

  it("forwards dry-run and apply repair payloads unchanged", async () => {
    process.env.INTERNAL_OPERATIONS_SECRET = "repair-secret";
    headersMock.mockResolvedValue(
      new Headers({
        host: "fantasystacks.local",
        "x-forwarded-proto": "https",
      })
    );
    cookiesMock.mockResolvedValue({
      toString: () => "next-auth.session-token=test-session",
    });
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            requestId: "req-2",
            data: {
              code: "RESYNC_HOLDINGS_FROM_LEDGER",
              leagueId: "league-1",
              teamId: "team-1",
              dryRun: true,
              changed: true,
              eligible: true,
              previewHash: "preview-1",
              correlationId: "corr-1",
              diagnosticCode: "LEDGER_RECON_MISMATCH",
              beforeHoldings: [],
              afterHoldings: [],
              diff: [],
              diffSummary: {
                createCount: 0,
                updateCount: 1,
                deleteCount: 0,
                noopCount: 0,
              },
              repairedAt: "2026-03-26T18:05:00.000Z",
            },
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
            },
          }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            requestId: "req-3",
            data: {
              code: "RESYNC_HOLDINGS_FROM_LEDGER",
              leagueId: "league-1",
              teamId: "team-1",
              dryRun: false,
              changed: true,
              eligible: true,
              previewHash: "preview-1",
              correlationId: "corr-1",
              diagnosticCode: "LEDGER_RECON_MISMATCH",
              beforeHoldings: [],
              afterHoldings: [],
              diff: [],
              diffSummary: {
                createCount: 0,
                updateCount: 1,
                deleteCount: 0,
                noopCount: 0,
              },
              repairedAt: "2026-03-26T18:06:00.000Z",
            },
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
            },
          }
        )
      );
    global.fetch = fetchMock as typeof fetch;

    const dryRunPayload = {
      code: "RESYNC_HOLDINGS_FROM_LEDGER",
      teamId: "team-1",
      dryRun: true,
      correlationId: "corr-1",
      diagnosticCode: "LEDGER_RECON_MISMATCH",
    };

    const { executeOperatorIntegrityRepair } = await import(
      "@/lib/operator-integrity-surface"
    );
    const preview = await executeOperatorIntegrityRepair("league-1", dryRunPayload);
    const applyPayload = buildApplyPayloadFromDryRun({
      dryRunPayload,
      previewHash: preview.previewHash,
    });
    await executeOperatorIntegrityRepair("league-1", applyPayload);

    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual(
      dryRunPayload
    );
    expect(JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string)).toEqual(
      applyPayload
    );

    const requestHeaders = fetchMock.mock.calls[1]?.[1]?.headers as Headers;
    expect(requestHeaders.get("x-internal-operations-secret")).toBe(
      "repair-secret"
    );
  });
});
