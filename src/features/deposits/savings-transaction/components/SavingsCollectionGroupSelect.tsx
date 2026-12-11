"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { FormField } from "@/components/ui/Form";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { isAbortError } from "@/hooks";
import { fetchGroups } from "@/features/onboarding/group-management/services/group-client";
import type { Group } from "@/features/onboarding/group-management/types/group.types";

const PAGE_SIZE = 40;

export function SavingsCollectionGroupSelect({ value, onChange, disabled }: {
  value: Group | null;
  onChange: (group: Group | null) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("deposits.savingsTransaction");
  const ui = useTranslations("ui");
  const common = useTranslations("common");
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Group[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const pending = useRef(true);

  const search = useCallback((query: string) => {
    setKeyword(query.trim().slice(0, 150));
    setPage(1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    pending.current = true;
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
        { keyword, statusCd: 1, page, perPage: PAGE_SIZE },
        controller.signal,
      )
        .then((result) => {
          if (controller.signal.aborted) return;
          setRows((current) => {
            const groups = new Map(
              (page === 1 ? [] : current).map((group) => [group.groupId, group]),
            );
            for (const group of result.items) groups.set(group.groupId, group);
            return [...groups.values()];
          });
          setHasMore(result.items.length > 0 && result.meta.hasMore);
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted && !isAbortError(error)) setFailed(true);
        })
        .finally(() => {
          if (controller.signal.aborted) return;
          pending.current = false;
          setLoading(false);
        });
    }, page === 1 ? 250 : 0);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [keyword, page, retry]);

  const options = value && !rows.some((group) => group.groupId === value.groupId)
    ? [value, ...rows]
    : rows;

  return (
    <FormField label={t("bulk.group")}>
      <Select
        aria-label={t("bulk.group")}
        value={value ? String(value.groupId) : ""}
        placeholder={t("bulk.selectGroup")}
        searchPlaceholder={t("bulk.findGroup")}
        menuMinWidth={300}
        emptyMessage={loading ? ui("loading") : failed ? t("bulk.groupsFailed") : undefined}
        options={options.map((group) => ({
          value: String(group.groupId),
          label: [group.groupCode, group.groupName, group.branchName].filter(Boolean).join(" · "),
        }))}
        disabled={disabled}
        onSearchChange={search}
        onReachEnd={() => {
          if (pending.current || !hasMore || failed) return;
          pending.current = true;
          setPage((current) => current + 1);
        }}
        onChange={(id) => onChange(options.find((group) => String(group.groupId) === id) ?? null)}
      />
      {failed ? (
        <div className="mt-1 flex items-center gap-2 text-xs text-rose-700" role="alert">
          <span>{t("bulk.groupsFailed")}</span>
          <Button type="button" size="sm" variant="ghost" onClick={() => setRetry((current) => current + 1)}>
            {common("retry")}
          </Button>
        </div>
      ) : null}
    </FormField>
  );
}
