"use client";

import { useEffect, useState } from "react";
import { isAbortError } from "@/hooks";
import { fetchApplOptions, fetchApplOptionsBatch, type ApplOption } from "@/features/master/appl-options";
import { fetchBranchList } from "@/features/master/branch/services/branch-client";
import type { Branch } from "@/features/master/branch/types/branch.types";
import { fetchFinYearList } from "@/features/master/fin-year";
import { fetchStaffList } from "@/features/master/staff/services/staff-client";
import {
  fetchMemberNominees,
  isMemberClientError,
} from "@/features/onboarding/member-registration/services/member-client";
import {
  CUST_TYPE_INDIVIDUAL,
  OPT_CUST_TYPE,
  OPT_MATURITY_INSTRUCTION,
  OPT_OP_MODE,
  OPT_PAYMENT_MODE,
  OPT_SPECIAL,
} from "../deposit-account.constants";
import { parseYmd } from "../deposit-account.rules";
import { draftFromNominee, OPT_RELATION, RELATION_SELF, type NomineeDraft } from "../nominee-draft";
import {
  fetchDepositNominees,
  fetchDepositProducts,
  fetchDepositSignatories,
} from "../services/deposit-account-client";
import { draftFromSignatory, type SignatoryDraft } from "../signatory-draft";
import type {
  DepositAccount,
  DepositNominee,
  DepositProductType,
  DepositSignatory,
} from "../types/deposit-account.types";

type LookupErrorSetter = (updater: (current: Record<string, string>) => Record<string, string>) => void;

