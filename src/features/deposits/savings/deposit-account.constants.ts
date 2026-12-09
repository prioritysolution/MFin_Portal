export const SAVINGS_DEPOSIT_TYPE = 1;
export const TERM_DEPOSIT_TYPE = 2;
export const OPT_DEPOSIT_TYPE = 3;
export const CUST_TYPE_GROUP = 1;
export const CUST_TYPE_INDIVIDUAL = 2;
export const PROD_TYPE_INDIVIDUAL = 1;
export const PROD_TYPE_GROUP = 2;
export const PROD_TYPE_CURRENT = 3;
export const OP_MODE_SINGLE = 1;
export const OP_MODE_JOINTLY = 2;
export const OP_MODE_EITHER = 3;
export const OP_MODE_ANY = 4;
export const OP_MODE_SIGNATORY = 5;
export const STATUS_ACTIVE = 1;
export const STATUS_INOPERATIVE = 2;
export const STATUS_FREEZED = 4;
export const STATUS_KYC_PENDING = 7;
export const SPECIAL_NORMAL = 1;
export const SPECIAL_SENIOR = 2;
export const SPECIAL_OTHERS = 6;
export const PAYMENT_MODE_CASH = 1;
export const PAYMENT_MODE_BANK_TRANSFER = 3;
export const PAYMENT_MODE_SB_ACCOUNT = 4;
export const SB_PAYMENT_MODES = [
  PAYMENT_MODE_CASH,
  PAYMENT_MODE_BANK_TRANSFER,
] as const;
export const TD_PAYMENT_MODES = [
  PAYMENT_MODE_CASH,
  PAYMENT_MODE_BANK_TRANSFER,
  PAYMENT_MODE_SB_ACCOUNT,
] as const;
export const UTR_PATTERN = /^[A-Za-z0-9][A-Za-z0-9/-]{0,24}$/;
export const TD_PROD_DAILY = 1;
export const TD_PROD_RECURRING = 2;
export const MATU_INS_RENEW_PAY_INTEREST = 1;
export const MATU_INS_PAY_TO_SB = 4;

export const OPT_OP_MODE = 9;
export const OPT_SPECIAL = 11;
export const OPT_MATURITY_INSTRUCTION = 13;
export const OPT_STATUS = 14;
export const OPT_CUST_TYPE = 34;
export const OPT_PAYMENT_MODE = 41;

export const GROUP_OP_MODES = [OP_MODE_SINGLE, OP_MODE_SIGNATORY] as const;
export const GROUP_SPECIAL = [SPECIAL_NORMAL, SPECIAL_OTHERS] as const;
