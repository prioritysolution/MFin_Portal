export type SiRow = {
  scheduleId: number; accountId: number; accountNo: string; holderName: string; branchName: string;
  schemeName: string; savingsAccountNo: string; savingsActive: boolean; installmentNo: number;
  dueDate: string; installmentAmount: string; paidAmount: string; outstandingAmount: string;
  paidDate: string; overdueDays: number; status: string; transactionStatus: number | null;
  voucherNo: string; depositTransactionId: number | null;
};
export type SiList = {
  items: SiRow[];
  meta: { page: number; perPage: number; total: number; lastPage: number;
    amounts: { scheduled: string; paid: string; outstanding: string } };
};
