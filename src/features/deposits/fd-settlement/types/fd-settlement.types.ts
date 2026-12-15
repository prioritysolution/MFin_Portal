export type SchemeCode = "FD" | "MIS" | "OTHER";

export type AccountStatus = "active" | "matured" | "closed" | "settled";

export type KycState = "verified" | "due" | "restricted";

export type HoldingMode = "single" | "joint" | "eitherOrSurvivor";

export type SettlementType = "maturity" | "premature" | "renewal";
export type SettlementSection = "settlement" | "renewal" | "closed";

export type ReasonCode = "customer" | "financial" | "other";

export type PaymentMode = "savings" | "neft" | "cheque" | "cash";

export type RequestStatus =
  | "draft"
  | "pending"
  | "rejected"
  | "approved"
  | "settled";

export type RestrictionCode = "lien" | "settled" | "kyc";

export type AccountStatusFilter = AccountStatus | "activeMatured" | "all";

export type SettlementQuote = {
  settlementDate: string;
  settlementType: SettlementType | null;
  appliedSlab?: Record<string, unknown> | null;
  renewal: {
    principal: number;
    payout: number;
    terms?: Record<string, unknown> | null;
    slab?: Record<string, unknown> | null;
  } | null;
  warning?: string;
  quoteId: string;
  expiresOn: string;
  principal: number;
  interest: number;
  overdueInterest: number;
  interestRecovery: number;
  penalty: number;
  tds: number;
  otherDeductions: number;
  netPayable: number;
  chargeContext?: { slabId: number | null; bandId: number | null; revision: number | null; chargeId: number | null; penaltyRate: number | null; overdueDays: number | null; overdueRate: number | null; overdueBaseAmount: number | null; interestMethod: number | null; interestMethodDesc: string | null; baseRate: number | null; rateSlabId: number | null; savingsRateAccountId: number | null; penaltyBaseAmount: number | null; penaltyBasis: string | null; defaultPenaltyRate: number | null; penaltyRateOverride: number | null; openingSlabId: number | null } | null;
};

export type MisDetails = {
  monthlyInterest: number;
  lastPaidDate: string;
  totalInterestPaid: number;
  unpaidInstallments: number;
  pendingInterest: number;
  recoverableExcess: number;
};

export type LinkedSavingsAccount = {
  accountId: number;
  accountNo: string;
  name: string;
};

export type SettlementAccount = {
  isRenewable: boolean;
  productName: string;
  schemeCode: string;
  maturityInstruction: number | null;
  confirmedTerms: Record<string, unknown> | null;
  openingSlab: Record<string, unknown> | null;
  period: [number | null, number | null, number | null];
  installmentCount: number | null;
  payoutSavingsAccounts: LinkedSavingsAccount[];
  currentBalance?: number | null;
  maturityAmount?: number | null;
  elapsedDays?: number | null;
  elapsedMonths?: number | null;
  lockEndDate?: string;
  defaultSettlementDate?: string;
  serverDatetime?: string;
  canOverridePenaltyRate?: boolean;
  canSettleDuringLock?: boolean;
  id: number;
  accountNumber: string;
  customerName: string;
  customerId: string;
  kyc: KycState;
  holding: HoldingMode;
  branchId: number | null;
  branchName: string;
  scheme: SchemeCode;
  schemeName: string;
  status: AccountStatus;
  principal: number;
  ratePercent: number;
  openDate: string;
  maturityDate: string;
  tenureMonths: number;
  payoutFrequency: "cumulative" | "periodic";
  eligible: boolean;
  restriction: RestrictionCode | null;
  permittedTypes: SettlementType[];
  paymentMethods: PaymentMode[];
  linkedAccount: LinkedSavingsAccount | null;
  mis: MisDetails | null;
};

export type SettlementRequest = {
  savingsAccountId: number | null;
  penaltyRateOverride: number | null;
  payoutAmount: number | null;
  renewalId: number | null;
  renewalAmount: number | null;
  renewalRate: number | null;
  renewedMaturityDate: string;
  renewedMaturityAmount: number | null;
  id: number;
  accountId: number;
  accountNumber: string;
  customerName: string;
  branchName: string;
  status: RequestStatus;
  settlementType: SettlementType;
  settlementDate: string;
  reason: ReasonCode | "";
  closeReason: string;
  remarks: string;
  paymentMode: PaymentMode | "";
  beneficiaryAccount: string;
  beneficiaryName: string;
  ifsc: string;
  chequeRef: string;
  documentName: string;
  rejectionReason: string;
  receiptRef: string;
  netPayable: number | null;
  quote: SettlementQuote | null;
};

export type SettlementAccountDetail = {
  account: SettlementAccount;
  openRequest: SettlementRequest | null;
  settledRequest: SettlementRequest | null;
};

export type SettlementDraft = {
  savingsAccountId: string;
  penaltyRateOverride: string;
  settlementType: SettlementType | "";
  settlementDate: string;
  reason: string;
  remarks: string;
  paymentMode: PaymentMode | "";
  beneficiaryAccount: string;
  beneficiaryName: string;
  ifsc: string;
  chequeRef: string;
  verified: boolean;
  documentName: string;
};

export type ListMeta = {
  total: number;
  page: number;
  perPage: number;
  lastPage: number;
};

export type ListResult<T> = {
  items: T[];
  meta: ListMeta | null;
};

export type SettlementAccountQuery = {
  section?: SettlementSection;
  productTypeCd?: number;
  schemeId?: number;
  customerTypeCd?: number;
  page?: number;
  perPage?: number;
  scheme?: SchemeCode;
  keyword?: string;
  branchId?: number;
  status?: AccountStatusFilter;
};

export type SettlementRequestQuery = {
  page?: number;
  perPage?: number;
  view?: "pending" | "settled";
  branchId?: number;
};

export type SettlementCalculateInput = {
  penaltyRateOverride?: number;
  accountId: number;
  settlementType: SettlementType;
  settlementDate?: string;
};

export type SettlementSaveInput = {
  penaltyRateOverride?: number;
  settlementId?: number;
  accountId: number;
  submit: boolean;
  settlementType: SettlementType;
  settlementDate: string;
  reason?: ReasonCode;
  closeReason?: string;
  remarks?: string;
  paymentMode?: PaymentMode;
  sbAccountId?: number;
  beneficiaryAccount?: string;
  beneficiaryName?: string;
  ifsc?: string;
  chequeRef?: string;
  netPayable?: number;
  quoteId?: string;
};

export type SettlementActionInput =
  | { action: "approve"; settlementId: number }
  | { action: "reject"; settlementId: number; reason: string }
  | { action: "post"; settlementId: number };
