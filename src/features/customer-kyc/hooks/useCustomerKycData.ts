"use client";

import { useCallback, useEffect, useState } from "react";
import { isAbortError } from "@/hooks";
import { fetchBranchList } from "@/features/master/branch/services/branch-client";
import { fetchApplOptions } from "@/features/master/appl-options/services/appl-options-client";
import { fetchMembers } from "@/features/onboarding/member-registration/services/member-client";
import type { Member } from "@/features/onboarding/member-registration/types/member.types";
import { fetchMemberKyc } from "@/features/onboarding/member-kyc/services/member-kyc-client";
import type { MemberKycDocument } from "@/features/onboarding/member-kyc/types/member-kyc.types";
import {
  mergeKycCounts,
  tabStatus,
  type DocTypeOption,
  type KycCounts,
  type TabId,
} from "../utils/customer-kyc-utils";

type UseCustomerKycDataArgs = {
  memberId: number;
  tab: TabId;
  keyword: string;
  branchId: string;
  docType: string;
  showInactive: boolean;
  page: number;
  pageSize: number;
  branchBound: boolean;
  needsDocTypes: boolean;
  reloadKey: number;
};

export function useCustomerKycData({
  memberId,
  tab,
  keyword,
  branchId,
  docType,
  showInactive,
  page,
  pageSize,
  branchBound,
  needsDocTypes,
  reloadKey,
}: UseCustomerKycDataArgs) {
  const isMemberDetail = Number.isFinite(memberId) && memberId > 0;

  const [rows, setRows] = useState<MemberKycDocument[]>([]);
  const [total, setTotal] = useState(0);
  const [lastPage, setLastPage] = useState(1);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState(false);

  const [counts, setCounts] = useState<KycCounts>({ pending: 0, verified: 0, rejected: 0 });
  const [countsLoading, setCountsLoading] = useState(!isMemberDetail);
  const [countsError, setCountsError] = useState(false);

  const [member, setMember] = useState<Member | null>(null);
  const [branches, setBranches] = useState<{ value: string; label: string }[]>([]);
  const [types, setTypes] = useState<DocTypeOption[]>([]);
  const [typesLoading, setTypesLoading] = useState(false);
  const [typesLoaded, setTypesLoaded] = useState(false);

  useEffect(() => {
    if (branchBound) return;
    const controller = new AbortController();
    fetchBranchList({ isActive: 1, perPage: 200 }, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setBranches(
            result.items.map((branch) => ({
              value: String(branch.branchId),
              label: branch.branchName,
            })),
          );
        }
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted && !isAbortError(caught)) {
          setBranches([]);
        }
      });
    return () => controller.abort();
  }, [branchBound]);

  const shouldLoadTypes = isMemberDetail || Boolean(docType) || needsDocTypes;
  useEffect(() => {
    if (!shouldLoadTypes || typesLoaded) return;
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) setTypesLoading(true);
    });
    fetchApplOptions(33, false, controller.signal)
      .then((options) => {
        if (controller.signal.aborted) return;
        setTypes(
          options
            .filter((option) => option.optGroup === "Document Type" && option.isActive)
            .map((option) => ({
              value: String(option.optCode),
              label: option.optDescription,
              id: String(option.optionId),
            })),
        );
        setTypesLoaded(true);
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted && !isAbortError(caught)) {
          setTypes([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setTypesLoading(false);
      });
    return () => controller.abort();
  }, [shouldLoadTypes, typesLoaded]);

  useEffect(() => {
    if (!isMemberDetail) {
      queueMicrotask(() => setMember(null));
      return;
    }
    const controller = new AbortController();
    fetchMembers({ memberId, page: 1, perPage: 1 }, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setMember(result.items[0] ?? null);
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted && !isAbortError(caught)) setMember(null);
      });
    return () => controller.abort();
  }, [isMemberDetail, memberId, reloadKey]);

  // The list may include authoritative counts. Older tenants retain status probes.
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      setListLoading(true);
      setListError(false);
      if (!isMemberDetail) { setCountsLoading(true); setCountsError(false); }
    });
    const shared = {
      branchId: branchId ? Number(branchId) : undefined,
      docTypeCd: docType ? Number(docType) : undefined,
      keyword: keyword || undefined,
      isActive: showInactive ? undefined : true,
    };
    const loadFallbackCounts = async (activeStatus?: 0 | 1 | 2, activeTotal?: number) => {
      const needed = ([0, 1, 2] as const).filter((status) => status !== activeStatus);
      try {
        const entries = await Promise.all(needed.map((verifyStatus) =>
          fetchMemberKyc({ ...shared, verifyStatus, page: 1, perPage: 1 }, controller.signal)
            .then((res) => [verifyStatus, res.meta.total] as const),
        ));
        if (!controller.signal.aborted) {
          setCounts((previous) => mergeKycCounts(previous, activeStatus === undefined || activeTotal === undefined ? entries : [...entries, [activeStatus, activeTotal]]));
        }
      } catch (caught) {
        if (!controller.signal.aborted && !isAbortError(caught)) setCountsError(true);
      } finally {
        if (!controller.signal.aborted) setCountsLoading(false);
      }
    };
    const listPromise = isMemberDetail
      ? fetchMemberKyc({ ...shared, memberId, page: 1, perPage: 200 }, controller.signal)
      : fetchMemberKyc(
          {
            ...shared,
            verifyStatus: tabStatus(tab),
            includeStatusCounts: true,
            page,
            perPage: pageSize,
          },
          controller.signal,
        );
    listPromise
      .then(async (result) => {
        if (controller.signal.aborted) return;
        setRows(result.items);
        setTotal(result.meta.total);
        setLastPage(result.meta.lastPage);
        setListLoading(false);
        if (isMemberDetail) return;
        if (result.meta.counts) {
          setCounts(result.meta.counts);
          setCountsLoading(false);
          return;
        }
        await loadFallbackCounts(tabStatus(tab), result.meta.total);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted || isAbortError(caught)) return;
        setRows([]);
        setListError(true);
        if (!isMemberDetail) void loadFallbackCounts();
      })
      .finally(() => {
        if (!controller.signal.aborted) setListLoading(false);
      });
    return () => controller.abort();
  }, [isMemberDetail, memberId, tab, keyword, branchId, docType, showInactive, page, pageSize, reloadKey]);

  const revalidateDocTypes = useCallback(() => {
    setTypesLoaded((prev) => prev);
  }, []);

  return {
    rows,
    total,
    lastPage,
    listLoading,
    listError,
    counts,
    countsLoading,
    countsError,
    member,
    branches,
    types,
    typesLoading,
    revalidateDocTypes,
  };
}
