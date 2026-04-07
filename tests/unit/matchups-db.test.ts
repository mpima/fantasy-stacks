import { afterEach, describe, expect, it, vi } from "vitest";

const {
  txMatchupCreate,
  txMatchupFindMany,
  txMatchupParticipantCreateMany,
  txTeamFindFirst,
  runSerializableTransaction,
} = vi.hoisted(() => {
  const hoistedTxMatchupCreate = vi.fn();
  const hoistedTxMatchupFindMany = vi.fn();
  const hoistedTxMatchupParticipantCreateMany = vi.fn();
  const hoistedTxTeamFindFirst = vi.fn();
  const hoistedRunSerializableTransaction = vi.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
    callback({
      team: {
        findFirst: hoistedTxTeamFindFirst,
      },
      matchup: {
        create: hoistedTxMatchupCreate,
        findMany: hoistedTxMatchupFindMany,
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      matchupParticipant: {
        createMany: hoistedTxMatchupParticipantCreateMany,
        deleteMany: vi.fn(),
      },
    })
  );

  return {
    txMatchupCreate: hoistedTxMatchupCreate,
    txMatchupFindMany: hoistedTxMatchupFindMany,
    txMatchupParticipantCreateMany: hoistedTxMatchupParticipantCreateMany,
    txTeamFindFirst: hoistedTxTeamFindFirst,
    runSerializableTransaction: hoistedRunSerializableTransaction,
  };
});

vi.mock("@/lib/db/transaction-retry", () => ({
  runSerializableTransaction,
}));

vi.mock("@/lib/db/client", () => ({
  prisma: {
    matchup: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  },
}));

afterEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

describe("createMatchup", () => {
  it("rejects duplicate logical pairings for the same league week", async () => {
    txTeamFindFirst.mockResolvedValue({ id: "team-1" });
    txMatchupFindMany.mockResolvedValue([
      {
        id: "matchup-existing",
        week: 4,
        homeTeamId: "team-2",
        awayTeamId: "team-1",
        startDate: new Date("2026-04-01T00:00:00.000Z"),
        endDate: new Date("2026-04-08T00:00:00.000Z"),
      },
    ]);

    const { createMatchup } = await import("@/lib/db/matchups");

    await expect(
      createMatchup({
        leagueId: "league-1",
        week: 4,
        homeTeamId: "team-1",
        awayTeamId: "team-2",
        startDate: new Date("2026-04-01T00:00:00.000Z"),
        endDate: new Date("2026-04-08T00:00:00.000Z"),
      })
    ).rejects.toMatchObject({
      status: 409,
      code: "duplicate_matchup_week",
    });

    expect(txMatchupCreate).not.toHaveBeenCalled();
    expect(txMatchupParticipantCreateMany).not.toHaveBeenCalled();
  });

  it("rejects overlapping matchup windows for the same team even across different weeks", async () => {
    txTeamFindFirst.mockResolvedValue({ id: "team-1" });
    txMatchupFindMany.mockResolvedValue([
      {
        id: "matchup-existing",
        week: 4,
        homeTeamId: "team-1",
        awayTeamId: "team-3",
        startDate: new Date("2026-04-01T00:00:00.000Z"),
        endDate: new Date("2026-04-08T00:00:00.000Z"),
      },
    ]);

    const { createMatchup } = await import("@/lib/db/matchups");

    await expect(
      createMatchup({
        leagueId: "league-1",
        week: 5,
        homeTeamId: "team-1",
        awayTeamId: "team-2",
        startDate: new Date("2026-04-05T00:00:00.000Z"),
        endDate: new Date("2026-04-10T00:00:00.000Z"),
      })
    ).rejects.toMatchObject({
      status: 409,
      code: "team_window_conflict",
    });

    expect(txMatchupCreate).not.toHaveBeenCalled();
    expect(txMatchupParticipantCreateMany).not.toHaveBeenCalled();
  });

  it("rejects invalid matchup time windows before touching team lookups", async () => {
    const { createMatchup } = await import("@/lib/db/matchups");

    await expect(
      createMatchup({
        leagueId: "league-1",
        week: 4,
        homeTeamId: "team-1",
        awayTeamId: "team-2",
        startDate: new Date("2026-04-08T00:00:00.000Z"),
        endDate: new Date("2026-04-01T00:00:00.000Z"),
      })
    ).rejects.toMatchObject({
      status: 400,
      code: "invalid_matchup_window",
    });

    expect(txTeamFindFirst).not.toHaveBeenCalled();
    expect(txMatchupCreate).not.toHaveBeenCalled();
  });

  it("rejects cross-league team references", async () => {
    txTeamFindFirst
      .mockResolvedValueOnce({ id: "team-1" })
      .mockResolvedValueOnce(null);

    const { createMatchup } = await import("@/lib/db/matchups");

    await expect(
      createMatchup({
        leagueId: "league-1",
        week: 4,
        homeTeamId: "team-1",
        awayTeamId: "team-foreign",
        startDate: new Date("2026-04-01T00:00:00.000Z"),
        endDate: new Date("2026-04-08T00:00:00.000Z"),
      })
    ).rejects.toMatchObject({
      status: 404,
    });

    expect(txMatchupCreate).not.toHaveBeenCalled();
    expect(txMatchupParticipantCreateMany).not.toHaveBeenCalled();
  });

  it("creates matchup participant reservations for valid matchups", async () => {
    txTeamFindFirst.mockResolvedValue({ id: "team-1" });
    txMatchupFindMany.mockResolvedValue([]);
    txMatchupCreate.mockResolvedValue({
      id: "matchup-new",
      leagueId: "league-1",
      week: 4,
      homeTeamId: "team-1",
      awayTeamId: "team-2",
      startDate: new Date("2026-04-01T00:00:00.000Z"),
      endDate: new Date("2026-04-08T00:00:00.000Z"),
    });
    txMatchupParticipantCreateMany.mockResolvedValue({ count: 2 });

    const { createMatchup } = await import("@/lib/db/matchups");

    const created = await createMatchup({
      leagueId: "league-1",
      week: 4,
      homeTeamId: "team-1",
      awayTeamId: "team-2",
      startDate: new Date("2026-04-01T00:00:00.000Z"),
      endDate: new Date("2026-04-08T00:00:00.000Z"),
    });

    expect(created).toEqual(
      expect.objectContaining({
        id: "matchup-new",
      })
    );
    expect(txMatchupCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          leagueId: "league-1",
          week: 4,
          homeTeamId: "team-1",
          awayTeamId: "team-2",
          status: "SCHEDULED",
          homeScore: 0,
          awayScore: 0,
        }),
      })
    );
    expect(txMatchupParticipantCreateMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          matchupId: "matchup-new",
          leagueId: "league-1",
          teamId: "team-1",
          week: 4,
          slot: "HOME",
        }),
        expect.objectContaining({
          matchupId: "matchup-new",
          leagueId: "league-1",
          teamId: "team-2",
          week: 4,
          slot: "AWAY",
        }),
      ],
    });
  });
});
