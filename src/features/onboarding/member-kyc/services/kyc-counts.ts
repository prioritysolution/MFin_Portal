export function parseKycCounts(value: unknown): { pending: number; verified: number; rejected: number } | undefined {
  if (!value || typeof value !== "object") return undefined;
  const counts = value as Record<string, unknown>;
  if (![counts.pending, counts.verified, counts.rejected].every((item) => typeof item === "number" && Number.isSafeInteger(item) && item >= 0)) return undefined;
  return { pending: counts.pending as number, verified: counts.verified as number, rejected: counts.rejected as number };
}
