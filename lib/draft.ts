import type { LeagueDashboard } from "@/lib/db/leagues";

export function computePickOrder(league: LeagueDashboard) {
  return [...league.teams].sort((a, b) => {
    if (b.wins !== a.wins) {
      return b.wins - a.wins;
    }
    if (b.pointsFor !== a.pointsFor) {
      return b.pointsFor - a.pointsFor;
    }
    return a.id.localeCompare(b.id);
  });
}

export function computeDraftState(league: LeagueDashboard) {
  const order = computePickOrder(league);
  if (!order.length) {
    return { currentTeamId: null, round: 1, roundPick: 1, overallPick: 1, pickNumber: 1, order };
  }
  const pickCount = league.draftPicks.length;
  const round = Math.floor(pickCount / order.length);
  const roundPick = (pickCount % order.length) + 1;
  const teamIndex = round % 2 === 0 ? roundPick - 1 : order.length - roundPick;
  const currentTeam = order[teamIndex];
  const overallPick = pickCount + 1;

  return {
    currentTeamId: currentTeam?.id ?? null,
    round: round + 1,
    roundPick,
    overallPick,
    pickNumber: roundPick,
    order,
  };
}
