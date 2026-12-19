"use client";

import { useEffect, useState } from "react";
import { isAbortError } from "@/hooks";
import { fetchBranchList, type Branch } from "@/features/master/branch/services/branch-client";
import { fetchCenterList } from "@/features/master/center/services/center-client";
import type { Center } from "@/features/master/center/types/center.types";
import { fetchStaffList } from "@/features/master/staff/services/staff-client";
import type { Staff } from "@/features/master/staff/types/staff.types";
import { fetchFinYearList, type FinYear } from "@/features/master/fin-year";
import { fetchDepositProducts } from "@/features/deposits/savings/services/deposit-account-client";
import type { DepositProductType } from "@/features/deposits/savings/types/deposit-account.types";
import { fetchLoanSchemeSetups } from "@/features/master/loan-schemes/services/loan-schemes-client";
import type { LoanSchemeSetup } from "@/features/master/loan-schemes/types/loan-schemes.types";

export function useBranchOptions(enabled = true, isActive: 0 | 1 | -1 = 1) {
  const [state, setState] = useState<{
    key: string;
    branches: Branch[];
    error: boolean;
  }>({ key: "", branches: [], error: false });

  const requestKey = enabled ? `branch:${isActive}` : "";

  useEffect(() => {
    if (!requestKey) return;
    const controller = new AbortController();
    fetchBranchList({ isActive, page: 1, perPage: 200 }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setState({ key: requestKey, branches: res.items ?? [], error: false });
        }
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted && !isAbortError(caught)) {
          setState({ key: requestKey, branches: [], error: true });
        }
      });
    return () => controller.abort();
  }, [isActive, requestKey]);

  const active = Boolean(requestKey);
  const settled = state.key === requestKey;
  return {
    branches: active && settled ? state.branches : [],
    loading: active && !settled,
    error: active && settled ? state.error : false,
  };
}

export function useCenterOptions(branchId?: number | string | null, enabled = true) {
  const [state, setState] = useState<{
    key: string;
    centers: Center[];
    error: boolean;
  }>({ key: "", centers: [], error: false });

  const numericBranchId =
    branchId != null && branchId !== "" && Number.isFinite(Number(branchId))
      ? Number(branchId)
      : undefined;
  const requestKey = enabled && numericBranchId != null ? `center:${numericBranchId}` : "";

  useEffect(() => {
    if (!requestKey || numericBranchId == null) return;
    const controller = new AbortController();
    fetchCenterList({ branchId: numericBranchId, isActive: 1, perPage: 200 }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setState({ key: requestKey, centers: res.items ?? [], error: false });
        }
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted && !isAbortError(caught)) {
          setState({ key: requestKey, centers: [], error: true });
        }
      });
    return () => controller.abort();
  }, [numericBranchId, requestKey]);

  const active = Boolean(requestKey);
  const settled = state.key === requestKey;
  return {
    centers: active && settled ? state.centers : [],
    loading: active && !settled,
    error: active && settled ? state.error : false,
  };
}

export function useStaffOptions(params: {
  branchId?: number | string | null;
  isFieldStaff?: 0 | 1;
  includeInactive?: boolean;
  enabled?: boolean;
} = {}) {
  const { branchId, isFieldStaff, includeInactive = false, enabled = true } = params;
  const [state, setState] = useState<{
    key: string;
    staff: Staff[];
    error: boolean;
  }>({ key: "", staff: [], error: false });

  const numericBranchId =
    branchId != null && branchId !== "" && Number.isFinite(Number(branchId))
      ? Number(branchId)
      : undefined;
  const requestKey = enabled ? `staff:${numericBranchId ?? ""}:${isFieldStaff ?? ""}:${includeInactive}` : "";

  useEffect(() => {
    if (!requestKey) return;
    const controller = new AbortController();
    const load = async () => {
      const staff: Staff[] = [];
      let page = 1;
      let lastPage = 1;
      do {
        const result = await fetchStaffList({ page, perPage: 200, status: includeInactive ? undefined : 1, branchId: numericBranchId, isFieldStaff }, controller.signal);
        staff.push(...result.items);
        lastPage = includeInactive ? result.meta?.lastPage ?? 1 : 1;
        page += 1;
      } while (page <= lastPage);
      return staff;
    };
    load()
      .then((staff) => {
        if (!controller.signal.aborted) {
          setState({ key: requestKey, staff, error: false });
        }
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted && !isAbortError(caught)) {
          setState({ key: requestKey, staff: [], error: true });
        }
      });
    return () => controller.abort();
  }, [includeInactive, isFieldStaff, numericBranchId, requestKey]);

  const active = Boolean(requestKey);
  const settled = state.key === requestKey;
  return {
    staff: active && settled ? state.staff : [],
    loading: active && !settled,
    error: active && settled ? state.error : false,
  };
}

export function useFinYearOptions(enabled = true, reloadKey = 0) {
  const [state, setState] = useState<{
    key: string;
    years: FinYear[];
    meta: { lastPage: number } | null;
    error: boolean;
  }>({ key: "", years: [], meta: null, error: false });

  const requestKey = enabled ? `fy:${reloadKey}` : "";

  useEffect(() => {
    if (!requestKey) return;
    const controller = new AbortController();
    fetchFinYearList({ isActive: 1, page: 1, perPage: 200 }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setState({
            key: requestKey,
            years: res.items ?? [],
            meta: res.meta ? { lastPage: res.meta.lastPage } : null,
            error: false,
          });
        }
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted && !isAbortError(caught)) {
          setState({ key: requestKey, years: [], meta: null, error: true });
        }
      });
    return () => controller.abort();
  }, [requestKey]);

  const active = Boolean(requestKey);
  const settled = state.key === requestKey;
  return {
    years: active && settled ? state.years : [],
    meta: active && settled ? state.meta : null,
    loading: active && !settled,
    error: active && settled ? state.error : false,
  };
}

export function useDepositProductOptions(
  depositTypeCd: number,
  isActive: 0 | 1 | -1 = -1,
  enabled = true,
) {
  const [state, setState] = useState<{
    key: string;
    products: DepositProductType[];
  }>({ key: "", products: [] });

  const requestKey = enabled ? `dep-prod:${depositTypeCd}:${isActive}` : "";

  useEffect(() => {
    if (!requestKey) return;
    let active = true;
    fetchDepositProducts({ depositTypeCd, isActive })
      .then((items) => {
        if (active) setState({ key: requestKey, products: items ?? [] });
      })
      .catch(() => {
        if (active) setState({ key: requestKey, products: [] });
      });
    return () => {
      active = false;
    };
  }, [depositTypeCd, isActive, requestKey]);

  const active = Boolean(requestKey);
  const settled = state.key === requestKey;
  return {
    products: active && settled ? state.products : [],
    loading: active && !settled,
  };
}

export function useLoanSchemeOptions(enabled = true) {
  const [state, setState] = useState<{
    key: string;
    schemes: LoanSchemeSetup[];
  }>({ key: "", schemes: [] });

  const requestKey = enabled ? "loan-schemes" : "";

  useEffect(() => {
    if (!requestKey) return;
    let active = true;
    fetchLoanSchemeSetups({ page: 1, perPage: 200, isActive: 1 })
      .then((res) => {
        if (active) setState({ key: requestKey, schemes: res.items ?? [] });
      })
      .catch(() => {
        if (active) setState({ key: requestKey, schemes: [] });
      });
    return () => {
      active = false;
    };
  }, [requestKey]);

  const active = Boolean(requestKey);
  const settled = state.key === requestKey;
  return {
    schemes: active && settled ? state.schemes : [],
    loading: active && !settled,
  };
}
