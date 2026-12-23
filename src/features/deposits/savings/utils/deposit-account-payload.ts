import {
  CUST_TYPE_GROUP,
  CUST_TYPE_INDIVIDUAL,
  PAYMENT_MODE_BANK_TRANSFER,
  PAYMENT_MODE_CASH,
  SPECIAL_NORMAL,
  STATUS_ACTIVE,
  STATUS_KYC_PENDING,
} from "../deposit-account.constants";
import { toCreateInput, toEditInput } from "../deposit-account.rules";
import type { NomineeDraft } from "../nominee-draft";
import { toNomineeSave } from "../nominee-draft";
import type { SignatoryDraft } from "../signatory-draft";
import { toSignatorySave } from "../signatory-draft";
import { emptyTermDraft, toTermInput, type TermDraft } from "../term-draft";
import type { TermQuote } from "../term-quote";
import type {
  DepositAccount,
  DepositAccountCreateInput,
  DepositAccountEditInput,
  DepositCustomer,
  DepositNomineeSave,
  DepositSignatory,
  DepositSignatorySave,
} from "../types/deposit-account.types";

export type Step = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export const LAST_STEP: Step = 8;

export type FormState = {
  step: Step;
  prodTypeCd: string;
  custTypeCd: number;
  customer: DepositCustomer | null;
  schemeId: string;
  opModeCd: string;
  singleSignatoryId: string;
  joint1: DepositCustomer | null;
  joint2: DepositCustomer | null;
  holderName: string;
  holderNameManual: boolean;
  specialCatgCd: string;
  nomRegd: boolean;
  applDate: string;
  applDateTouched: boolean;
  applNo: string;
  branchId: string;
  foId: string;
  statusCd: string;
  statusTouched: boolean;
  sbStartDate: string;
  sbStartTouched: boolean;
  sbAccountNo: string;
  sbRefAcNo: string;
  sbCbsAcNo: string;
  sbRoi: string;
  sbRoiTouched: boolean;
  sbOpening: string;
  sbPaymentModeCd: string;
  sbUtrNo: string;
  sbRemarks: string;
  term: TermDraft;
};

export const TERM_FIELD_FOR_SB: Record<string, string> = {
  sbStartDate: "tdStartDate",
  sbRefAcNo: "tdRefAcNo",
  sbUtrNo: "tdUtrNo",
};

export function customerFromAccount(
  account: DepositAccount,
  which: "primary" | "joint1" | "joint2",
): DepositCustomer | null {
  if (which === "joint1" && account.custIdJoint1 == null) return null;
  if (which === "joint2" && account.custIdJoint2 == null) return null;
  const id =
    which === "primary"
      ? account.custIdPrimary
      : which === "joint1"
        ? account.custIdJoint1
        : account.custIdJoint2;
  if (id == null) return null;
  const name =
    which === "primary"
      ? account.primaryName
      : which === "joint1"
        ? account.joint1Name
        : account.joint2Name;
  const refCode =
    which === "primary"
      ? account.primaryRefCode
      : which === "joint1"
        ? account.joint1RefCode
        : account.joint2RefCode;
  return {
    id,
    name,
    refCode,
    mobile: which === "primary" ? account.primaryMobile : null,
    branchId: account.branchId,
    branchCode: account.branchCode,
    branchName: account.branchName,
    foId: account.foId,
    foCode: account.foCode,
    foName: account.foName,
    anchorDate: null,
    dateOfBirth: null,
    kycPendingCount: 0,
  };
}

export function emptyState(defaultDate: string): FormState {
  return {
    step: 1,
    prodTypeCd: "",
    custTypeCd: CUST_TYPE_INDIVIDUAL,
    customer: null,
    schemeId: "",
    opModeCd: "1",
    singleSignatoryId: "",
    joint1: null,
    joint2: null,
    holderName: "",
    holderNameManual: false,
    specialCatgCd: String(SPECIAL_NORMAL),
    nomRegd: false,
    applDate: defaultDate,
    applDateTouched: false,
    applNo: "",
    branchId: "",
    foId: "",
    statusCd: String(STATUS_ACTIVE),
    statusTouched: false,
    sbStartDate: "",
    sbStartTouched: false,
    sbAccountNo: "",
    sbRefAcNo: "",
    sbCbsAcNo: "",
    sbRoi: "",
    sbRoiTouched: false,
    sbOpening: "",
    sbPaymentModeCd: String(PAYMENT_MODE_CASH),
    sbUtrNo: "",
    sbRemarks: "",
    term: emptyTermDraft(),
  };
}

