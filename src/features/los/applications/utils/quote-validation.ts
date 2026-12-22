import type { LoanApplicationQuote, LoanApplicationQuoteInput } from "../../types/los.types";
import { loanFeeStage } from "../../utils/loan-fees";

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
  const stages = { application: 0, sanction: 0, disbursement: 0 };
  for (const fee of quote.fees) {
    const stage = loanFeeStage(fee.deduct_during_cd);
    if (!stage) return fail("unknownChargeStage");
    if (paise(fee.charge_amount) + paise(fee.tax_amount) - paise(fee.waived_amount ?? 0) !== paise(fee.total_charge)) return fail("feeMismatch");
    stages[stage] += paise(fee.total_charge);
  }
  const upfront = stages.application + stages.sanction;
  const totalFees = upfront + stages.disbursement;
  const principalAmount = paise(quote.principal_amount);
  const stagedFees = quote.upfront_payment_total != null || quote.apr_net_amount != null;
  if (stages.application !== paise(quote.application_charges_total) || stages.sanction !== paise(quote.sanction_charges_total) ||
      stages.disbursement !== paise(quote.disbursement_charges_total) || totalFees !== paise(quote.total_charges) ||
      (quote.upfront_payment_total != null && paise(quote.upfront_payment_total) !== upfront) ||
      (quote.apr_net_amount != null && paise(quote.apr_net_amount) !== Math.max(0, principalAmount - totalFees)) ||
      paise(quote.net_disbursal_amount) !== Math.max(0, principalAmount - (stagedFees ? stages.disbursement : totalFees))) return fail("feeMismatch");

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
  const totalRepayment = rows.reduce((sum, row) => sum + paise(row.total_due), 0);
  if (paise(rows[rows.length - 1].closing_principal) !== 0 || principal !== paise(quote.principal_amount) || interest !== paise(quote.total_interest) || totalRepayment !== paise(quote.total_repayable) || paise(rows[rows.length - 1].total_due) !== paise(quote.final_installment_amount)) return fail("scheduleMismatch");
  return { error: null, scheduleComplete: quote.schedule_complete === true && quote.schedule_installment_count === rows.length && quote.schedule_expected_count === expectedCount };
}
