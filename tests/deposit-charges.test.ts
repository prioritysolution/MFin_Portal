import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEPOSIT_DORMANT_ACTIVATION_TYPE_CODE,
  DEPOSIT_INACTIVE_ACTIVATION_TYPE_CODE,
} from "@/features/master/charges-setup/constants";
import {
  mapChargeSetupDto,
  mapChargeSetupSaveToDto,
} from "@/features/master/charges-setup/mappers/charges-setup.mapper";
import { chargeSetupSaveInputSchema } from "@/features/master/charges-setup/schemas/charges-setup.schema";
import {
  mapChargeServerFieldErrors,
  normalizeChargePostPayload,
} from "@/features/master/charges-setup/services/charges-setup.payload";
import { parseDepositSchemeChargeRow } from "@/features/master/deposit-schemes/mappers/deposit-schemes.mapper";

describe("Deposit & Loan Charges API Contract, Mappers, and Validation", () => {
  it("maps Deposit list DTO including type_cd, type_desc, and min_balance/period_based while omitting maxAmount", () => {
    const mapped = mapChargeSetupDto(
      {
        charge_id: 4,
        charge_name: "SMS Alert Charge",
        type_cd: 11,
        type_desc: "SMS Alert Charge",
        charge_rate: "2.5",
        figure_cd: 2,
        figure_desc: "Percentage (%)",
        min_balance: "500.00",
        period_based: 30,
        tax_prcent: 18,
        charges_during_cd: 3,
        charges_during_desc: "Month End",
        charges_gl: 1,
        charges_gl_code: "LD-0005",
        charges_gl_name: "SMS Charges Income",
        is_active: true,
        created_by: 1,
        created_at: "30/09/2026 15:26:47",
      },
      "deposit",
    );

    assert.ok(mapped);
    assert.equal(mapped.chargeId, 4);
    assert.equal(mapped.chargeName, "SMS Alert Charge");
    assert.equal(mapped.chargeType, 11);
    assert.equal(mapped.chargeTypeDesc, "SMS Alert Charge");
    assert.equal(mapped.chargeRate, 2.5);
    assert.equal(mapped.figureCd, 2);
    assert.equal("maxAmount" in mapped, false);
    assert.equal(mapped.minBalance, 500);
    assert.equal(mapped.periodBased, 30);
    assert.equal(mapped.taxPercent, 18);
    assert.equal(mapped.duringCd, 3);
    assert.equal(mapped.chargesGl, 1);
    assert.equal(mapped.isActive, true);
  });

  it("supports deposit inactive (13) and dormant (14) selection create, edit, and reopening with min_balance/period_based and omitted max_amount", () => {
    assert.equal(DEPOSIT_INACTIVE_ACTIVATION_TYPE_CODE, 13);
    assert.equal(DEPOSIT_DORMANT_ACTIVATION_TYPE_CODE, 14);

    // 1. Create with dormant type_cd = 14 (submitted using opt_code, never option_id; max_amount omitted)
    const createDto = mapChargeSetupSaveToDto("deposit", {
      chargeName: "Dormant Activation Fee",
      chargeType: DEPOSIT_DORMANT_ACTIVATION_TYPE_CODE,
      chargeRate: 100,
      figureCd: 1,
      minBalance: 500,
      periodBased: 90,
      taxPercent: 18,
      duringCd: 1,
      chargesGl: 2,
      isActive: true,
    });
    assert.equal(createDto.type_cd, 14);
    assert.equal(createDto.charges_during_cd, 1);
    assert.equal("max_amount" in createDto, false);
    assert.equal(createDto.min_balance, 500);
    assert.equal(createDto.period_based, 90);

    // 2. Reopen saved record (server omits max_amount and echoes persisted type_cd and threshold fields)
    const reopened = mapChargeSetupDto(
      {
        charge_id: 19,
        charge_name: "Dormant Activation Fee",
        type_cd: 14,
        type_desc: "Dormant Account Activation Charge",
        charge_rate: "100.00",
        figure_cd: 1,
        figure_desc: "Fixed",
        min_balance: "1000.00",
        period_based: 90,
        tax_prcent: "18.00",
        charges_during_cd: 1,
        charges_during_desc: "On Event",
        charges_gl: 2,
        is_active: true,
      },
      "deposit",
    );
    assert.ok(reopened);
    assert.equal(reopened.chargeType, 14);
    assert.equal("maxAmount" in reopened, false);
    assert.equal(reopened.minBalance, 1000);
    assert.equal(reopened.periodBased, 90);

    // 3. Edit switching to inactive (13): min_balance/period_based forwarded, max_amount omitted
    const editSwitched = mapChargeSetupSaveToDto("deposit", {
      chargeId: reopened.chargeId,
      chargeName: reopened.chargeName,
      chargeType: DEPOSIT_INACTIVE_ACTIVATION_TYPE_CODE,
      chargeRate: reopened.chargeRate ?? 0,
      figureCd: reopened.figureCd ?? 1,
      minBalance: reopened.minBalance,
      periodBased: 30,
      taxPercent: reopened.taxPercent,
      duringCd: reopened.duringCd ?? 1,
      chargesGl: reopened.chargesGl,
      isActive: reopened.isActive,
    });
    assert.equal(editSwitched.charge_id, 19);
    assert.equal(editSwitched.type_cd, 13);
    assert.equal("max_amount" in editSwitched, false);
    assert.equal(editSwitched.min_balance, 1000);
    assert.equal(editSwitched.period_based, 30);

    // 4. Edit switching away from 13/14 to another type: omits min_balance/period_based and max_amount
    const editOtherType = mapChargeSetupSaveToDto("deposit", {
      chargeId: reopened.chargeId,
      chargeName: reopened.chargeName,
      chargeType: 5,
      chargeRate: 50,
      figureCd: 1,
      maxAmount: 100,
      minBalance: 1000,
      periodBased: 30,
      taxPercent: 18,
      duringCd: 1,
      chargesGl: 2,
      isActive: true,
    });
    assert.equal(editOtherType.type_cd, 5);
    assert.equal("max_amount" in editOtherType, false);
    assert.equal("min_balance" in editOtherType, false);
    assert.equal("period_based" in editOtherType, false);
  });

  it("omits unused fields on compact DepositSchemeCharges and never maps max_amount", () => {
    const compact = parseDepositSchemeChargeRow({
      id: 1,
      scheme_id: 1,
      scheme_code: "DS-0003",
      scheme_name: "Regular Savings",
      charges_id: 4,
      charge_name: "SMS Alert Charge",
      charge_rate: 2.5,
      figure_cd: 2,
      figure_desc: "Percentage (%)",
      charge_is_active: true,
      is_active: true,
    });
    assert.ok(compact);
    assert.equal("maxAmount" in compact, false);
    assert.equal("taxPercent" in compact, false);
    assert.equal("chargesDuringCd" in compact, false);
    assert.equal("chargesGl" in compact, false);
    assert.equal("createdBy" in compact, false);

    const legacyMaxIgnored = parseDepositSchemeChargeRow({
      id: 2,
      scheme_id: 1,
      scheme_code: "DS-0003",
      scheme_name: "Regular Savings",
      charges_id: 5,
      charge_name: "Cheque Book",
      charge_rate: 50,
      figure_cd: 1,
      figure_desc: "Fixed",
      max_amount: 100,
      tax_prcent: 18,
      charge_is_active: true,
      is_active: true,
    });
    assert.ok(legacyMaxIgnored);
    assert.equal("maxAmount" in legacyMaxIgnored, false);
    assert.equal(legacyMaxIgnored.taxPercent, 18);
  });

  it("maps deposit edit omitting unchanged type_cd and max_amount, sending explicit null when cleared", () => {
    const omittedDto = mapChargeSetupSaveToDto("deposit", {
      chargeId: 3,
      chargeName: "Cheque Clearance",
      chargeRate: 12,
      figureCd: 2,
      taxPercent: 0,
      duringCd: 2,
      chargesGl: null,
      isActive: true,
    });
    assert.equal("type_cd" in omittedDto, false);
    assert.equal("max_amount" in omittedDto, false);
    assert.equal("min_balance" in omittedDto, false);
    assert.equal("period_based" in omittedDto, false);
    assert.equal("created_by" in omittedDto, false);

    const clearedDto = mapChargeSetupSaveToDto("deposit", {
      chargeId: 3,
      chargeName: "Cheque Clearance",
      chargeType: null,
      chargeRate: 12,
      figureCd: 2,
      taxPercent: 0,
      duringCd: 2,
      chargesGl: null,
      isActive: true,
    });
    assert.equal("type_cd" in clearedDto, true);
    assert.equal(clearedDto.type_cd, null);
    assert.equal("max_amount" in clearedDto, false);
  });

  it("keeps Loan charges isolated from deposit type_cd, min_balance, and period_based across create/edit/reopen", () => {
    const loanCreate = mapChargeSetupSaveToDto("loan", {
      chargeName: "Loan Processing Fee",
      duringCd: 2,
      chargesGl: 5,
      isRefundable: false,
      isAdjustable: true,
      isActive: true,
    });
    assert.equal(loanCreate.deduct_during_cd, 2);
    assert.equal(loanCreate.is_refundable, false);
    assert.equal(loanCreate.is_adjustable, true);
    assert.equal("charges_during_cd" in loanCreate, false);
    assert.equal("type_cd" in loanCreate, false);
    assert.equal("min_balance" in loanCreate, false);
    assert.equal("period_based" in loanCreate, false);

    // Even if deposit fields were passed to payload normalizer under kind='loan', they must be stripped
    const normalizedLoan = normalizeChargePostPayload("loan", {
      charge_id: 7,
      charge_name: "Insurance Premium",
      type_cd: 13,
      min_balance: 500,
      period_based: 30,
      deduct_during_cd: 3,
      is_refundable: true,
      is_adjustable: false,
      charges_gl: 8,
      is_active: true,
    });
    assert.equal("chargeType" in normalizedLoan, false);
    assert.equal(normalizedLoan.duringCd, 3);
    assert.equal(normalizedLoan.isRefundable, true);
    assert.equal(normalizedLoan.isAdjustable, false);

    // Reopen loan DTO ignores type_cd / min_balance / period_based
    const loanReopened = mapChargeSetupDto(
      {
        charge_id: 7,
        charge_name: "Insurance Premium",
        charge_rate: 1.5,
        figure_cd: 2,
        deduct_during_cd: 3,
        deduct_during_desc: "At Disbursement",
        is_refundable: 1,
        is_adjustable: 0,
        charges_gl: 8,
        is_active: 1,
      },
      "loan",
    );
    assert.ok(loanReopened);
    assert.equal(loanReopened.chargeType, null);
    assert.equal(loanReopened.minBalance, null);
    assert.equal(loanReopened.periodBased, null);
    assert.equal(loanReopened.isRefundable, true);
    assert.equal(loanReopened.isAdjustable, false);
  });

  it("normalizes canonical snake_case, aliases, and camelCase with canonical precedence", () => {
    const canonicalNullOverridesCamel = normalizeChargePostPayload("deposit", {
      chargeId: 3,
      charge_name: "Cheque Clearance",
      chargeType: 5,
      charge_type: 6,
      type_cd: null,
      chargeRate: 12,
      figureCd: 2,
      duringCd: 2,
      taxPercent: 0,
      chargesGl: null,
      isActive: true,
    });
    assert.equal(canonicalNullOverridesCamel.chargeType, null);
    assert.equal(canonicalNullOverridesCamel.chargeName, "Cheque Clearance");
    assert.equal(canonicalNullOverridesCamel.chargeId, 3);

    const aliasNormalized = normalizeChargePostPayload("deposit", {
      chargeName: "Cheque Book Charge",
      charge_type: 5,
      chargeRate: 50,
      figureCd: 1,
      duringCd: 1,
    });
    assert.equal(aliasNormalized.chargeType, 5);
  });

  it("normalizes min_balance and period_based on deposit add/edit while ignoring empty strings", () => {
    const withThresholds = normalizeChargePostPayload("deposit", {
      chargeName: "Dormant Fee",
      type_cd: 14,
      chargeRate: 50,
      figureCd: 1,
      max_amount: 100,
      maxAmount: 100,
      duringCd: 1,
      min_balance: 500,
      periodBased: 90,
    });
    assert.equal(withThresholds.chargeType, 14);
    assert.equal(withThresholds.minBalance, 500);
    assert.equal(withThresholds.periodBased, 90);
    assert.equal("maxAmount" in withThresholds, false);

    const loanNormalizedMax = normalizeChargePostPayload("loan", {
      chargeName: "Loan Fee",
      chargeRate: 50,
      figureCd: 1,
      max_amount: 200,
      duringCd: 1,
    });
    assert.equal(loanNormalizedMax.maxAmount, 200);

    // Explicit null stays null so schema rejects null for types 13/14
    const explicitNull = normalizeChargePostPayload("deposit", {
      chargeName: "Dormant Fee",
      type_cd: 13,
      chargeRate: 50,
      figureCd: 1,
      duringCd: 1,
      min_balance: null,
      period_based: "",
    });
    assert.equal(explicitNull.minBalance, null);
    assert.equal("periodBased" in explicitNull, false);

    assert.equal(
      chargeSetupSaveInputSchema.safeParse({
        chargeName: "Inactive Account Fee",
        chargeType: 13,
        chargeRate: 50,
        figureCd: 1,
        minBalance: 500,
        periodBased: 30,
        duringCd: 1,
      }).success,
      true,
    );

    // Missing minBalance/periodBased on Create for type 13 fails
    assert.equal(
      chargeSetupSaveInputSchema.safeParse({
        chargeName: "Inactive Account Fee",
        chargeType: 13,
        chargeRate: 50,
        figureCd: 1,
        duringCd: 1,
      }).success,
      false,
    );

    // Explicit null on Edit for type 14 fails; periodBased > 32767 or <= 0 fails
    assert.equal(
      chargeSetupSaveInputSchema.safeParse({
        chargeId: 5,
        chargeName: "Dormant Account Fee",
        chargeType: 14,
        chargeRate: 5,
        figureCd: 2,
        minBalance: null,
        periodBased: 30,
        duringCd: 1,
      }).success,
      false,
    );
    assert.equal(
      chargeSetupSaveInputSchema.safeParse({
        chargeName: "Bad Period",
        chargeType: 14,
        chargeRate: 50,
        figureCd: 1,
        minBalance: 500,
        periodBased: 40000,
        duringCd: 1,
      }).success,
      false,
    );
  });

  it("maps Laravel/BFF 422 field errors for both Deposit and Loan controls", () => {
    const mapped = mapChargeServerFieldErrors({
      formErrors: [],
      fieldErrors: {
        charge_name: ["Charge name has already been taken."],
        type_cd: ["Selected charge type is inactive."],
        charge_rate: ["Percentage rate cannot exceed 100."],
        figure_cd: ["Selected figure is invalid."],
        max_amount: ["Max amount cannot be less than charge rate."],
        tax_prcent: ["Tax must be between 0 and 100."],
        charges_during_cd: ["Charged during is required."],
        charges_gl: ["Charges GL account category type must be CR."],
        min_balance: ["min_balance is read-only."],
        period_based: ["period_based is read-only."],
      },
    });

    assert.deepEqual(mapped, {
      chargeName: "Charge name has already been taken.",
      chargeType: "Selected charge type is inactive.",
      chargeRate: "Percentage rate cannot exceed 100.",
      figureCd: "Selected figure is invalid.",
      maxAmount: "Max amount cannot be less than charge rate.",
      taxPercent: "Tax must be between 0 and 100.",
      duringCd: "Charged during is required.",
      chargesGl: "Charges GL account category type must be CR.",
      minBalance: "min_balance is read-only.",
      periodBased: "period_based is read-only.",
    });

    const loanMapped = mapChargeServerFieldErrors({
      deduct_during_cd: ["Deduct during option is inactive."],
    });
    assert.deepEqual(loanMapped, {
      duringCd: "Deduct during option is inactive.",
    });
  });

  it("validates Charges schema rules (opt_code >= 0/null, percentage <= 100, fixed max >= rate, tax 0..100, paired rate/figure)", () => {
    assert.equal(
      chargeSetupSaveInputSchema.safeParse({
        chargeName: "SMS Alert Charge",
        chargeType: 0,
        chargeRate: 2.5,
        figureCd: 2,
        maxAmount: 100,
        taxPercent: 18,
        duringCd: 3,
        chargesGl: 1,
        isActive: true,
      }).success,
      true,
    );

    assert.equal(
      chargeSetupSaveInputSchema.safeParse({
        chargeName: "Bad Percent",
        chargeRate: 101,
        figureCd: 2,
        duringCd: 1,
      }).success,
      false,
    );

    assert.equal(
      chargeSetupSaveInputSchema.safeParse({
        chargeName: "Bad Max Below Fixed Rate",
        chargeRate: 100,
        figureCd: 1,
        maxAmount: 50,
        duringCd: 1,
      }).success,
      false,
    );

    assert.equal(
      chargeSetupSaveInputSchema.safeParse({
        chargeName: "Loan Catalog Without Pricing",
        duringCd: 2,
        isRefundable: false,
      }).success,
      true,
    );

    assert.equal(
      chargeSetupSaveInputSchema.safeParse({
        chargeName: "Rate Without Figure",
        chargeRate: 25,
        duringCd: 2,
      }).success,
      false,
    );

    assert.equal(
      chargeSetupSaveInputSchema.safeParse({
        chargeName: "Negative Option Code",
        chargeType: -1,
        chargeRate: 10,
        figureCd: 1,
        duringCd: 1,
      }).success,
      false,
    );
  });
});
