export function isScoringIntegrityGuardEnforced() {
  return (
    process.env.NODE_ENV === "production" ||
    process.env.SCORING_INTEGRITY_GUARD?.toLowerCase() === "true"
  );
}
