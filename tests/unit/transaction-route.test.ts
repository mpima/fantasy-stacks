import { afterEach, describe, expect, it, vi } from "vitest";

const originalEnv = { ...process.env };

const {
  acceptTradeProposal,
  cancelTradeProposal,
  getRequiredUser,
  logMetricCounter,
  rejectTradeProposal,
  withIdempotency,
} = vi.hoisted(() => {
  const hoistedAcceptTradeProposal = vi.fn();
  const hoistedCancelTradeProposal = vi.fn();
  const hoistedGetRequiredUser = vi.fn();
  const hoistedLogMetricCounter = vi.fn();
  const hoistedRejectTradeProposal = vi.fn();
  const hoistedWithIdempotency = vi.fn();

  return {
    acceptTradeProposal: hoistedAcceptTradeProposal,
    cancelTradeProposal: hoistedCancelTradeProposal,
    getRequiredUser: hoistedGetRequiredUser,
    logMetricCounter: hoistedLogMetricCounter,
    rejectTradeProposal: hoistedRejectTradeProposal,
    withIdempotency: hoistedWithIdempotency,
  };
});

vi.mock("@/lib/authz", () => ({
  getRequiredUser,
}));

vi.mock("@/lib/db/transactions", () => ({
  acceptTradeProposal,
  cancelTradeProposal,
  rejectTradeProposal,
}));

vi.mock("@/lib/api/idempotency", () => ({
  withIdempotency,
}));

vi.mock("@/lib/api/logger", () => ({
  logMetricCounter,
  logApiInfo: vi.fn(),
  logApiError: vi.fn(),
}));

afterEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  process.env = { ...originalEnv };
});

function makeParams(transactionId = "txn-1") {
  return {
    params: Promise.resolve({
      transactionId,
    }),
  };
}

describe("transaction route", () => {
  it("accepts a pending trade proposal through the counterparty action route", async () => {
    getRequiredUser.mockResolvedValue({ id: "user-2" });
    withIdempotency.mockImplementation(async ({ execute }: { execute: () => Promise<unknown> }) => execute());
    acceptTradeProposal.mockResolvedValue({
      id: "txn-1",
      leagueId: "league-1",
      teamId: "team-1",
      counterpartyTeamId: "team-2",
      status: "COMPLETED",
    });

    const { PATCH } = await import("@/app/api/transactions/[transactionId]/route");
    const response = await PATCH(
      new Request("http://localhost/api/transactions/txn-1", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "accept-1",
        },
        body: JSON.stringify({
          action: "accept",
        }),
      }),
      makeParams()
    );

    expect(response.status).toBe(200);
    expect(acceptTradeProposal).toHaveBeenCalledWith({
      transactionId: "txn-1",
      actorUserId: "user-2",
    });
    expect(rejectTradeProposal).not.toHaveBeenCalled();
    expect(cancelTradeProposal).not.toHaveBeenCalled();
  });

  it("rejects a pending trade proposal without settlement side effects", async () => {
    getRequiredUser.mockResolvedValue({ id: "user-2" });
    withIdempotency.mockImplementation(async ({ execute }: { execute: () => Promise<unknown> }) => execute());
    rejectTradeProposal.mockResolvedValue({
      id: "txn-1",
      leagueId: "league-1",
      teamId: "team-1",
      counterpartyTeamId: "team-2",
      status: "REJECTED",
    });

    const { PATCH } = await import("@/app/api/transactions/[transactionId]/route");
    const response = await PATCH(
      new Request("http://localhost/api/transactions/txn-1", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "reject-1",
        },
        body: JSON.stringify({
          action: "reject",
        }),
      }),
      makeParams()
    );

    expect(response.status).toBe(200);
    expect(rejectTradeProposal).toHaveBeenCalledWith({
      transactionId: "txn-1",
      actorUserId: "user-2",
    });
    expect(acceptTradeProposal).not.toHaveBeenCalled();
  });

  it("cancels a pending trade proposal through the proposing team action route", async () => {
    getRequiredUser.mockResolvedValue({ id: "user-1" });
    withIdempotency.mockImplementation(async ({ execute }: { execute: () => Promise<unknown> }) => execute());
    cancelTradeProposal.mockResolvedValue({
      id: "txn-1",
      leagueId: "league-1",
      teamId: "team-1",
      counterpartyTeamId: "team-2",
      status: "CANCELLED",
    });

    const { PATCH } = await import("@/app/api/transactions/[transactionId]/route");
    const response = await PATCH(
      new Request("http://localhost/api/transactions/txn-1", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "cancel-1",
        },
        body: JSON.stringify({
          action: "cancel",
        }),
      }),
      makeParams()
    );

    expect(response.status).toBe(200);
    expect(cancelTradeProposal).toHaveBeenCalledWith({
      transactionId: "txn-1",
      actorUserId: "user-1",
    });
    expect(acceptTradeProposal).not.toHaveBeenCalled();
    expect(rejectTradeProposal).not.toHaveBeenCalled();
  });

  it("replays duplicate acceptance requests through idempotency", async () => {
    getRequiredUser.mockResolvedValue({ id: "user-2" });
    let replay = false;
    withIdempotency.mockImplementation(async ({ execute }: { execute: () => Promise<unknown> }) => {
      if (replay) {
        return {
          status: 200,
          data: {
            id: "txn-1",
            leagueId: "league-1",
            teamId: "team-1",
            counterpartyTeamId: "team-2",
            status: "COMPLETED",
          },
          headers: {
            "x-idempotent-replay": "true",
          },
          log: {
            userId: "user-2",
          },
        };
      }

      replay = true;
      return execute();
    });
    acceptTradeProposal.mockResolvedValue({
      id: "txn-1",
      leagueId: "league-1",
      teamId: "team-1",
      counterpartyTeamId: "team-2",
      status: "COMPLETED",
    });

    const { PATCH } = await import("@/app/api/transactions/[transactionId]/route");
    const first = await PATCH(
      new Request("http://localhost/api/transactions/txn-1", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "accept-replay",
        },
        body: JSON.stringify({
          action: "accept",
        }),
      }),
      makeParams()
    );
    const second = await PATCH(
      new Request("http://localhost/api/transactions/txn-1", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "accept-replay",
        },
        body: JSON.stringify({
          action: "accept",
        }),
      }),
      makeParams()
    );

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.headers.get("x-idempotent-replay")).toBe("true");
    expect(acceptTradeProposal).toHaveBeenCalledTimes(1);
  });
});
