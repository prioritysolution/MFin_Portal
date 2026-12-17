"use client";

import { useEffect, useMemo, useState } from "react";
import { useDebouncedValue } from "@/hooks";
import { fetchLoanSchemeSlabs } from "@/features/master/loan-roi-slabs/services/loan-roi-slabs-client";
import type { LoanSchemeSlab } from "@/features/master/loan-roi-slabs/types/loan-roi-slabs.types";
import {
  resolveApplicableSlab,
  type SlabResolutionResult,
} from "../utils/loan-calculations";

type SlabFetchState = {
  key: string;
  schemeId: number;
  items: LoanSchemeSlab[];
  error: string | null;
};

/**
 * Loads active slabs for the selected scheme and resolves the applicable ROI slab
 * for `(schemeId, amount, applicationDate)` using verified precedence and
 * overlapping-slab ambiguity detection.
 */
export function useLoanApplicableSlab(params: {
  schemeId: number | null;
  amount: number;
  applicationDate: string;
}) {
  const { schemeId, amount, applicationDate } = params;
  const debouncedAmount = useDebouncedValue(amount, 250);

  const effectiveDate = /^\d{4}-\d{2}-\d{2}$/.test(applicationDate)
    ? applicationDate
    : "";
  const queryKey = schemeId
    ? `${schemeId}:${debouncedAmount > 0 ? debouncedAmount : "all"}:${effectiveDate}`
    : "";

  const [fetchState, setFetchState] = useState<SlabFetchState | null>(null);

  useEffect(() => {
    if (!schemeId) return;
    const controller = new AbortController();

    fetchLoanSchemeSlabs(
      {
        schemeId,
        isActive: 1,
        amount: debouncedAmount > 0 ? debouncedAmount : undefined,
        effectiveOn: effectiveDate || undefined,
        perPage: 200,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setFetchState({
          key: queryKey,
          schemeId,
          items: res.items,
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        setFetchState({
          key: queryKey,
          schemeId,
          items: [],
          error:
            err instanceof Error
              ? err.message
              : "Could not load ROI slabs for selected scheme",
        });
      });

    return () => controller.abort();
  }, [schemeId, debouncedAmount, effectiveDate, queryKey]);

  const loading = Boolean(schemeId && fetchState?.key !== queryKey);
  const slabs = useMemo(
    () =>
      schemeId && fetchState?.schemeId === schemeId ? fetchState.items : [],
    [fetchState, schemeId],
  );
  const loadError =
    schemeId && fetchState?.key === queryKey ? fetchState.error : null;

  const resolution: SlabResolutionResult = useMemo(() => {
    if (!schemeId || amount <= 0) {
      return { status: "idle", slab: null, matchingSlabs: [] };
    }
    if (loadError) {
      return {
        status: "error",
        slab: null,
        matchingSlabs: [],
        reason: loadError,
      };
    }
    if (loading && slabs.length === 0) {
      return { status: "loading", slab: null, matchingSlabs: [] };
    }
    return resolveApplicableSlab(slabs, schemeId, amount, applicationDate);
  }, [schemeId, amount, applicationDate, slabs, loading, loadError]);

  return {
    slabs,
    loading,
    loadError,
    resolution,
  };
}
