import type { LoanApplicationQuote, LoanApplicationQuoteInput } from "../../types/los.types";

export type QuoteValidationError = "termsMismatch" | "unknownChargeStage" | "feeMismatch" | "scheduleMismatch";
export type QuoteValidation = { error: QuoteValidationError | null; scheduleComplete: boolean };

export async function verifyQuoteUnchanged(input: LoanApplicationQuoteInput, original: LoanApplicationQuote, fetchQuote: (input: LoanApplicationQuoteInput) => Promise<LoanApplicationQuote>): Promise<boolean> {
  const fresh = await fetchQuote(input);
  return JSON.stringify(fresh) === JSON.stringify(original);
}

// API amounts are expressed to two decimal places. Compare integer paise;
// do not estimate a missing schedule or recalculate interest.
const paise = (amount: number) => Math.round(amount * 100);

export function validateLoanQuote(quote: LoanApplicationQuote, input: LoanApplicationQuoteInput, slabId: number, scheduleCode: number): QuoteValidation {
  const fail = (error: QuoteValidationError): QuoteValidation => ({ error, scheduleComplete: false });
  if (quote.scheme_id !== input.scheme_id || quote.slab_id !== slabId || quote.repay_schedule_cd !== scheduleCode || quote.repay_duration_cd !== input.repay_duration_cd || quote.principal_amount !== input.appl_amount || quote.tenure !== input.appl_tenure || quote.tenure > quote.slab_max_duration) return fail("termsMismatch");
  const pair = scheduleCode === 1 ? 1 : scheduleCode === 2 ? 2 : scheduleCode === 3 || scheduleCode === 4 ? 4 : null;
  if (pair == null || pair !== input.repay_duration_cd) return fail("termsMismatch");
  const stages = [0, 0, 0];
  for (const fee of quote.fees) {
    const stage = fee.deduct_during_cd === 1 ? 0 : fee.deduct_during_cd === 2 || fee.deduct_during_cd === 3 ? 1 : fee.deduct_during_cd === 4 || fee.deduct_during_cd === 5 ? 2 : -1;
    if (stage < 0) return fail("unknownChargeStage");
    if (paise(fee.charge_amount) + paise(fee.tax_amount) !== paise(fee.total_charge)) return fail("feeMismatch");
    stages[stage] += paise(fee.total_charge);
  }
  if (stages[0] !== paise(quote.application_charges_total) || stages[1] !== paise(quote.sanction_charges_total) || stages[2] !== paise(quote.disbursement_charges_total) || stages.reduce((a, b) => a + b, 0) !== paise(quote.total_charges) || paise(quote.net_disbursal_amount) !== Math.max(0, paise(quote.principal_amount) - paise(quote.total_charges))) return fail("feeMismatch");

  const rows = quote.schedule_preview;
  const expectedCount =
    quote.schedule_kind === "interest_only_balloon"
      ? input.appl_tenure
      : scheduleCode === 4
        ? 1
        : input.appl_tenure;
  if ((quote.schedule_installment_count != null && quote.schedule_installment_count !== rows.length) || (quote.schedule_expected_count != null && quote.schedule_expected_count !== expectedCount)) return fail("scheduleMismatch");
  if (rows.length > expectedCount || (quote.schedule_complete != null && quote.schedule_complete !== (rows.length === expectedCount))) return fail("scheduleMismatch");
  if (rows.some((row, index) => row.installment_no !== index + 1 || paise(row.opening_principal) !== (index === 0 ? paise(quote.principal_amount) : paise(rows[index - 1].closing_principal)) || paise(row.opening_principal) - paise(row.principal_due) !== paise(row.closing_principal) || paise(row.principal_due) + paise(row.interest_due) !== paise(row.total_due) || (index > 0 && row.due_date < rows[index - 1].due_date))) return fail("scheduleMismatch");
  if (rows.length && quote.first_due_date != null && rows[0].due_date !== quote.first_due_date) return fail("scheduleMismatch");
  if (rows.length !== expectedCount) return { error: null, scheduleComplete: false };
  if (quote.final_due_date != null && rows[rows.length - 1].due_date !== quote.final_due_date) return fail("scheduleMismatch");
  const principal = rows.reduce((sum, row) => sum + paise(row.principal_due), 0);
  const interest = rows.reduce((sum, row) => sum + paise(row.interest_due), 0);
  const total = rows.reduce((sum, row) => sum + paise(row.total_due), 0);
  if (paise(rows[rows.length - 1].closing_principal) !== 0 || principal !== paise(quote.principal_amount) || interest !== paise(quote.total_interest) || total !== paise(quote.total_repayable) || paise(rows[rows.length - 1].total_due) !== paise(quote.final_installment_amount)) return fail("scheduleMismatch");
  return { error: null, scheduleComplete: quote.schedule_complete === true && quote.schedule_installment_count === rows.length && quote.schedule_expected_count === expectedCount };
}
