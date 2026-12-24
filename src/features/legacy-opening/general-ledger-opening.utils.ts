export type BalanceNature = "DR" | "CR";

export type EditableLedgerRow = {
  rowKey: string;
  savedId: number | null;
  ledgerId: number;
  ledgerCode: string;
  ledgerName: string;
  ledgerType: number | null;
  mainhdId: number | null;
  mainhdCode: string;
  mainhdName: string;
  categId: number | null;
  categCode: string;
  categName: string;
  categyType: BalanceNature | null;
  subledgId: number | null;
  subledgCode: string;
  subledgName: string;
  openBalance: string;
  balanceType: BalanceNature;
  savedSubledgId: number | null;
  savedBalance: string;
  savedBalanceType: BalanceNature;
};

export function defaultBalanceType(
  categyType: string | null | undefined,
  categName: string | null | undefined,
): BalanceNature {
  const explicit = (categyType ?? "").trim().toUpperCase();
  if (explicit === "DR" || explicit === "CR") return explicit;
  const normalized = (categName ?? "").trim().toLowerCase();
  if (
    normalized.includes("liabilit") ||
    normalized.includes("income") ||
    normalized.includes("revenue") ||
    normalized.includes("capital") ||
    normalized.includes("equity")
  ) {
    return "CR";
  }
  return "DR";
}

export function normalizeMoney(raw: string): string {
  const n = Number(raw);
  return Number.isFinite(n) ? n.toFixed(2) : raw;
}

export function isRowDirty(row: EditableLedgerRow): boolean {
  if (row.savedId == null) {
    return row.openBalance.trim() !== "";
  }
  const currentNum = row.openBalance.trim() ? normalizeMoney(row.openBalance.trim()) : "";
  return (
    currentNum !== normalizeMoney(row.savedBalance) ||
    row.balanceType !== row.savedBalanceType ||
    (row.subledgId ?? null) !== (row.savedSubledgId ?? null)
  );
}

export function computeTrialBalanceSummary(
  rows: readonly Pick<EditableLedgerRow, "openBalance" | "balanceType">[],
) {
  let debitPaise = 0;
  let creditPaise = 0;
  let entered = 0;
  for (const row of rows) {
    const raw = row.openBalance.trim();
    if (!raw) continue;
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 0) continue;
    entered += 1;
    const paise = Math.round(num * 100);
    if (row.balanceType === "CR") creditPaise += paise;
    else debitPaise += paise;
  }
  const diffPaise = debitPaise - creditPaise;
  return {
    entered,
    total: rows.length,
    debit: debitPaise / 100,
    credit: creditPaise / 100,
    diff: Math.abs(diffPaise) / 100,
    higherSide: diffPaise > 0 ? ("DR" as const) : diffPaise < 0 ? ("CR" as const) : null,
  };
}
