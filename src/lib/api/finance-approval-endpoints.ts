export const financeApprovalBffPath = "/api/finance-approval";

export const financeApprovalEndpoints = {
  memberKyc: {
    list: "/api/ApprovalMemberKycList",
    action: "/api/ApprovalMemberKycAction",
    file: "/api/ApprovalMemberKycFileGet",
  },
  groupKyc: { list: "/api/ApprovalGroupKycList", action: "/api/ApprovalGroupKycAction" },
  loan: { list: "/api/ApprovalLoanList", action: "/api/ApprovalLoanAction", preview: "/api/ApprovalLoanPreview" },
  voucher: { list: "/api/ApprovalVoucherList", action: "/api/ApprovalVoucherAction", details: "/api/ApprovalVoucherDetails" },
  banking: { list: "/api/ApprovalBankingList", action: "/api/ApprovalBankingAction", details: "/api/ApprovalBankingDetails" },
  investment: { list: "/api/ApprovalInvestmentList", action: "/api/ApprovalInvestmentAction", details: "/api/ApprovalInvestmentDetails" },
  borrowings: { list: "/api/ApprovalBorrowingsList", action: "/api/ApprovalBorrowingsAction", details: "/api/ApprovalBorrowingsDetails" },
  membershipList: "/api/ApprovalMembershipList",
  membershipAction: "/api/ApprovalMembershipAction",
  depositList: "/api/ApprovalDepositList",
  depositAction: "/api/ApprovalDepositAction",
  depositBatchDetails: "/api/ApprovalDepositBatchDetails",
  depositBatchAction: "/api/ApprovalDepositBatchAction",
  list: "/api/FinanceApprovalList",
  action: "/api/FinanceApprovalAction",
} as const;
