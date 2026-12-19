import type {
  LoanScheduleRow,
  LoanScheduleRowDto,
} from "../types/repayment-schedule.types";

function parseStrictNumber(
  value: unknown,
  field: string,
  malformedFields: string[],
): number {
  if (value == null || value === "") {
    malformedFields.push(field);
    return 0;
  }
  const n = Number(value);
  if (!Number.isFinite(n)) {
    malformedFields.push(field);
    return 0;
  }
  return n;
}

function asNullableNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asText(value: unknown): string {
  if (value == null) return "";
  return String(value).trim();
}

function pick<T>(
  dto: LoanScheduleRowDto,
  snake: keyof LoanScheduleRowDto,
  pascal: keyof LoanScheduleRowDto,
): T | undefined {
  const a = dto[snake];
  if (a !== undefined && a !== null) return a as T;
  const b = dto[pascal];
  if (b !== undefined && b !== null) return b as T;
  return undefined;
}

export function mapLoanScheduleRow(dto: LoanScheduleRowDto): LoanScheduleRow {
  const malformedFields: string[] = [];
  const rawStatus = asText(pick(dto, "status", "Status"));
  const hasMissingStatus = rawStatus.length === 0;

  return {
    scheduleId: parseStrictNumber(
      pick(dto, "schedule_id", "Schedule_Id"),
      "schedule_id",
      malformedFields,
    ),
    loanAccountId: parseStrictNumber(
      pick(dto, "loan_account_id", "Loan_Account_Id"),
      "loan_account_id",
      malformedFields,
    ),
    installmentNo: parseStrictNumber(
      pick(dto, "installment_no", "Installment_No"),
      "installment_no",
      malformedFields,
    ),
    dueDate: asText(pick(dto, "due_date", "Due_Date")),
    principalDue: parseStrictNumber(
      pick(dto, "principal_due", "Principal_Due"),
      "principal_due",
      malformedFields,
    ),
    interestDue: parseStrictNumber(
      pick(dto, "interest_due", "Interest_Due"),
      "interest_due",
      malformedFields,
    ),
    totalDue: parseStrictNumber(
      pick(dto, "total_due", "Total_Due"),
      "total_due",
      malformedFields,
    ),
    principalWaived: parseStrictNumber(
      pick(dto, "principal_waived", "Principal_Waived"),
      "principal_waived",
      malformedFields,
    ),
    interestWaived: parseStrictNumber(
      pick(dto, "interest_waived", "Interest_Waived"),
      "interest_waived",
      malformedFields,
    ),
    advancePaid: parseStrictNumber(
      pick(dto, "advance_paid", "Advance_Paid"),
      "advance_paid",
      malformedFields,
    ),
    principalPaid: parseStrictNumber(
      pick(dto, "principal_paid", "Principal_Paid"),
      "principal_paid",
      malformedFields,
    ),
    interestPaid: parseStrictNumber(
      pick(dto, "interest_paid", "Interest_Paid"),
      "interest_paid",
      malformedFields,
    ),
    paidAmount: parseStrictNumber(
      pick(dto, "paid_amount", "Paid_Amount"),
      "paid_amount",
      malformedFields,
    ),
    balanceDue: parseStrictNumber(
      pick(dto, "balance_due", "Balance_Due"),
      "balance_due",
      malformedFields,
    ),
    outsPrincipal: parseStrictNumber(
      pick(dto, "outs_principal", "Outs_Principal"),
      "outs_principal",
      malformedFields,
    ),
    collectionId: asNullableNumber(pick(dto, "collection_id", "Collection_Id")),
    collectionTransNo:
      asText(pick(dto, "collection_trans_no", "Collection_Trans_No")) || null,
    status: hasMissingStatus ? "Unknown" : rawStatus,
    hasMissingStatus,
    ...(malformedFields.length > 0 ? { malformedFields } : {}),
  };
}