export function useDepositAccountLookups(params: {
  depositTypeCd: number;
  isTerm: boolean;
  mode: "create" | "edit";
  account: DepositAccount | null;
  custTypeCd: number;
  customerId: number | null;
  effectiveBranchId: number | null;
  nomRegd: boolean;
  nomineeSectionActive: boolean;
  foId: string;
  nomineeLoadErrorText: string;
  memberRequiredText: string;
  signatoryLoadErrorText: string;
  setFieldErrors: LookupErrorSetter;
  onEditNomineesLoaded: (drafts: NomineeDraft[]) => void;
  onEditSignatoriesLoaded: (
    saved: DepositSignatory[],
    drafts: SignatoryDraft[],
  ) => void;
}) {
  const {
    depositTypeCd,
    isTerm,
    mode,
    account,
    custTypeCd,
    customerId,
    effectiveBranchId,
    nomRegd,
    nomineeSectionActive,
    foId,
    nomineeLoadErrorText,
    memberRequiredText,
    signatoryLoadErrorText,
    setFieldErrors,
    onEditNomineesLoaded,
    onEditSignatoriesLoaded,
  } = params;

  const [relations, setRelations] = useState<ApplOption[]>([]);
  const [productsState, setProductsState] = useState<{
    key: string;
    items: DepositProductType[];
    error: boolean;
    done: boolean;
  }>({ key: "", items: [], error: false, done: false });
  const [productsRetry, setProductsRetry] = useState(0);
  const [optionLoadError, setOptionLoadError] = useState(false);
  const [optionRetry, setOptionRetry] = useState(0);
  const [custTypes, setCustTypes] = useState<ApplOption[]>([]);
  const [opModes, setOpModes] = useState<ApplOption[]>([]);
  const [categories, setCategories] = useState<ApplOption[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [finYearStart, setFinYearStart] = useState<string | null>(null);
  const [paymentModes, setPaymentModes] = useState<ApplOption[]>([]);
  const [maturityOptions, setMaturityOptions] = useState<ApplOption[]>([]);
  const [officersState, setOfficersState] = useState<{
    branchId: number | null;
    items: { value: string; label: string }[];
  }>({ branchId: null, items: [] });
  const [listedNominees, setListedNominees] = useState<DepositNominee[]>([]);
  const [nomineesLoading, setNomineesLoading] = useState(false);
  const [nomineesListError, setNomineesListError] = useState<string | null>(null);

  const productsKey = `${depositTypeCd}:${productsRetry}`;
  const products = productsState.key === productsKey ? productsState.items : [];
  const productsLoading = productsState.key !== productsKey || !productsState.done;
  const productsError = productsState.key === productsKey && productsState.error;
  const rawOfficers =
    effectiveBranchId != null && officersState.branchId === effectiveBranchId
      ? officersState.items
      : [];

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setOptionLoadError(false);
      const [groups, branchResult, finYearResult] = await Promise.all([
        fetchApplOptionsBatch(
          [
            OPT_CUST_TYPE,
            OPT_OP_MODE,
            OPT_SPECIAL,
            OPT_RELATION,
            OPT_PAYMENT_MODE,
          ],
          false,
          controller.signal,
        ).catch(() => null),
        fetchBranchList(
          { page: 1, perPage: 200, isActive: 1 },
          controller.signal,
        ).catch((): null => null),
        fetchFinYearList(
          { isActive: 1, page: 1, perPage: 200 },
          controller.signal,
        ).catch(() => null),
      ]);
      if (controller.signal.aborted) return;
      if (!groups) {
        setOptionLoadError(true);
        return;
      }
      setCustTypes(groups[OPT_CUST_TYPE] ?? []);
      setOpModes(groups[OPT_OP_MODE] ?? []);
      setCategories(groups[OPT_SPECIAL] ?? []);
      setRelations(
        (groups[OPT_RELATION] ?? []).filter(
          (option: ApplOption) => option.optCode !== RELATION_SELF,
        ),
      );
      setPaymentModes(groups[OPT_PAYMENT_MODE] ?? []);
      if (branchResult?.items) {
        setBranches(branchResult.items);
      }
      const activeYear =
        finYearResult?.items.find((year) => year.isActive) ??
        finYearResult?.items[0];
      if (activeYear?.startDate && parseYmd(activeYear.startDate)) {
        setFinYearStart(activeYear.startDate.slice(0, 10));
      }
    }
    void load();
    return () => {
      controller.abort();
    };
  }, [optionRetry]);

  useEffect(() => {
    const controller = new AbortController();
    fetchDepositProducts({ depositTypeCd, isActive: 1 }, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setProductsState({ key: productsKey, items, error: false, done: true });
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isAbortError(err)) {
          setProductsState({ key: productsKey, items: [], error: true, done: true });
        }
      });
    return () => {
      controller.abort();
    };
  }, [depositTypeCd, productsKey]);

  useEffect(() => {
    if (!isTerm) return;
    const controller = new AbortController();
    fetchApplOptions(OPT_MATURITY_INSTRUCTION, false, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setMaturityOptions(items);
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isAbortError(err)) setMaturityOptions([]);
      });
    return () => {
      controller.abort();
    };
  }, [isTerm]);

  useEffect(() => {
    if (effectiveBranchId == null) return;
    const controller = new AbortController();
    fetchStaffList(
      { branchId: effectiveBranchId, status: 1, perPage: 200 },
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        setOfficersState({
          branchId: effectiveBranchId,
          items: result.items.map((staff) => ({
            value: String(staff.staffId),
            label: staff.employeeCode
              ? `${staff.fullName} · ${staff.employeeCode}`
              : staff.fullName,
          })),
        });
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isAbortError(err)) {
          setOfficersState({ branchId: effectiveBranchId, items: [] });
        }
      });
    return () => {
      controller.abort();
    };
  }, [effectiveBranchId]);

  const officers =
    foId &&
    account?.foName &&
    !rawOfficers.some((option) => option.value === foId)
      ? [{ value: foId, label: account.foName }, ...rawOfficers]
      : rawOfficers;

  useEffect(() => {
    if (
      mode !== "edit" ||
      account?.accountId == null ||
      custTypeCd !== CUST_TYPE_INDIVIDUAL
    ) {
      return;
    }
    const controller = new AbortController();
    fetchDepositNominees(account.accountId, controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return;
        onEditNomineesLoaded(items.filter((item) => item.isActive).map(draftFromNominee));
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isAbortError(err)) {
          setFieldErrors((current) => ({
            ...current,
            nominees: nomineeLoadErrorText,
          }));
        }
      });
    return () => {
      controller.abort();
    };
  }, [
    account?.accountId,
    custTypeCd,
    mode,
    nomineeLoadErrorText,
    onEditNomineesLoaded,
    setFieldErrors,
  ]);

  useEffect(() => {
    if (!nomRegd || custTypeCd !== CUST_TYPE_INDIVIDUAL || !nomineeSectionActive) {
      return;
    }
    if (customerId == null) {
      let cancelled = false;
      queueMicrotask(() => {
        if (cancelled) return;
        setListedNominees([]);
        setNomineesListError(memberRequiredText);
        setNomineesLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }
    const controller = new AbortController();
    fetchMemberNominees(customerId, false, controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return;
        setListedNominees(
          items
            .filter((item) => item.isActive)
            .map((item) => ({
              nomineeId: item.memberNomineeId,
              accountId: 0,
              nomCustId: null,
              nomCustRefCode: "",
              nomName: item.nomineeName,
              contactNo: item.nomineeMobile ?? "",
              relationCd: item.nomineeRelCd,
              relationDesc: item.relationDesc ?? "",
              age: item.nomineeAge,
              birthDate: item.nomineeDob,
              address: "",
              guardianName: "",
              sharePercent: item.sharePercent,
              isActive: item.isActive,
              isMinor: item.isMinor,
            })),
        );
        setNomineesListError(null);
        setNomineesLoading(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setListedNominees([]);
        setNomineesListError(
          isMemberClientError(error) ? error.message : nomineeLoadErrorText,
        );
        setNomineesLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [
    custTypeCd,
    customerId,
    memberRequiredText,
    nomRegd,
    nomineeLoadErrorText,
    nomineeSectionActive,
  ]);

  useEffect(() => {
    if (mode !== "edit" || account?.accountId == null) return;
    const controller = new AbortController();
    fetchDepositSignatories(account.accountId, controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return;
        const active = items.filter((item) => item.isActive);
        onEditSignatoriesLoaded(active, active.map(draftFromSignatory));
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isAbortError(err)) {
          setFieldErrors((current) => ({
            ...current,
            signatories: signatoryLoadErrorText,
          }));
        }
      });
    return () => {
      controller.abort();
    };
  }, [
    account?.accountId,
    mode,
    onEditSignatoriesLoaded,
    setFieldErrors,
    signatoryLoadErrorText,
  ]);

  return {
    relations,
    products,
    productsLoading,
    productsError,
    retryProducts: () => setProductsRetry((value) => value + 1),
    optionLoadError,
    retryOptions: () => setOptionRetry((value) => value + 1),
    custTypes,
    opModes,
    categories,
    branches,
    finYearStart,
    paymentModes,
    maturityOptions,
    officers,
    listedNominees,
    setListedNominees,
    nomineesLoading,
    setNomineesLoading,
    nomineesListError,
    setNomineesListError,
  };
}
