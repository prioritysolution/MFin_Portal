import type { LoanScheduleRow } from "../types/repayment-schedule.types";

function toPaise(amount: number): number {
  return Math.round(amount * 100);
}

export type ScheduleReconciliationSummary = {
  ok: boolean;
  warnings: string[];
  totals: {
    principalDue: number;
    interestDue: number;
    totalDue: number;
    principalWaived: number;
    interestWaived: number;
    advancePaid: number;
    principalPaid: number;
    interestPaid: number;
    paidAmount: number;
    balanceDue: number;
    overdueBalanceDue: number;
  };
};

/**
 * Reconcile schedule rows strictly in integer paise without double-counting `advancePaid`
 * (since backend allocates advance collections into `principalPaid` / `interestPaid` / `paidAmount`).
 */
export function reconcileRepaymentSchedule(
  rows: readonly LoanScheduleRow[],
  options: {
    expectedLoanAccountId: number;
    expectedTenure?: number | null;
  },
): ScheduleReconciliationSummary {
  const warnings: string[] = [];

  let principalDuePaise = 0;
  let interestDuePaise = 0;
  let totalDuePaise = 0;
  let principalWaivedPaise = 0;
  let interestWaivedPaise = 0;
  let advancePaidPaise = 0;
  let principalPaidPaise = 0;
  let interestPaidPaise = 0;
  let paidAmountPaise = 0;
  let balanceDuePaise = 0;
  let overdueBalanceDuePaise = 0;

  let prevInstallmentNo = 0;
  const seenInstallments = new Set<number>();
  let hasAccountMismatch = false;
  let hasMalformed = false;
  let hasMissingStatus = false;
  let hasOrderIssue = false;
  let hasLineMathIssue = false;

  for (const row of rows) {
    if (row.loanAccountId > 0 && row.loanAccountId !== options.expectedLoanAccountId) {
      hasAccountMismatch = true;
    }
    if (row.malformedFields && row.malformedFields.length > 0) {
      hasMalformed = true;
    }
    if (row.hasMissingStatus || row.status === "Unknown") {
      hasMissingStatus = true;
    }
    if (
      seenInstallments.has(row.installmentNo) ||
      row.installmentNo <= prevInstallmentNo
    ) {
      hasOrderIssue = true;
    }
    seenInstallments.add(row.installmentNo);
    prevInstallmentNo = row.installmentNo;

    const pDue = toPaise(row.principalDue);
    const iDue = toPaise(row.interestDue);
    const tDue = toPaise(row.totalDue);
    const pWaived = toPaise(row.principalWaived);
    const iWaived = toPaise(row.interestWaived);
    const advPaid = toPaise(row.advancePaid);
    const pPaid = toPaise(row.principalPaid);
    const iPaid = toPaise(row.interestPaid);
    const paid = toPaise(row.paidAmount);
    const balDue = toPaise(row.balanceDue);

    if (pDue + iDue !== tDue) {
      hasLineMathIssue = true;
    }
    // Check balance_due = total_due - paid_amount - waived (never subtracting advance_paid twice)
    const expectedBalanceDue = tDue - paid - pWaived - iWaived;
    if (expectedBalanceDue !== balDue) {
      hasLineMathIssue = true;
    }
    if (pPaid + iPaid !== paid && advPaid === 0) {
      hasLineMathIssue = true;
    }

    principalDuePaise += pDue;
    interestDuePaise += iDue;
    totalDuePaise += tDue;
    principalWaivedPaise += pWaived;
    interestWaivedPaise += iWaived;
    advancePaidPaise += advPaid;
    principalPaidPaise += pPaid;
    interestPaidPaise += iPaid;
    paidAmountPaise += paid;
    balanceDuePaise += balDue;

    const statusLower = row.status.toLowerCase();
    if (statusLower === "overdue" || (statusLower === "partly paid" && balDue > 0)) {
      overdueBalanceDuePaise += balDue;
    }
  }

  if (hasAccountMismatch) {
    warnings.push("Schedule contains rows for a different loan account.");
  }
  if (hasMalformed) {
    warnings.push("One or more schedule rows contain missing or invalid numeric fields.");
  }
  if (hasMissingStatus) {
    warnings.push("One or more schedule rows are missing an authoritative installment status.");
  }
  if (hasOrderIssue) {
    warnings.push("Schedule installment sequence contains duplicate or out-of-order numbers.");
  }
  if (hasLineMathIssue) {
    warnings.push("Schedule row totals or balances did not reconcile exactly in paise.");
  }
  if (
    rows.length > 0 &&
    options.expectedTenure != null &&
    options.expectedTenure > 1 &&
    rows.length !== options.expectedTenure
  ) {
    warnings.push(
      `Returned ${rows.length} schedule rows against expected ${options.expectedTenure} installments.`,
    );
  }

  return {
    ok: warnings.length === 0,
    warnings,
    totals: {
      principalDue: principalDuePaise / 100,
      interestDue: interestDuePaise / 100,
      totalDue: totalDuePaise / 100,
      principalWaived: principalWaivedPaise / 100,
      interestWaived: interestWaivedPaise / 100,
      advancePaid: advancePaidPaise / 100,
      principalPaid: principalPaidPaise / 100,
      interestPaid: interestPaidPaise / 100,
      paidAmount: paidAmountPaise / 100,
      balanceDue: balanceDuePaise / 100,
      overdueBalanceDue: overdueBalanceDuePaise / 100,
    },
  };
}

/** Escape CSV cells and neutralize formula injection prefixes (=, +, -, @, tab, CR). */
export function escapeCsvCell(raw: string | number | null | undefined): string {
  if (raw == null) return '""';
  let text = typeof raw === "number" ? (Number.isFinite(raw) ? raw.toFixed(2) : "") : String(raw);
  if (/^[=+\-@\t\r]/.test(text) && typeof raw === "string") {
    text = `'${text}`;
  }
  return `"${text.replaceAll('"', '""')}"`;
}

export function buildRepaymentScheduleCsv(rows: readonly LoanScheduleRow[]): string {
  const header = [
    "Installment",
    "Due Date",
    "Principal Due",
    "Interest Due",
    "Total Due",
    "Principal Waived",
    "Interest Waived",
    "Advance Paid",
    "Principal Paid",
    "Interest Paid",
    "Paid Amount",
    "Balance Due",
    "Outstanding Principal",
    "Receipt No",
    "Status",
  ];

  const lines = rows.map((row) =>
    [
      `"${row.installmentNo}"`,
      escapeCsvCell(row.dueDate),
      row.principalDue.toFixed(2),
      row.interestDue.toFixed(2),
      row.totalDue.toFixed(2),
      row.principalWaived.toFixed(2),
      row.interestWaived.toFixed(2),
      row.advancePaid.toFixed(2),
      row.principalPaid.toFixed(2),
      row.interestPaid.toFixed(2),
      row.paidAmount.toFixed(2),
      row.balanceDue.toFixed(2),
      row.outsPrincipal.toFixed(2),
      escapeCsvCell(row.collectionTransNo ?? ""),
      escapeCsvCell(row.status),
    ].join(","),
  );

  return [header.join(","), ...lines].join("\n");
}
