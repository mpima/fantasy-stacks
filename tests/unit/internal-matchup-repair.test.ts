import { afterEach, describe, expect, it, vi } from "vitest";

const {
  txMatchupFindUnique,
  txMatchupFindMany,
  txMatchupParticipantCreateMany,
  txMatchupParticipantDeleteMany,
  txTeamFindFirst,
  runSerializableTransaction,
} = vi.hoisted(() => {
  const hoistedTxMatchupFindUnique = vi.fn();
  const hoistedTxMatchupFindMany = vi.fn();
  const hoistedTxMatchupParticipantCreateMany = vi.fn();
  const hoistedTxMatchupParticipantDeleteMany = vi.fn();
  const hoistedTxTeamFindFirst = vi.fn();
  const hoistedRunSerializableTransaction = vi.fn(
    async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        team: {
          findFirst: hoistedTxTeamFindFirst,
        },
        matchup: {
          findUnique: hoistedTxMatchupFindUnique,
          findMany: hoistedTxMatchupFindMany,
        },
        matchupParticipant: {
          deleteMany: hoistedTxMatchupParticipantDeleteMany,
          createMany: hoistedTxMatchupParticipantCreateMany,
        },
      })
  );

  return {
    txMatchupFindUnique: hoistedTxMatchupFindUnique,
    txMatchupFindMany: hoistedTxMatchupFindMany,
    txMatchupParticipantCreateMany: hoistedTxMatchupParticipantCreateMany,
    txMatchupParticipantDeleteMany: hoistedTxMatchupParticipantDeleteMany,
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

function buildMatchup(overrides?: Record<string, unknown>) {
  return {
    id: "matchup-1",
    leagueId: "league-1",
    week: 4,
    homeTeamId: "team-1",
    awayTeamId: "team-2",
    startDate: new Date("2026-04-01T00:00:00.000Z"),
    endDate: new Date("2026-04-08T00:00:00.000Z"),
    participants: [],
    ...overrides,
  };
}

describe("rebuildMatchupParticipants", () => {
  it("rebuilds missing participant rows", async () => {
    txMatchupFindUnique.mockResolvedValue(buildMatchup());
    txTeamFindFirst.mockResolvedValue({ id: "team-1" });
    txMatchupFindMany.mockResolvedValue([]);
    txMatchupParticipantDeleteMany.mockResolvedValue({ count: 0 });
    txMatchupParticipantCreateMany.mockResolvedValue({ count: 2 });

    const { rebuildMatchupParticipants } = await import("@/lib/internal-repairs/matchups");
    const preview = await rebuildMatchupParticipants({
      leagueId: "league-1",
      matchupId: "matchup-1",
    });
    const result = await rebuildMatchupParticipants({
      leagueId: "league-1",
      matchupId: "matchup-1",
      dryRun: false,
      previewHash: preview.previewHash,
    });

    expect(preview.dryRun).toBe(true);
    expect(preview.correlationId).toBe("manual-matchup-matchup-1");
    expect(preview.diagnosticCode).toBe("manual_matchup_repair");
    expect(result.changed).toBe(true);
    expect(result.dryRun).toBe(false);
    expect(result.eligible).toBe(true);
    expect(result.beforeParticipantCount).toBe(0);
    expect(result.afterParticipantCount).toBe(2);
    expect(result.deletedCount).toBe(0);
    expect(result.createdCount).toBe(2);
    expect(result.diffSummary).toEqual({
      createCount: 2,
      updateCount: 0,
      deleteCount: 0,
      noopCount: 0,
    });
    expect(txMatchupParticipantDeleteMany).toHaveBeenCalledWith({
      where: { matchupId: "matchup-1" },
    });
    expect(txMatchupParticipantCreateMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          matchupId: "matchup-1",
          teamId: "team-1",
          slot: "HOME",
        }),
        expect.objectContaining({
          matchupId: "matchup-1",
          teamId: "team-2",
          slot: "AWAY",
        }),
      ],
    });
  });

  it("corrects drifted participant rows", async () => {
    txMatchupFindUnique.mockResolvedValue(
      buildMatchup({
        participants: [
          {
            teamId: "team-9",
            slot: "HOME",
            week: 99,
            startDate: new Date("2026-04-02T00:00:00.000Z"),
            endDate: new Date("2026-04-09T00:00:00.000Z"),
          },
        ],
      })
    );
    txTeamFindFirst.mockResolvedValue({ id: "team-1" });
    txMatchupFindMany.mockResolvedValue([]);
    txMatchupParticipantDeleteMany.mockResolvedValue({ count: 1 });
    txMatchupParticipantCreateMany.mockResolvedValue({ count: 2 });

    const { rebuildMatchupParticipants } = await import("@/lib/internal-repairs/matchups");
    const preview = await rebuildMatchupParticipants({
      leagueId: "league-1",
      matchupId: "matchup-1",
    });
    const result = await rebuildMatchupParticipants({
      leagueId: "league-1",
      matchupId: "matchup-1",
      dryRun: false,
      previewHash: preview.previewHash,
    });

    expect(result.changed).toBe(true);
    expect(result.beforeParticipants).toEqual([
      expect.objectContaining({
        teamId: "team-9",
        slot: "HOME",
        week: 99,
      }),
    ]);
    expect(result.afterParticipants).toEqual([
      expect.objectContaining({
        teamId: "team-2",
        slot: "AWAY",
      }),
      expect.objectContaining({
        teamId: "team-1",
        slot: "HOME",
      }),
    ]);
  });

  it("is idempotent when participant rows already match", async () => {
    txMatchupFindUnique.mockResolvedValue(
      buildMatchup({
        participants: [
          {
            teamId: "team-1",
            slot: "HOME",
            week: 4,
            startDate: new Date("2026-04-01T00:00:00.000Z"),
            endDate: new Date("2026-04-08T00:00:00.000Z"),
          },
          {
            teamId: "team-2",
            slot: "AWAY",
            week: 4,
            startDate: new Date("2026-04-01T00:00:00.000Z"),
            endDate: new Date("2026-04-08T00:00:00.000Z"),
          },
        ],
      })
    );
    txTeamFindFirst.mockResolvedValue({ id: "team-1" });
    txMatchupFindMany.mockResolvedValue([]);

    const { rebuildMatchupParticipants } = await import("@/lib/internal-repairs/matchups");
    const firstPreview = await rebuildMatchupParticipants({
      leagueId: "league-1",
      matchupId: "matchup-1",
    });
    const firstApply = await rebuildMatchupParticipants({
      leagueId: "league-1",
      matchupId: "matchup-1",
      dryRun: false,
      previewHash: firstPreview.previewHash,
    });
    const secondPreview = await rebuildMatchupParticipants({
      leagueId: "league-1",
      matchupId: "matchup-1",
    });

    expect(firstPreview.changed).toBe(false);
    expect(firstApply.changed).toBe(false);
    expect(secondPreview.changed).toBe(false);
    expect(txMatchupParticipantDeleteMany).not.toHaveBeenCalled();
    expect(txMatchupParticipantCreateMany).not.toHaveBeenCalled();
  });

  it("refuses stale preview hashes", async () => {
    txMatchupFindUnique.mockResolvedValue(buildMatchup());
    txTeamFindFirst.mockResolvedValue({ id: "team-1" });
    txMatchupFindMany.mockResolvedValue([]);

    const { rebuildMatchupParticipants } = await import("@/lib/internal-repairs/matchups");

    await expect(
      rebuildMatchupParticipants({
        leagueId: "league-1",
        matchupId: "matchup-1",
        dryRun: false,
        previewHash: "stale-preview",
      })
    ).rejects.toMatchObject({
      status: 409,
      code: "stale_repair_preview",
    });

    expect(txMatchupParticipantDeleteMany).not.toHaveBeenCalled();
    expect(txMatchupParticipantCreateMany).not.toHaveBeenCalled();
  });

  it("fails before mutation when the matchup cannot satisfy current constraints", async () => {
    txMatchupFindUnique.mockResolvedValue(buildMatchup());
    txTeamFindFirst.mockResolvedValue({ id: "team-1" });
    txMatchupFindMany.mockResolvedValue([
      {
        id: "matchup-conflict",
        week: 5,
        homeTeamId: "team-1",
        awayTeamId: "team-3",
        startDate: new Date("2026-04-05T00:00:00.000Z"),
        endDate: new Date("2026-04-10T00:00:00.000Z"),
      },
    ]);

    const { rebuildMatchupParticipants } = await import("@/lib/internal-repairs/matchups");

    await expect(
      rebuildMatchupParticipants({
        leagueId: "league-1",
        matchupId: "matchup-1",
      })
    ).rejects.toMatchObject({
      status: 409,
      code: "team_window_conflict",
    });

    expect(txMatchupParticipantDeleteMany).not.toHaveBeenCalled();
    expect(txMatchupParticipantCreateMany).not.toHaveBeenCalled();
  });
});
