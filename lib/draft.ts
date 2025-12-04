import type { LeagueDashboard } from "@/lib/db/leagues";

export function computePickOrder(league: LeagueDashboard) {
  return [...league.teams].sort((a, b) => {
    if (a.wins === b.wins) {
      return a.pointsFor > b.pointsFor ? -1 : 1;
    }
    return a.wins > b.wins ? -1 : 1;
  });
}

export function computeDraftState(league: LeagueDashboard) {
  const order = computePickOrder(league);
  if (!order.length) {
    return { currentTeamId: null, round: 1, pickNumber: 1, order };
  }
  const pickCount = league.draftPicks.length;
  const round = Math.floor(pickCount / order.length);
  const index = pickCount % order.length;
  const teamIndex = round % 2 === 0 ? index : order.length - 1 - index;
  const currentTeam = order[teamIndex];
  return {
    currentTeamId: currentTeam?.id ?? null,
    round: round + 1,
    pickNumber: pickCount + 1,
    order,
  };
}
