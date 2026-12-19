import { fetchLoanAccountDetail, fetchLoanBook } from '@/features/lms/loan-book/services/loan-book-client';
import { fetchLoanAccounts } from '@/features/lms/loan-accounts/services/loan-account-client';
import { fetchRepaymentSchedule } from '@/features/lms/repayment-schedule/services/repayment-schedule-client';
import { fetchLoanApplicationTimeline } from '@/features/los/services/los-client';

const readers = { fetchLoanAccountDetail, fetchLoanBook, fetchLoanAccounts, fetchRepaymentSchedule, fetchLoanApplicationTimeline };

/** Read only: safe to retry after a successful financial mutation. */
export async function readRescheduledAccount(id: number, api: typeof readers = readers) {
  if (!Number.isInteger(id) || id < 1) throw new Error('Invalid loan account');
  const [detail, , , accounts] = await Promise.all([
    api.fetchLoanAccountDetail(id), api.fetchRepaymentSchedule({ loanAccountId: id }),
    api.fetchLoanBook({ loan_account_id: id }), api.fetchLoanAccounts({ loanAccountId: id }),
  ]);
  if (detail.loan_account_id !== id) throw new Error('Loan account mismatch');
  const account = accounts.items.find((item) => item.loanAccountId === id);
  if (!account) throw new Error('Loan account unavailable');
  if (!Number.isInteger(detail.application_id) || detail.application_id < 1) throw new Error('Application unavailable');
  await api.fetchLoanApplicationTimeline(detail.application_id);
  return account;
}
