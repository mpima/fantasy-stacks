import { afterEach, describe, expect, it, vi } from "vitest";

const {
  assertLeagueAccess,
  assertTeamInLeague,
  createMatchup,
  getRequiredUser,
  withIdempotency,
} = vi.hoisted(() => {
  const hoistedAssertLeagueAccess = vi.fn();
  const hoistedAssertTeamInLeague = vi.fn();
  const hoistedCreateMatchup = vi.fn();
  const hoistedGetRequiredUser = vi.fn();
  const hoistedWithIdempotency = vi.fn();

  return {
    assertLeagueAccess: hoistedAssertLeagueAccess,
    assertTeamInLeague: hoistedAssertTeamInLeague,
    createMatchup: hoistedCreateMatchup,
    getRequiredUser: hoistedGetRequiredUser,
    withIdempotency: hoistedWithIdempotency,
  };
});

vi.mock("@/lib/authz", () => ({
  assertLeagueAccess,
  assertTeamInLeague,
  getRequiredUser,
}));

vi.mock("@/lib/db/matchups", () => ({
  createMatchup,
  getMatchupsByLeague: vi.fn(),
}));

vi.mock("@/lib/api/idempotency", () => ({
  withIdempotency,
}));

vi.mock("@/lib/api/logger", () => ({
  logApiInfo: vi.fn(),
  logApiError: vi.fn(),
}));

afterEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

describe("matchups route", () => {
  it("rejects self-matchups before touching league state", async () => {
    getRequiredUser.mockResolvedValue({ id: "user-1" });

    const { POST } = await import("@/app/api/matchups/route");
    const response = await POST(
      new Request("http://localhost/api/matchups", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          leagueId: "league-1",
          week: 1,
          homeTeamId: "team-1",
          awayTeamId: "team-1",
          startDate: "2026-03-24T10:00:00.000Z",
          endDate: "2026-03-31T10:00:00.000Z",
        }),
      })
    );

    expect(response.status).toBe(400);
    expect(assertLeagueAccess).not.toHaveBeenCalled();
    expect(assertTeamInLeague).not.toHaveBeenCalled();
    expect(withIdempotency).not.toHaveBeenCalled();
    expect(createMatchup).not.toHaveBeenCalled();

    const payload = (await response.json()) as { ok: boolean; error: { code: string } };
    expect(payload.ok).toBe(false);
    expect(payload.error.code).toBe("self_matchup");
  });

  it("rejects matchup windows where endDate is not after startDate", async () => {
    getRequiredUser.mockResolvedValue({ id: "user-1" });

    const { POST } = await import("@/app/api/matchups/route");
    const response = await POST(
      new Request("http://localhost/api/matchups", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          leagueId: "league-1",
          week: 1,
          homeTeamId: "team-1",
          awayTeamId: "team-2",
          startDate: "2026-03-31T10:00:00.000Z",
          endDate: "2026-03-24T10:00:00.000Z",
        }),
      })
    );

    expect(response.status).toBe(400);
    expect(assertLeagueAccess).not.toHaveBeenCalled();
    expect(assertTeamInLeague).not.toHaveBeenCalled();
    expect(withIdempotency).not.toHaveBeenCalled();
    expect(createMatchup).not.toHaveBeenCalled();

    const payload = (await response.json()) as { ok: boolean; error: { code: string } };
    expect(payload.ok).toBe(false);
    expect(payload.error.code).toBe("invalid_matchup_window");
  });
});
