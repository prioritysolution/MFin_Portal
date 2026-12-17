/**
 * Scope-aware in-memory TTL policies for non-sensitive master lookup data.
 * Volatile financial records (balances, KYC docs, transactions, approvals) use TTL = 0.
 */
export const MASTER_CACHE_TTL = {
  branch: 180_000,
  center: 180_000,
  applOptions: 600_000,
  states: 900_000,
  finYear: 300_000,
  staff: 120_000,
  depositProducts: 120_000,
  depositSchemes: 120_000,
  loanPurposes: 120_000,
  loanSchemes: 120_000,
  acctCategory: 180_000,
  acctHead: 180_000,
  organization: 300_000,
} as const;

export const MASTER_CACHE_PREFIX = {
  branch: "master:branch:*",
  center: "master:center:*",
  applOptions: "master:appl-options*",
  states: "master:states:*",
  finYear: "master:fin-year:*",
  staff: "master:staff:*",
  depositProducts: "deposits:products:*",
  depositProductSchemes: "deposits:product-schemes:*",
  depositSchemes: "master:deposit-schemes:*",
  loanPurposes: "master:loan-purposes:*",
  loanSchemes: "master:loan-schemes:*",
  loanSchemeCharges: "master:loan-scheme-charges:*",
  acctCategory: "master:acct-category:*",
  acctHead: "master:acct-head:*",
  acctLedger: "master:acct-ledger:*",
  organization: "master:organization",
} as const;
