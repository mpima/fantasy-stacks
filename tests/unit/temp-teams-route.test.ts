import { afterEach, describe, expect, it, vi } from "vitest";

const {
  getLeagueById,
  getRequiredUser,
  getTeamsByLeague,
  logMetricCounter,
} = vi.hoisted(() => {
  const hoistedGetLeagueById = vi.fn();
  const hoistedGetRequiredUser = vi.fn();
  const hoistedGetTeamsByLeague = vi.fn();
  const hoistedLogMetricCounter = vi.fn();

  return {
    getLeagueById: hoistedGetLeagueById,
    getRequiredUser: hoistedGetRequiredUser,
    getTeamsByLeague: hoistedGetTeamsByLeague,
    logMetricCounter: hoistedLogMetricCounter,
  };
});

vi.mock("@/lib/db", () => ({
  getLeagueById,
  getTeamsByLeague,
}));

vi.mock("@/lib/authz", () => ({
  assertLeagueAccess: vi.fn(),
  getRequiredUser,
}));

vi.mock("@/lib/api/logger", () => ({
  logMetricCounter,
  logApiInfo: vi.fn(),
  logApiError: vi.fn(),
}));

afterEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

describe("legacy temp teams route", () => {
  it("fails closed for team creation attempts", async () => {
    getRequiredUser.mockResolvedValue({ id: "user-1" });

    const { POST } = await import("@/app/api/leagues/[leagueId]/[leagueId]_temp/teams/route");
    const response = await POST(
      new Request("http://localhost/api/leagues/league-1/league-1_temp/teams", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: "Shadow Team" }),
      }),
      {
        params: Promise.resolve({ leagueId: "league-1" }),
      }
    );

    expect(response.status).toBe(410);
    expect(getLeagueById).not.toHaveBeenCalled();
    expect(getTeamsByLeague).not.toHaveBeenCalled();
    expect(logMetricCounter).toHaveBeenCalledWith(
      expect.objectContaining({
        component: "legacy-league-teams-route",
        event: "deprecated_route_hit_count",
        userId: "user-1",
        leagueId: "league-1",
      })
    );

    const payload = (await response.json()) as { ok: boolean; error: { code: string } };
    expect(payload.ok).toBe(false);
    expect(payload.error.code).toBe("deprecated_route");
  });
});
