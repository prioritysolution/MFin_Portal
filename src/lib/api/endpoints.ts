import { financeApprovalBffPath, financeApprovalEndpoints } from "./finance-approval-endpoints";

/**
 * Documented Laravel API paths from apilist.txt.
 * Do not invent endpoints here.
 *
 * `bff` = same-origin Next.js route handlers the browser may call.
 * Laravel paths are only used server-side via the API client + Bearer token.
 */
export const endpoints = {
  reports: {
    groupRegister: "/api/GroupRegisterReport",
    groupMembers: "/api/GroupMemberReport",
    newCustomers: "/api/NewCustomerReport",
    savingsCollection: "/api/SavingsCollectionReport",
  },
  auth: {
    login: "/api/auth/login",
    fieldAgentLogin: "/api/auth/field-agent/login",
    changePassword: "/api/auth/change-password",
    logout: "/api/auth/logout",
    me: "/api/auth/me",
    financialCapabilities: "/api/auth/financial-capabilities",
    businessDay: "/api/auth/business-day",
  },
  /** Same-origin BFF routes (browser → Next → Laravel). */
  bff: {
    financeApproval: financeApprovalBffPath,
    virtualBank: "/api/master/virtual-ac-config",
    openingDeposits: "/api/opening/deposits",
    openingDepositCustomers: "/api/opening/deposits/customers",
    openingDepositExport: "/api/opening/deposits/export",
    openingLoans: "/api/opening/loans",
    openingLoanExport: "/api/opening/loans/export",
    openingLedgerBalances: "/api/opening/ledger-balances",
    menu: "/api/menu",
    dashboard: "/api/dashboard",
    auditLog: "/api/security/audit-log",
    smsSettings: "/api/master/sms-settings",
    whatsAppSettings: "/api/master/whatsapp-settings",
    globalSettings: "/api/master/global-settings",
    generalSettings: "/api/master/general-settings",
    acctDefault: "/api/master/acct-default",
    finYear: "/api/master/fin-year",
    holiday: "/api/master/holiday",
    center: "/api/master/center",
    operationalDays: "/api/master/operational-days",
    roleMenu: "/api/master/role-menu",
    securityPolicy: "/api/security/login-settings",
    acctCategory: "/api/master/acct-category",
    acctHead: "/api/master/acct-head",
    acctLedger: "/api/master/acct-ledger",
    acctSubledger: "/api/master/acct-subledger",
    acctSubledgerBranch: "/api/master/acct-subledger-branch",
    makerChecker: "/api/master/maker-checker",
    depositSchemes: "/api/master/deposit-schemes",
    depositSchemeCharges: "/api/master/deposit-schemes/charges",
    depositInterest: "/api/master/deposit-interest",
    depositSlabCharges: "/api/master/deposit-interest/charges",
    depositCharges: "/api/master/deposit-charges",
    loanCharges: "/api/master/loan-charges",
    loanSchemes: "/api/master/loan-schemes",
    loanSchemeCharges: "/api/master/loan-schemes/charges",
    loanRoiSlabs: "/api/master/loan-roi-slabs",
    loanEligibility: "/api/master/loan-eligibility-setup",
    applOptions: "/api/master/appl-options",
    depositAccounts: "/api/deposits/accounts",
    depositAccountCustomers: "/api/deposits/accounts/customers",
    depositAccountProducts: "/api/deposits/accounts/products",
    depositAccountMembers: "/api/deposits/accounts/members",
    depositAccountNominees: "/api/deposits/accounts/nominees",
    depositAccountSignatories: "/api/deposits/accounts/signatories",
    termDepositCalculate: "/api/deposits/accounts/term-calculate",
    termDepositFundingAccounts: "/api/deposits/accounts/term-funding-accounts",
    depositSignatoryFile: "/api/deposits/accounts/signatories/file",
    depositProductSchemes: "/api/deposits/accounts/product-schemes",
    depositAccountView: "/api/deposits/accounts/view",
    termDepositSchedule: "/api/deposits/term/schedule",
    depositAccountMemberSync: "/api/deposits/accounts/member-sync",
    supportTickets: "/api/support/tickets",
    supportRealtime: "/api/support/realtime",
    groupManagement: "/api/onboarding/group-management",
    memberRegistration: "/api/onboarding/member-registration",
    memberNominees: "/api/onboarding/member-nominees",
    member360: "/api/onboarding/member-360",
    memberLedger: "/api/deposits/member-ledger",
    memberLedgerTransactions: "/api/deposits/member-ledger/transactions",
    memberKyc: "/api/onboarding/member-kyc",
    memberKycFile: "/api/onboarding/member-kyc/file",
    groupKyc: "/api/onboarding/group-kyc",
    groupKycFile: "/api/onboarding/group-kyc/file",
    memberLocation: "/api/onboarding/member-location",
    groupMemberMapping: "/api/onboarding/group-member-mapping",
    shareSubscription: "/api/onboarding/share-subscription",
    savingsTransactions: "/api/deposits/savings-transactions",
    savingsTransactionCustomers: "/api/deposits/savings-transactions/customers",
    savingsTransactionBalance: "/api/deposits/savings-transactions/balance",
    savingsTransactionVouchers: "/api/deposits/savings-transactions/vouchers",
    savingsGroupCollection: "/api/deposits/savings-transactions/group-collection",
    savingsGroupCollectionBatchApprove: "/api/deposits/savings-transactions/group-collection/batch-approve",
    savingsInterest: "/api/deposits/interest",
    savingsCharges: "/api/deposits/charges",
    fdSettlements: "/api/deposits/fd-settlement",
    fdSettlementAccounts: "/api/deposits/fd-settlement/accounts",
    fdSettlementAccount: "/api/deposits/fd-settlement/account",
    fdSettlementCalculate: "/api/deposits/fd-settlement/calculate",
    fdSettlementActions: "/api/deposits/fd-settlement/actions",
    loanAccounts: "/api/lms/loan-accounts",
    loanApplications: "/api/los/applications",
    loanBorrowerLookup: "/api/los/borrowers",
    loanApplicationCharges: "/api/los/charges",
    loanGuarantors: "/api/los/guarantors",
    loanMortgages: "/api/los/mortgages",
    loanProjects: "/api/los/projects",
    loanDepositFreezes: "/api/los/deposit-freezes",
    loanInspections: "/api/los/inspections",
    loanSanctionPreview: "/api/los/sanction-preview",
    loanApprovals: "/api/los/approvals",
    loanDisbursements: "/api/lms/disbursements",
    loanDisbursementPreview: "/api/lms/disbursements/preview",
    loanDisbursementApprove: "/api/lms/disbursements/approve",
    loanRepaymentSchedule: "/api/lms/repayment-schedule",
  },
  menuTree: "/api/MenuTree",
  stateList: "/api/StateList",
  applOptions: {
    list: "/api/ApplOptionsList",
    batch: "/api/ApplOptionsBatch",
  },
  depositScheme: {
    list: "/api/DepositSchemeList",
    add: "/api/DepositSchemeAdd",
    edit: "/api/DepositSchemeEdit",
    status: "/api/DepositSchemeStatus",
  },
  depositAccount: {
    list: "/api/DepositAccountList",
    add: "/api/DepositAccountAdd",
    edit: "/api/DepositAccountEdit",
    status: "/api/DepositAccountStatus",
    close: "/api/DepositAccountClose",
    nomineeList: "/api/DepositNomineeList",
    nomineeAdd: "/api/DepositNomineeAdd",
    nomineeEdit: "/api/DepositNomineeEdit",
    nomineeStatus: "/api/DepositNomineeStatus",
    signatoryList: "/api/DepositSignatoryList",
    signatoryAdd: "/api/DepositSignatoryAdd",
    signatoryEdit: "/api/DepositSignatoryEdit",
    signatoryStatus: "/api/DepositSignatoryStatus",
    view: "/api/DepositAccountView",
    productSchemeList: "/api/DepositProductSchemeList",
    scheduleList: "/api/TermDepositScheduleList",
    calculate: "/api/TermDepositCalculate",
    fundingAccounts: "/api/TermDepositFundingAccounts",
    scheduleSync: "/api/TermDepositScheduleSync",
    siMandateList: "/api/TermDepositSIMandateList",
    siMandateCollect: "/api/TermDepositSIMandateCollect",
    payoutList: "/api/TermDepositPayoutList",
    payoutPay: "/api/TermDepositPayoutPay",
    memberList: "/api/DepositAccountMemberList",
    memberSync: "/api/DepositAccountMemberSync",
  },
  depositSchemeCharges: {
    list: "/api/DepositSchemeChargesList",
    add: "/api/DepositSchemeChargesAdd",
    edit: "/api/DepositSchemeChargesEdit",
    status: "/api/DepositSchemeChargesStatus",
  },
  depositSchemeSlab: {
    list: "/api/DepositSchemeSlabList",
    add: "/api/DepositSchemeSlabAdd",
    edit: "/api/DepositSchemeSlabEdit",
    status: "/api/DepositSchemeSlabStatus",
  },
  depositSlabCharges: {
    list: "/api/DepositSlabChargesList",
    add: "/api/DepositSlabChargesAdd",
    edit: "/api/DepositSlabChargesEdit",
    status: "/api/DepositSlabChargesStatus",
  },
  depositCharges: {
    list: "/api/DepositChargesList",
    add: "/api/DepositChargesAdd",
    edit: "/api/DepositChargesEdit",
    status: "/api/DepositChargesStatus",
  },
  loanCharges: {
    list: "/api/LoanChargesList",
    add: "/api/LoanChargesAdd",
    edit: "/api/LoanChargesEdit",
    status: "/api/LoanChargesStatus",
  },
  loanScheme: {
    list: "/api/LoanSchemeList",
    add: "/api/LoanSchemeAdd",
    edit: "/api/LoanSchemeEdit",
    status: "/api/LoanSchemeStatus",
  },
  loanSchemeCharges: {
    list: "/api/LoanSchemeChargesList",
    add: "/api/LoanSchemeChargesAdd",
    edit: "/api/LoanSchemeChargesEdit",
    status: "/api/LoanSchemeChargesStatus",
  },
  loanSchemeSlab: {
    list: "/api/LoanSchemeSlabList",
    add: "/api/LoanSchemeSlabAdd",
    edit: "/api/LoanSchemeSlabEdit",
    status: "/api/LoanSchemeSlabStatus",
  },
  loanEligibility: {
    list: "/api/LoanEligibilityParameterList",
    edit: "/api/LoanEligibilityParameterEdit",
    status: "/api/LoanEligibilityParameterStatus",
  },
  loanAccount: {
    list: "/api/LoanAccountList",
    add: "/api/LoanAccountAdd",
    edit: "/api/LoanAccountEdit",
    status: "/api/LoanAccountStatus",
  },
  loanBorrowerLookup: "/api/LoanBorrowerLookup",
  loanApplication: {
    list: "/api/LoanApplicationList",
    get: "/api/LoanApplicationGet",
    add: "/api/LoanApplicationAdd",
    bulkAdd: "/api/LoanApplicationBulkAdd",
    edit: "/api/LoanApplicationEdit",
    status: "/api/LoanApplicationStatus",
    timeline: "/api/LoanApplicationTimeline",
    eligibilityCheck: "/api/LoanEligibilityCheck",
  },
  loanApplicationCharge: {
    list: "/api/LoanApplicationChargeList",
    add: "/api/LoanApplicationChargeAdd",
    edit: "/api/LoanApplicationChargeEdit",
    status: "/api/LoanApplicationChargeStatus",
  },
  loanApplicationGuarantor: {
    list: "/api/LoanApplicationGuarantorList",
    add: "/api/LoanApplicationGuarantorAdd",
    edit: "/api/LoanApplicationGuarantorEdit",
    status: "/api/LoanApplicationGuarantorStatus",
  },
  loanApplicationMortgage: {
    list: "/api/LoanApplicationMortgageList",
    add: "/api/LoanApplicationMortgageAdd",
    edit: "/api/LoanApplicationMortgageEdit",
    status: "/api/LoanApplicationMortgageStatus",
  },
  loanApplicationProject: {
    list: "/api/LoanApplicationProjectList",
    add: "/api/LoanApplicationProjectAdd",
    edit: "/api/LoanApplicationProjectEdit",
  },
  loanApplicationDepositFreeze: {
    list: "/api/LoanApplicationDepositFreezeList",
    add: "/api/LoanApplicationDepositFreezeAdd",
    edit: "/api/LoanApplicationDepositFreezeEdit",
    status: "/api/LoanApplicationDepositFreezeStatus",
  },
  loanInspection: {
    list: "/api/LoanInspectionList",
    add: "/api/LoanInspectionAdd",
    edit: "/api/LoanInspectionEdit",
  },
  loanSanctionPreview: "/api/LoanSanctionPreview",
  loanApproval: {
    list: "/api/LoanApprovalList",
    add: "/api/LoanApprovalAdd",
  },
  financeApproval: financeApprovalEndpoints,
  loanDisbursement: {
    list: "/api/LoanDisbursementList",
    preview: "/api/LoanDisbursementPreview",
    add: "/api/LoanDisbursementAdd",
    approve: "/api/LoanDisbursementApprove",
  },
  loanSchedule: {
    list: "/api/LoanScheduleList",
  },
  role: {
    list: "/api/RoleList",
    add: "/api/RoleAdd",
    edit: "/api/RoleEdit",
  },
  roleMenu: {
    get: "/api/RoleMenuGet",
    assign: "/api/RoleMenuAssign",
  },
  acctCategory: {
    list: "/api/AcctCategoryList",
    add: "/api/AcctCategoryAdd",
    edit: "/api/AcctCategoryEdit",
  },
  acctHead: {
    list: "/api/AcctHeadList",
    add: "/api/AcctHeadAdd",
    edit: "/api/AcctHeadEdit",
  },
  acctLedger: {
    list: "/api/AcctLedgerList",
    add: "/api/AcctLedgerAdd",
    edit: "/api/AcctLedgerEdit",
  },
  acctSubledger: {
    list: "/api/AcctSubledgerList",
    add: "/api/AcctSubledgerAdd",
    edit: "/api/AcctSubledgerEdit",
  },
  acctSubledgerBranch: {
    list: "/api/AcctSubledgerBranchList",
    add: "/api/AcctSubledgerBranchAdd",
    edit: "/api/AcctSubledgerBranchEdit",
  },
  org: {
    get: "/api/OrgGet",
    update: "/api/OrgUpdate",
  },
  codeSeries: {
    list: "/api/CodeSeriesList",
    update: "/api/CodeSeriesUpdate",
  },
  workingHours: {
    get: "/api/WorkingHoursGet",
    update: "/api/WorkingHoursUpdate",
  },
  smsSettings: {
    get: "/api/SmsSettingsGet",
    update: "/api/SmsSettingsUpdate",
  },
  whatsAppSettings: {
    get: "/api/WhatsAppSettingsGet",
    update: "/api/WhatsAppSettingsUpdate",
  },
  /** `mst_settings_global` IDs 1–9. */
  globalSettings: {
    list: "/api/GlobalSettingsList",
    languages: "/api/GlobalSettingsLanguages",
    update: "/api/GlobalSettingsUpdate",
  },
  /** `mst_settings_general`. Contract: docs/general-settings-api.md. */
  generalSettings: {
    list: "/api/GeneralSettingsList",
    status: "/api/GeneralSettingsStatus",
    bulkStatus: "/api/GeneralSettingsBulkStatus",
  },
  /** `mst_acct_default` default GL ledger mappings. */
  acctDefault: {
    list: "/api/AcctDefaultList",
    update: "/api/AcctDefaultUpdate",
  },
  rbiLendingPolicy: {
    get: "/api/RbiLendingPolicyGet",
    update: "/api/RbiLendingPolicyUpdate",
  },
  branch: {
    list: "/api/BranchList",
    add: "/api/BranchAdd",
    edit: "/api/BranchEdit",
  },
  staff: {
    list: "/api/StaffList",
    add: "/api/StaffAdd",
    edit: "/api/StaffEdit",
    fieldStatus: "/api/StaffFieldStatus",
    staffModuleList: "/api/StaffModuleList",
    staffModuleSave: "/api/StaffModuleSave",
    designationList: "/api/DesignationList",
    moduleAccessList: "/api/ModuleAccessList",
  },
  auditLog: {
    list: "/api/AuditLogList",
  },
  securityPolicy: {
    get: "/api/SecurityPolicyGet",
    update: "/api/SecurityPolicyUpdate",
  },
  finYear: {
    list: "/api/FinYearGet",
    update: "/api/FinYearUpdate",
  },
  holiday: {
    list: "/api/HolidayGet",
    update: "/api/HolidayUpdate",
    copyNextYear: "/api/HolidayCopyNextYear",
    delete: "/api/HolidayDelete",
  },
  center: {
    list: "/api/CenterList",
    add: "/api/CenterAdd",
    edit: "/api/CenterEdit",
  },
  group: {
    list: "/api/GroupList",
    add: "/api/GroupAdd",
    edit: "/api/GroupEdit",
    status: "/api/GroupStatus",
  },
  member: {
    list: "/api/MemberList",
    add: "/api/MemberAdd",
    edit: "/api/MemberEdit",
    status: "/api/MemberStatus",
    nomineeList: "/api/MemberNomineeList",
  },
  member360: {
    get: "/api/Member360Get",
  },
  memberLedger: {
    accounts: "/api/MemberLedger",
    savingsTransactions: "/api/MemberLedgerSavingsTransactions",
    termTransactions: "/api/MemberLedgerTermTransactions",
  },
  memberLocation: {
    list: "/api/MemberLocationList",
    add: "/api/MemberLocationAdd",
    edit: "/api/MemberLocationEdit",
    geoVerify: "/api/MemberLocationGeoVerify",
    status: "/api/MemberLocationStatus",
  },
  memberKyc: {
    list: "/api/MemberKycList",
    add: "/api/MemberKycAdd",
    edit: "/api/MemberKycEdit",
    verify: "/api/MemberKycVerify",
    status: "/api/MemberKycStatus",
    fileUpload: "/api/MemberKycFileUpload",
    fileGet: "/api/MemberKycFileGet",
  },
  /** Contract: docs/group-kyc-api.md. Not yet in apilist.txt. */
  groupKyc: {
    list: "/api/GroupKycList",
    add: "/api/GroupKycAdd",
    edit: "/api/GroupKycEdit",
    verify: "/api/GroupKycVerify",
    status: "/api/GroupKycStatus",
  },
  memberGroup: {
    list: "/api/MemberGroupList",
    check: "/api/MemberGroupCheck",
    assign: "/api/MemberGroupAssign",
    reassign: "/api/MemberGroupReassign",
    edit: "/api/MemberGroupEdit",
    exit: "/api/MemberGroupExit",
  },
  savingsTransaction: {
    list: "/api/SavingsTransactionList",
    add: "/api/SavingsTransactionAdd",
    approve: "/api/SavingsTransactionApprove",
    customerList: "/api/SavingsCustomerList",
    balance: "/api/SavingsAccountBalance",
    voucherPost: "/api/SavingsTransactionVoucherPost",
    groupMembers: "/api/SavingsGroupCollectionMembers",
    groupDeposit: "/api/SavingsGroupCollectionDeposit",
    groupWithdrawal: "/api/SavingsGroupCollectionWithdrawal",
    groupBatch: "/api/SavingsGroupCollectionBatch",
    groupBatchApprove: "/api/SavingsGroupCollectionBatchApprove",
    groupBatchList: "/api/SavingsGroupCollectionBatchList",
  },
  /** Contract: docs/savings-interest-api.md. */
  savingsInterest: {
    calculate: "/api/SavingsInterestCalculate",
    post: "/api/SavingsInterestPost",
  },
  /** Contract: docs/savings-charges-api.md. */
  savingsCharges: {
    calculate: "/api/SavingsChargeCalculate",
    post: "/api/SavingsChargePost",
  },
  /** Contract: docs/fd-settlement-api.md. Not yet in apilist.txt. */
  tdSettlement: {
    accountList: "/api/TdSettlementAccountList",
    accountGet: "/api/TdSettlementAccountGet",
    calculate: "/api/TdSettlementCalculate",
    list: "/api/TdSettlementList",
    save: "/api/TdSettlementSave",
    approve: "/api/TdSettlementApprove",
    post: "/api/TdSettlementPost",
  },
  /** Contract: docs/share-subscription-api.md. Not yet in apilist.txt. */
  shareSubscription: {
    list: "/api/ShareSubscriptionList",
    add: "/api/ShareSubscriptionAdd",
    edit: "/api/ShareSubscriptionEdit",
    approve: "/api/ShareSubscriptionApprove",
    holding: "/api/ShareHoldingGet",
  },
  operationalDays: {
    list: "/api/OperationalDaysList",
    add: "/api/OperationalDaysAdd",
    edit: "/api/OperationalDaysEdit",
    bulkSave: "/api/OperationalDaysBulkSave",
  },
  makerChecker: {
    list: "/api/MakerCheckerList",
    add: "/api/MakerCheckerAdd",
    edit: "/api/MakerCheckerEdit",
  },
  /** Contract: docs/dashboard-api.md. */
  openingDeposit: {
    customers: "/api/OpeningDepositCustomerList",
    list: "/api/OpeningDepositDraftList",
    add: "/api/OpeningDepositDraftAdd",
    edit: "/api/OpeningDepositDraftEdit",
    delete: "/api/OpeningDepositDraftDelete",
    export: "/api/OpeningDepositDraftExport",
    finalize: "/api/OpeningDepositDraftFinalize",
  },
  openingLoan: {
    list: "/api/OpeningLoanDraftList",
    add: "/api/OpeningLoanDraftAdd",
    edit: "/api/OpeningLoanDraftEdit",
    delete: "/api/OpeningLoanDraftDelete",
    export: "/api/OpeningLoanDraftExport",
    finalize: "/api/OpeningLoanDraftFinalize",
  },
  openingLedgerBalance: {
    list: "/api/OpeningLedgerBalanceList",
    add: "/api/OpeningLedgerBalanceAdd",
    edit: "/api/OpeningLedgerBalanceEdit",
    save: "/api/OpeningLedgerBalanceSave",
    delete: "/api/OpeningLedgerBalanceDelete",
  },
  virtualBank: {
    banks: "/api/VirtualBankList",
    configs: "/api/VirtualBankConfigList",
    configEditDetails: "/api/VirtualBankConfigEditDetails",
    configReveal: "/api/VirtualBankConfigReveal",
    configAdd: "/api/VirtualBankConfigAdd",
    configEdit: "/api/VirtualBankConfigEdit",
    qr: "/api/VirtualBankConfigQr",
    mappings: "/api/VirtualBankMappingList",
    mappingAdd: "/api/VirtualBankMappingAdd",
    mappingEdit: "/api/VirtualBankMappingEdit",
  },
  dashboard: {
    get: "/api/DashboardGet",
  },
  /**
   * Paths are appended to SUPPORT_API_URL (`http://host/api`).
   * Raise, list, detail, messages, and realtime use the project key or the client token.
   * The API secret is not sent.
   */
  supportTicket: {
    list: "/integrations/redirect/tickets",
    add: "/integrations/tickets",
    redirectAdd: "/integrations/redirect/tickets",
    one: "/integrations/redirect/tickets",
    realtime: "/integrations/redirect/realtime",
    realtimeAuth: "/integrations/redirect/realtime/auth",
  },
} as const;

/** Normalize a path to always start with `/`. */
export function toApiPath(path: string): string {
  if (!path) {
    throw new Error("API path must be a non-empty string");
  }
  return path.startsWith("/") ? path : `/${path}`;
}

/**
 * Join base URL and path without duplicating slashes.
 * Does not append query strings — use the API client `searchParams` option.
 */
export function joinApiUrl(baseUrl: string, path: string): string {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  const normalizedPath = toApiPath(path);
  return `${normalizedBase}${normalizedPath}`;
}
