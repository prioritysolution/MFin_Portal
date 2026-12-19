"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/Form";
import { Select } from "@/components/ui/Select";
import { fetchMemberships } from "@/features/onboarding/group-member-mapping/services/member-group-client";
import { fetchMembers } from "@/features/onboarding/member-registration/services/member-client";
import { DEFAULT_SEARCH_DEBOUNCE_MS, isAbortError } from "@/hooks";
import type { LedgerMemberOption } from "../hooks/useMemberLedgerDashboard";

const PAGE_SIZE = 40;

type MemberLedgerMemberSelectProps = {
  branchId?: number;
  groupId?: number;
  value: LedgerMemberOption | null;
  onChange: (member: LedgerMemberOption | null) => void;
  disabled?: boolean;
};

export function MemberLedgerMemberSelect({
  branchId,
  groupId,
  value,
  onChange,
  disabled,
}: MemberLedgerMemberSelectProps) {
  const t = useTranslations("deposits.memberLedger");
  const tUi = useTranslations("ui");
  const tCommon = useTranslations("common");
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<LedgerMemberOption[]>([]);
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
      const request = groupId
        ? fetchMemberships(
            {
              groupId,
              branchId,
              isActive: true,
              keyword: keyword || undefined,
              page,
              perPage: PAGE_SIZE,
            },
            controller.signal,
          ).then((result) => ({
            items: result.items.map(
              (item): LedgerMemberOption => ({
                memberId: item.memberId,
                memberCode: item.memberCode != null ? String(item.memberCode) : "",
                refCode: item.memberRefCode ?? "",
                memberName: item.memberName,
                groupId: item.groupId,
                groupName: item.groupName,
              }),
            ),
            hasMore: Boolean(result.meta?.hasMore),
          }))
        : fetchMembers(
            {
              branchId,
              statusCd: 1,
              keyword: keyword || undefined,
              page,
              perPage: PAGE_SIZE,
            },
            { signal: controller.signal },
          ).then((result) => ({
            items: result.items.map(
              (item): LedgerMemberOption => ({
                memberId: item.memberId,
                memberCode: item.memberCode != null ? String(item.memberCode) : "",
                refCode: item.refCode ?? "",
                memberName: item.memberName,
                groupId: item.groupId ?? null,
                groupName: item.groupName ?? "",
              }),
            ),
            hasMore: Boolean(result.meta?.hasMore),
          }));

      void request
        .then((result) => {
          if (controller.signal.aborted) return;
          setRows((current) => {
            const byId = new Map((page === 1 ? [] : current).map((m) => [m.memberId, m]));
            for (const member of result.items) byId.set(member.memberId, member);
            return [...byId.values()];
          });
          setHasMore(result.items.length > 0 && result.hasMore);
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
  }, [branchId, groupId, keyword, page, retry, requested]);

  const optionsList =
    value && !rows.some((m) => m.memberId === value.memberId) ? [value, ...rows] : rows;

  return (
    <FormField label={t("hierarchy.member")}>
      <Select
        aria-label={t("hierarchy.member")}
        value={value ? String(value.memberId) : ""}
        placeholder={t("hierarchy.allMembers")}
        searchPlaceholder={t("hierarchy.findMember")}
        menuFitContent
        menuMinWidth={260}
        emptyMessage={
          loading ? tUi("loading") : failed ? t("hierarchy.membersFailed") : tUi("selectEmpty")
        }
        options={[
          { value: "", label: t("hierarchy.allMembers") },
          ...optionsList.map((member) => ({
            value: String(member.memberId),
            label: [member.memberCode || member.refCode, member.memberName]
              .filter(Boolean)
              .join(" · "),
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
          const match = optionsList.find((m) => String(m.memberId) === selected) ?? null;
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
