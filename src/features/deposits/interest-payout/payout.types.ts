export type PayoutRow = {
  payoutId: number; accountId: number; accountNo: string; holderName: string;
  schemeName: string; principal: number | null; dueDate: string; amount: number;
  paidDate: string; paidAt: string; renewalDate: string; savingsAccount: string;
  status: string; statusCode: number; payable: boolean; voucherNo: string;
};

export type PayoutList = {
  items: PayoutRow[];
  meta: { total: number; page: number; perPage: number; lastPage: number;
    amounts: { total: string; paid: string; unpaid: string; due: string } };
};
