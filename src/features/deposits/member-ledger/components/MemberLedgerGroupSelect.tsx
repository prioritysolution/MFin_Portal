"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/Form";
import { Select } from "@/components/ui/Select";
import { fetchGroups } from "@/features/onboarding/group-management/services/group-client";
import type { Group } from "@/features/onboarding/group-management/types/group.types";
import { DEFAULT_SEARCH_DEBOUNCE_MS, isAbortError } from "@/hooks";

const PAGE_SIZE = 40;

type MemberLedgerGroupSelectProps = {
  branchId?: number;
  value: Group | null;
  onChange: (group: Group | null) => void;
  disabled?: boolean;
};

export function MemberLedgerGroupSelect({
  branchId,
  value,
  onChange,
  disabled,
}: MemberLedgerGroupSelectProps) {
  const t = useTranslations("deposits.memberLedger");
  const tUi = useTranslations("ui");
  const tCommon = useTranslations("common");
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Group[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [requested, setRequested] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  const search = useCallback((query: string) => {
    setKeyword(query.trim().slice(0, 150));
    setPage(1);
  }, []);

  useEffect(() => {
    if (!requested) return;
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      setLoading(true);
      setFailed(false);
      if (page === 1) {
        setRows([]);
        setHasMore(false);
      }
    });

    const timer = window.setTimeout(() => {
      void fetchGroups(
        {
          keyword: keyword || undefined,
          branchId,
          statusCd: 1,
          page,
          perPage: PAGE_SIZE,
        },
        controller.signal,
      )
        .then((result) => {
          if (controller.signal.aborted) return;
          setRows((current) => {
            const byId = new Map((page === 1 ? [] : current).map((g) => [g.groupId, g]));
            for (const group of result.items) byId.set(group.groupId, group);
            return [...byId.values()];
          });
          setHasMore(result.items.length > 0 && Boolean(result.meta?.hasMore));
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted && !isAbortError(error)) {
            setFailed(true);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        });
    }, page === 1 ? DEFAULT_SEARCH_DEBOUNCE_MS : 0);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [branchId, keyword, page, retry, requested]);

  const optionsList =
    value && !rows.some((group) => group.groupId === value.groupId) ? [value, ...rows] : rows;

  return (
    <FormField label={t("hierarchy.group")}>
      <Select
        aria-label={t("hierarchy.group")}
        value={value ? String(value.groupId) : ""}
        placeholder={t("hierarchy.allGroups")}
        searchPlaceholder={t("hierarchy.findGroup")}
        menuFitContent
        menuMinWidth={260}
        emptyMessage={
          loading ? tUi("loading") : failed ? t("hierarchy.groupsFailed") : tUi("selectEmpty")
        }
        options={[
          { value: "", label: t("hierarchy.allGroups") },
          ...optionsList.map((group) => ({
            value: String(group.groupId),
            label: [group.groupCode, group.groupName, group.branchName].filter(Boolean).join(" · "),
          })),
        ]}
        disabled={disabled}
        onSearchChange={search}
        onOpen={() => setRequested(true)}
        onReachEnd={() => {
          if (!loading && hasMore) setPage((prev) => prev + 1);
        }}
        onChange={(selected) => {
          if (!selected) {
            onChange(null);
            return;
          }
          const match = optionsList.find((g) => String(g.groupId) === selected) ?? null;
          onChange(match);
        }}
      />
      {failed ? (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="mt-1.5"
          onClick={() => setRetry((n) => n + 1)}
        >
          {tCommon("retry")}
        </Button>
      ) : null}
    </FormField>
  );
}