export function stateFromAccount(
  account: DepositAccount,
  defaultDate: string,
): FormState {
  return {
    ...emptyState(defaultDate),
    prodTypeCd: account.prodTypeCd != null ? String(account.prodTypeCd) : "",
    custTypeCd: account.custTypeCd,
    customer: customerFromAccount(account, "primary"),
    schemeId: String(account.schemeId),
    opModeCd: String(account.opModeCd),
    joint1: customerFromAccount(account, "joint1"),
    joint2: customerFromAccount(account, "joint2"),
    holderName: account.holderName,
    specialCatgCd:
      account.specialCatgCd != null
        ? String(account.specialCatgCd)
        : String(SPECIAL_NORMAL),
    nomRegd: account.nomRegd,
    applDate: account.applDate || defaultDate,
    applDateTouched: true,
    applNo: account.applNo,
    branchId: account.branchId != null ? String(account.branchId) : "",
    foId: account.foId != null ? String(account.foId) : "",
    statusCd: String(account.statusCd),
    statusTouched: true,
    sbStartDate: account.startDate || account.applDate,
    sbStartTouched: true,
    sbAccountNo: account.accountNo != null ? String(account.accountNo) : "",
    sbRefAcNo: account.refAcNo ?? "",
    sbCbsAcNo: account.cbsAcNo ?? "",
    sbRoi:
      account.sbRoi != null
        ? String(account.sbRoi)
        : account.schemeRoiPercent != null
          ? String(account.schemeRoiPercent)
          : "",
    sbRoiTouched: account.sbRoi != null,
    sbOpening:
      account.openingDeposit != null ? String(account.openingDeposit) : "",
    term: account.td ? {
      ...emptyTermDraft(),
      startDate: account.td.startDate ?? "",
      startTouched: Boolean(account.td.startDate),
      refAcNo: account.td.refAcNo ?? "",
      periodYy: account.td.periodYy == null ? "" : String(account.td.periodYy),
      periodMm: account.td.periodMm == null ? "" : String(account.td.periodMm),
      periodDd: account.td.periodDd == null ? "" : String(account.td.periodDd),
      instAmount: account.td.instAmount == null ? "" : String(account.td.instAmount),
      instNo: account.td.instNo == null ? "" : String(account.td.instNo),
      matuInsCd: account.td.confirmedTerms?.matu_ins_cd == null ? "" : String(account.td.confirmedTerms.matu_ins_cd),
      sbCreditAcId: account.td.sbCreditAcId == null ? "" : String(account.td.sbCreditAcId),
      autoDebit: account.td.autoDebit ?? false,
      tdsDeduct: account.td.confirmedTerms?.tds_deduct ?? false,
    } : emptyTermDraft(),
  };
}

export function stepForField(field: string): Step {
  if (field === "prodTypeCd" || field === "schemeId") return 1;
  if (field === "custIdPrimary") return 2;
  if (field.startsWith("sb") || field.startsWith("td")) return 4;
  if (
    field === "applDate" ||
    field === "applNo" ||
    field === "branchId" ||
    field === "foId"
  ) {
    return 5;
  }
  if (field === "nominees") return 6;
  if (field === "signatories") return 7;
  return 3;
}

