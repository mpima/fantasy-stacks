import { describe, expect, it } from "vitest";
import type { LeagueDashboard } from "@/lib/db/leagues";
import { computeDraftState, computePickOrder } from "@/lib/draft";

function buildLeague(teamOverrides: Array<{ id: string; wins: number; pointsFor: number }>, draftPickCount: number) {
  return {
    teams: teamOverrides.map((team) => ({
      id: team.id,
      wins: team.wins,
      pointsFor: team.pointsFor,
    })),
    draftPicks: Array.from({ length: draftPickCount }).map((_, index) => ({ id: `pick-${index}` })),
  } as unknown as LeagueDashboard;
}

describe("draft order", () => {
  it("uses deterministic tie-breaker ordering by id when wins and points are equal", () => {
    const league = buildLeague(
      [
        { id: "team-c", wins: 3, pointsFor: 120 },
        { id: "team-a", wins: 3, pointsFor: 120 },
        { id: "team-b", wins: 3, pointsFor: 120 },
      ],
      0
    );

    const order = computePickOrder(league).map((team) => team.id);
    expect(order).toEqual(["team-a", "team-b", "team-c"]);
  });

  it("computes snake round/round-pick/overall pick consistently", () => {
    const league = buildLeague(
      [
        { id: "team-a", wins: 4, pointsFor: 200 },
        { id: "team-b", wins: 3, pointsFor: 150 },
      ],
      2
    );

    const state = computeDraftState(league);
    expect(state.round).toBe(2);
    expect(state.roundPick).toBe(1);
    expect(state.overallPick).toBe(3);
    expect(state.currentTeamId).toBe("team-b");
    expect(state.pickNumber).toBe(state.roundPick);
  });

  it("reverses on-clock team order on odd snake rounds", () => {
    const league = buildLeague(
      [
        { id: "team-a", wins: 5, pointsFor: 200 },
        { id: "team-b", wins: 4, pointsFor: 190 },
        { id: "team-c", wins: 3, pointsFor: 180 },
      ],
      3
    );

    const state = computeDraftState(league);
    expect(state.round).toBe(2);
    expect(state.roundPick).toBe(1);
    expect(state.currentTeamId).toBe("team-c");
    expect(state.overallPick).toBe(4);
  });
});
