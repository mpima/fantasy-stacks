function envFlagEnabled(name: string) {
  return process.env[name]?.toLowerCase() === "true";
}

type TeamOwnerAuthorizationInput = {
  actorUserId: string;
  teamOwnerId: string;
};

export type TradeProposalAction = "accept" | "reject" | "cancel";

export function isTradeIdempotencyRequired() {
  return process.env.NODE_ENV === "production" || envFlagEnabled("TRADE_IDEMPOTENCY_REQUIRED");
}

export function hasTradeProposalAuthority(input: TeamOwnerAuthorizationInput) {
  return input.actorUserId === input.teamOwnerId;
}

export function isTradeProposalAction(value: string): value is TradeProposalAction {
  return value === "accept" || value === "reject" || value === "cancel";
}
