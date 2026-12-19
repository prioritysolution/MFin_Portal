/** ApplOptions group for Figure_Cd on both charge sections. */
export const CHARGE_FIGURE_OPT_GRP_ID = 16;

/** ApplOptions group for Charges_During_Cd on deposit charges. */
export const DEPOSIT_CHARGES_DURING_OPT_GRP_ID = 15;

/** ApplOptions group for Charges_During_Cd on loan charges. */
export const LOAN_CHARGES_DURING_OPT_GRP_ID = 23;

/** ApplOptions group for deposit charge types. */
export const DEPOSIT_CHARGE_TYPE_OPT_GRP_ID = 51;

/** Opt_Code in group 16: fixed amount. */
export const FIGURE_FIXED_OPT_CODE = 1;

/** Opt_Code in group 16: percentage. Rate cannot exceed 100. */
export const FIGURE_PERCENT_OPT_CODE = 2;

/** Basundhara option code in group 51 for inactive account activation charges. */
export const DEPOSIT_INACTIVE_ACTIVATION_TYPE_CODE = 13;

/** Basundhara option code in group 51 for dormant account activation charges. */
export const DEPOSIT_DORMANT_ACTIVATION_TYPE_CODE = 14;

/** Deposit charge types that use minimum balance and period-in-days rules instead of max amount. */
export function isDepositThresholdChargeType(typeCd: number | null | undefined): boolean {
  return (
    typeCd === DEPOSIT_INACTIVE_ACTIVATION_TYPE_CODE ||
    typeCd === DEPOSIT_DORMANT_ACTIVATION_TYPE_CODE
  );
}