export function buildDepositSubmissionPayload(params: {
  mode: "create" | "edit";
  account: DepositAccount | null;
  form: FormState;
  isTerm: boolean;
  prodTypeCd: number | null;
  effectiveBranchId: number | null;
  activeQuote: TermQuote | null;
  switchingToSingle: boolean;
  nominees: NomineeDraft[];
  deactivateIds: number[];
  listedNomineesCount: number;
  signatories: SignatoryDraft[];
  savedSignatoriesCount: number;
  signatoryDeactivateIds: number[];
}): {
  input: DepositAccountCreateInput | DepositAccountEditInput;
  nomineePayload: DepositNomineeSave;
  signatoryPayload: DepositSignatorySave;
} {
  const {
    mode,
    account,
    form,
    isTerm,
    prodTypeCd,
    effectiveBranchId,
    activeQuote,
    switchingToSingle,
    nominees,
    deactivateIds,
    listedNomineesCount,
    signatories,
    savedSignatoriesCount,
    signatoryDeactivateIds,
  } = params;

  const primaryId = form.customer!.id;
  const openingDeposit = form.sbOpening.trim() ? Number(form.sbOpening) : null;
  const savingsDetails = {
    startDate: form.sbStartTouched ? form.sbStartDate : undefined,
    refAcNo: form.sbRefAcNo.trim().toUpperCase() || null,
    cbsAcNo: form.sbCbsAcNo.trim().toUpperCase() || null,
    roi: form.sbRoiTouched && form.sbRoi.trim() ? Number(form.sbRoi) : undefined,
    openingDeposit,
    paymentModeCd:
      openingDeposit != null && openingDeposit > 0
        ? Number(form.sbPaymentModeCd) || PAYMENT_MODE_CASH
        : null,
    utrNo:
      openingDeposit != null &&
      openingDeposit > 0 &&
      Number(form.sbPaymentModeCd) === PAYMENT_MODE_BANK_TRANSFER
        ? form.sbUtrNo.trim().toUpperCase() || null
        : null,
    remarks:
      openingDeposit != null && openingDeposit > 0
        ? form.sbRemarks.trim() || null
        : null,
  };

  const snapshot = {
    applDate: form.applDate,
    prodTypeCd,
    schemeId: Number(form.schemeId),
    custTypeCd: form.custTypeCd,
    custIdPrimary: primaryId,
    opModeCd: Number(form.opModeCd),
    singleSignatoryId:
      switchingToSingle &&
      form.custTypeCd === CUST_TYPE_GROUP &&
      form.singleSignatoryId
        ? Number(form.singleSignatoryId)
        : null,
    applNo: form.applNo,
    specialCatgCd: form.specialCatgCd ? Number(form.specialCatgCd) : null,
    custIdJoint1: form.joint1?.id ?? null,
    custIdJoint2: form.joint2?.id ?? null,
    holderName: form.holderNameManual ? form.holderName.trim() : null,
    holderNameManual: form.holderNameManual,
    nomRegd:
      form.custTypeCd === CUST_TYPE_INDIVIDUAL &&
      (form.nomRegd || nominees.length > 0),
    foId: form.foId ? Number(form.foId) : null,
    branchId: effectiveBranchId,
    statusCd: Number(form.statusCd) === STATUS_KYC_PENDING ? 7 : 1,
    sb: isTerm ? undefined : savingsDetails,
    td:
      isTerm && activeQuote
        ? {
            ...toTermInput(form.term, prodTypeCd),
            startDate: activeQuote.start_date,
            periodYy: activeQuote.period_yy,
            periodMm: activeQuote.period_mm,
            periodDd: activeQuote.period_dd,
            slabId: activeQuote.slab_id,
            quoteToken: activeQuote.quote_token,
          }
        : isTerm
          ? toTermInput(form.term, prodTypeCd)
          : undefined,
  };

  const nomineePayload: DepositNomineeSave =
    form.custTypeCd === CUST_TYPE_INDIVIDUAL && listedNomineesCount === 0
      ? toNomineeSave(nominees, deactivateIds)
      : { add: [], edit: [], deactivate: [] };

  const rawSignatoryPayload = toSignatorySave(signatories, signatoryDeactivateIds);
  const signatoryPayload: DepositSignatorySave = switchingToSingle
    ? {
        add:
          form.custTypeCd === CUST_TYPE_GROUP && savedSignatoriesCount === 0
            ? rawSignatoryPayload.add
            : [],
        edit: rawSignatoryPayload.edit,
        deactivate: [],
      }
    : rawSignatoryPayload;

  const input =
    mode === "edit" && account
      ? toEditInput(account, snapshot)
      : toCreateInput(snapshot);

  return { input, nomineePayload, signatoryPayload };
}

export type SavedSignatoryList = DepositSignatory[];
