export const SAVINGS_DEPOSITS_PATH = "/deposits/savings-Deposits";

export function canonicalSavingsDepositsPath(path: string): string {
  const normalized = path.replace(/\/+$/, "").toLowerCase();
  if (normalized === "/deposits/savings-transaction" || normalized === SAVINGS_DEPOSITS_PATH.toLowerCase()) {
    return SAVINGS_DEPOSITS_PATH;
  }
  return path;
}
