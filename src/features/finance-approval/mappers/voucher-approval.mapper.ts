import { z } from "zod";
import { ApiError } from "@/lib/api/errors";
import type { VoucherApprovalDetails } from "../types/finance-approval.types";

const record = z.record(z.string(), z.unknown());
const details = record.and(z.object({
  lines: z.array(record),
  voucher: record.nullish(),
  header: record.nullish(),
}));

function label(...values: unknown[]) {
  const value = values.find((item) => (typeof item === "string" && item.trim()) || typeof item === "number");
  return value == null ? "" : String(value);
}

function amount(...values: unknown[]): number | null {
  const value = label(...values);
  return value && Number.isFinite(Number(value)) ? Number(value) : null;
}

export function mapVoucherApprovalDetails(data: unknown): VoucherApprovalDetails {
  const parsed = details.safeParse(data);
  if (!parsed.success) {
    throw new ApiError({ message: "Unexpected voucher details response", status: 502, code: "UNEXPECTED" });
  }
  const row: Record<string, unknown> = { ...parsed.data, ...parsed.data.header, ...parsed.data.voucher };
  return {
    date: label(row.voucher_date),
    reference: label(row.document_reference, row.reference_no, row.voucher_no),
    status: label(row.status_desc, row.status, row.status_cd),
    maker: label(row.maker_name, row.requested_by_name, row.created_by_name, row.maker, row.created_by),
    checker: label(row.checker_name, row.approved_by_name, row.checked_by_name, row.checker, row.approved_by),
    particulars: label(row.particulars, row.narration),
    totalDebit: amount(row.total_debit, row.debit_total),
    totalCredit: amount(row.total_credit, row.credit_total),
    lines: parsed.data.lines.map((line) => ({
      ledger: label(line.gl_account_name, line.ledger_name, line.account_name, line.gl_account_id),
      subledger: label(line.subledger_name, line.subledger_id),
      debit: amount(line.debit, line.debit_amount),
      credit: amount(line.credit, line.credit_amount),
    })),
  };
}
