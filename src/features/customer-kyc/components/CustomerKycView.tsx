"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { DEFAULT_SEARCH_DEBOUNCE_MS } from "@/hooks";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { ModulePageShell } from "@/components/shared/ModulePageShell";
import { Button } from "@/components/ui/Button";
import { TextAreaField } from "@/components/ui/Form";
import { showToast } from "@/components/ui/toast";
import { usePathname, useRouter } from "@/i18n/navigation";
import { onboardingModulePages } from "@/lib/modules/module.types";
import { getStoredAuthUser } from "@/features/auth/utils/auth-user-storage";
import { isPhotoIdKycType } from "@/features/onboarding/member-kyc/lib/kyc-rules";
import {
  changeMemberKycStatus,
  isMemberKycClientError,
  verifyMemberKyc,
} from "@/features/onboarding/member-kyc/services/member-kyc-client";
import type { MemberKycDocument } from "@/features/onboarding/member-kyc/types/member-kyc.types";
import { useCustomerKycData } from "../hooks/useCustomerKycData";
import {
  canVerifyKycDocument,
  parseDateValue,
  QUICK_REJECT_KEYS,
  type TabId,
} from "../utils/customer-kyc-utils";
import { CustomerKycFilters } from "./CustomerKycFilters";
import { CustomerKycMemberView } from "./CustomerKycMemberView";
import { CustomerKycSummaryCards } from "./CustomerKycSummaryCards";
import { CustomerKycTable } from "./CustomerKycTable";

const MemberPickerModal = dynamic(
  () => import("@/features/lookups").then((mod) => mod.MemberPickerModal),
  { ssr: false },
);
const CaptureDocumentsModal = dynamic(
  () => import("./CustomerKycPanels").then((mod) => mod.CaptureDocumentsModal),
  { ssr: false },
);
const EditDocumentModal = dynamic(
  () => import("./CustomerKycPanels").then((mod) => mod.EditDocumentModal),
  { ssr: false },
);
const CustomerKycReviewDialog = dynamic(
  () => import("./CustomerKycReviewDialog").then((mod) => mod.CustomerKycReviewDialog),
  { ssr: false },
);

export function CustomerKycView() {
  const t = useTranslations("onboarding.customerKyc");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [user] = useState(() => getStoredAuthUser());
  const branchBound = Boolean(user && !user.isHead && !user.isAdmin && user.branchId);
  const ownUserId = user ? String(user.userId) : "";

  const memberId = Number(searchParams.get("member_id") || "");
  const tab = (searchParams.get("tab") as TabId) || "pending";
  const keyword = searchParams.get("keyword") ?? "";
  const branchId = branchBound ? String(user?.branchId ?? "") : (searchParams.get("branch_id") ?? "");
  const docType = searchParams.get("doc_type_cd") ?? "";
  const showInactive = searchParams.get("inactive") === "1";
  const page = Number(searchParams.get("page") || "1");
  const pageSize = Number(searchParams.get("per_page") || "50");

  const [draftKeywordState, setDraftKeywordState] = useState({
    syncedKeyword: keyword,
    draft: keyword,
  });
  const draftKeyword =
    draftKeywordState.syncedKeyword === keyword ? draftKeywordState.draft : keyword;
  const setDraftKeyword = useCallback(
    (next: string) => setDraftKeywordState({ syncedKeyword: keyword, draft: next }),
    [keyword],
  );

  const [docTypesRequested, setDocTypesRequested] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [revealed, setRevealed] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerOpened, setPickerOpened] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [editing, setEditing] = useState<MemberKycDocument | null>(null);
  const [review, setReview] = useState<MemberKycDocument | null>(null);
  const [decision, setDecision] = useState<{ ids: number[]; status: 0 | 1 | 2 } | null>(null);
  const [remarks, setRemarks] = useState("");
  const [decisionError, setDecisionError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const writeQuery = useCallback(
    (patch: Record<string, string | null>, resetPage = false) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value == null || value === "") params.delete(key);
        else params.set(key, value);
      }
      if (resetPage) params.delete("page");
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname);
    },
    [pathname, router, searchParams],
  );

  useEffect(() => {
    const handle = window.setTimeout(() => {
      if (draftKeyword.trim() !== keyword) {
        writeQuery({ keyword: draftKeyword.trim() || null }, true);
      }
    }, DEFAULT_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [draftKeyword, keyword, writeQuery]);

  const ensureDocTypes = useCallback(() => setDocTypesRequested(true), []);

  const {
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
  } = useCustomerKycData({
    memberId,
    tab,
    keyword,
    branchId,
    docType,
    showInactive,
    page,
    pageSize,
    branchBound,
    needsDocTypes: docTypesRequested || captureOpen || editing != null,
    reloadKey,
  });

  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", year: "numeric" }),
    [locale],
  );
  const dateTimeFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
    [locale],
  );
  const relativeFormat = useMemo(
    () => new Intl.RelativeTimeFormat(locale, { numeric: "auto" }),
    [locale],
  );

  const formatDate = useCallback(
    (value: string | null) => {
      if (!value) return "—";
      const parsed = parseDateValue(value);
      return parsed ? dateFormat.format(parsed) : value;
    },
    [dateFormat],
  );
  const formatExactDateTime = useCallback(
    (value: string | null) => {
      if (!value) return undefined;
      const parsed = parseDateValue(value);
      return parsed ? dateTimeFormat.format(parsed) : value;
    },
    [dateTimeFormat],
  );
  const formatRelativeTime = useCallback(
    (value: string | null) => {
      if (!value) return "—";
      const parsed = parseDateValue(value);
      if (!parsed) return value;
      const diffMinutes = Math.round((parsed.getTime() - Date.now()) / 60000);
      if (Math.abs(diffMinutes) < 60) return relativeFormat.format(diffMinutes, "minute");
      const diffHours = Math.round(diffMinutes / 60);
      if (Math.abs(diffHours) < 24) return relativeFormat.format(diffHours, "hour");
      const diffDays = Math.round(diffHours / 24);
      if (Math.abs(diffDays) <= 30) return relativeFormat.format(diffDays, "day");
      return dateFormat.format(parsed);
    },
    [dateFormat, relativeFormat],
  );

  const saved = useCallback((message: string) => {
    if (message) showToast(message, "success");
    setSelected([]);
    setReloadKey((value) => value + 1);
  }, []);

  const applyDecision = useCallback(async () => {
    if (!decision) return;
    if (decision.status !== 1 && !remarks.trim()) {
      setDecisionError(t("reasonRequired"));
      return;
    }
    try {
      const result = await verifyMemberKyc({
        memberKycId: decision.ids.length === 1 ? decision.ids[0] : undefined,
        memberKycIds: decision.ids.length > 1 ? decision.ids : undefined,
        verifyStatus: decision.status,
        remarks: remarks.trim() || undefined,
      });
      setDecision(null);
      setReview(null);
      saved(result.message);
    } catch (caught) {
      const message = isMemberKycClientError(caught) ? caught.message : t("requestFailed");
      setDecisionError(message);
      showToast(message, "error");
    }
  }, [decision, remarks, saved, t]);

  const startDecision = useCallback((ids: number[], status: 0 | 1 | 2) => {
    setDecision({ ids, status });
    setRemarks("");
    setDecisionError("");
  }, []);

  const toggleDocumentStatus = useCallback(
    (row: MemberKycDocument) => {
      void changeMemberKycStatus({ memberKycId: row.memberKycId, isActive: !row.isActive })
        .then((result) => saved(result.message))
        .catch((caught) =>
          showToast(isMemberKycClientError(caught) ? caught.message : t("requestFailed"), "error"),
        );
    },
    [saved, t],
  );

  const toggleReveal = useCallback(
    (kycId: number) => setRevealed((current) => (current === kycId ? null : kycId)),
    [],
  );

  const activeRows = useMemo(() => rows.filter((row) => row.isActive), [rows]);
  const inactiveRows = useMemo(() => rows.filter((row) => !row.isActive), [rows]);
  const hasPhotoId = useMemo(
    () =>
      activeRows.some((row) =>
        isPhotoIdKycType(
          row.docTypeCd,
          row.docTypeDesc || types.find((option) => Number(option.value) === row.docTypeCd)?.label,
        ),
      ),
    [activeRows, types],
  );
  const locked = member?.statusCd === 4 || member?.statusCd === 5;
  const isMemberDetail = Number.isFinite(memberId) && memberId > 0;

  const reviewList = isMemberDetail ? activeRows : rows;
  const reviewIndex = review
    ? reviewList.findIndex((item) => item.memberKycId === review.memberKycId)
    : -1;
  const nextReviewRow =
    reviewIndex >= 0 && reviewIndex + 1 < reviewList.length
      ? reviewList[reviewIndex + 1]
      : null;

  const hasQueueFilters = Boolean(
    keyword || (!branchBound && branchId) || docType || showInactive,
  );

  const decisionConfirmDialog = (
    <ConfirmDialog
      open={decision != null}
      onClose={() => {
        setDecision(null);
        setDecisionError("");
      }}
      variant={decision?.status === 2 ? "danger" : decision?.status === 1 ? "success" : "warning"}
      title={decision?.status === 1 ? t("verify") : decision?.status === 2 ? t("reject") : t("reopen")}
      description={
        decision && decision.ids.length > 1
          ? t("batchHint", { count: decision.ids.length })
          : decision?.status === 0
            ? t("reopenHint")
            : decision?.status === 1
              ? t("verifyHint")
              : t("reasonHint")
      }
      confirmLabel={t("save")}
      onConfirm={applyDecision}
    >
      {decision && decision.status !== 1 ? (
        <div className="space-y-3">
          {decision.status === 2 ? (
            <div className="flex flex-wrap gap-1.5">
              {QUICK_REJECT_KEYS.map((key) => {
                const label = t(`quickReasons.${key}`);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setRemarks((current) => {
                        const trimmed = current.trim();
                        if (!trimmed) return label;
                        if (trimmed.includes(label)) return current;
                        return `${trimmed}; ${label}`.slice(0, 200);
                      });
                      if (decisionError) setDecisionError("");
                    }}
                    className="cursor-pointer rounded-full border border-border bg-surface-muted px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-800"
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          ) : null}
          <TextAreaField
            label={t("reason")}
            required
            rows={3}
            maxLength={200}
            value={remarks}
            onChange={(value) => {
              setRemarks(value);
              if (decisionError) setDecisionError("");
            }}
            placeholder={t("reasonPlaceholder")}
            hint={`${remarks.length}/200`}
            error={decisionError || undefined}
          />
        </div>
      ) : null}
    </ConfirmDialog>
  );

  const reviewDialogElement = review ? (
    <CustomerKycReviewDialog
      key={review.memberKycId}
      row={review}
      canVerify={canVerifyKycDocument(review, ownUserId)}
      hasConfirmOpen={decision != null}
      formatDate={formatDate}
      onClose={() => setReview(null)}
      onNext={nextReviewRow ? () => setReview(nextReviewRow) : undefined}
      onDecision={(status) => startDecision([review.memberKycId], status)}
    />
  ) : null;

  if (isMemberDetail) {
    return (
      <ModulePageShell
        page={onboardingModulePages.customerKyc}
        actions={
          <Button
            type="button"
            icon={Plus}
            disabled={locked}
            tooltip={locked ? t("memberLocked") : undefined}
            onClick={() => setCaptureOpen(true)}
          >
            {t("capture")}
          </Button>
        }
      >
        <CustomerKycMemberView
          highlightedKycId={Number(searchParams.get("kyc_id")) || undefined}
          member={member}
          loading={listLoading}
          locked={locked}
          hasPhotoId={hasPhotoId}
          activeRows={activeRows}
          inactiveRows={inactiveRows}
          revealed={revealed}
          ownUserId={ownUserId}
          formatDate={formatDate}
          onBack={() => writeQuery({ member_id: null, kyc_id: null })}
          onToggleReveal={toggleReveal}
          onReview={setReview}
          onEdit={setEditing}
          onDecision={startDecision}
          onToggleStatus={toggleDocumentStatus}
        />
        {captureOpen ? (
          <CaptureDocumentsModal
            open={captureOpen}
            member={member}
            existing={rows}
            types={types}
            onClose={() => setCaptureOpen(false)}
            onSaved={saved}
          />
        ) : null}
        {editing != null ? (
          <EditDocumentModal
            document={editing}
            member={member}
            types={types}
            onClose={() => setEditing(null)}
            onSaved={saved}
          />
        ) : null}
        {reviewDialogElement}
        {decisionConfirmDialog}
      </ModulePageShell>
    );
  }

  return (
    <ModulePageShell page={onboardingModulePages.customerKyc}>
      <CustomerKycSummaryCards
        tab={tab}
        counts={counts}
        countsLoading={countsLoading}
        countsError={countsError}
        onRetryCounts={() => setReloadKey((value) => value + 1)}
        onSelectTab={(nextTab) => {
          setSelected([]);
          writeQuery({ tab: nextTab === "pending" ? null : nextTab }, true);
        }}
      />
      <CustomerKycTable
        tab={tab}
        rows={rows}
        loading={listLoading}
        error={listError}
        page={page}
        pageSize={pageSize}
        total={total}
        lastPage={lastPage}
        selected={selected}
        revealed={revealed}
        ownUserId={ownUserId}
        formatDate={formatDate}
        formatExactDateTime={formatExactDateTime}
        formatRelativeTime={formatRelativeTime}
        onRetry={() => setReloadKey((value) => value + 1)}
        onClearFilters={() =>
          writeQuery({ keyword: null, branch_id: null, doc_type_cd: null, inactive: null, tab: null }, true)
        }
        onPageChange={(next) => writeQuery({ page: String(next) })}
        onPageSizeChange={(size) => writeQuery({ per_page: String(size), page: null }, true)}
        onSelectionChange={setSelected}
        onSelectMember={(nextMemberId) => writeQuery({ member_id: String(nextMemberId) })}
        onToggleReveal={toggleReveal}
        onReview={setReview}
        onEdit={setEditing}
        onStartDecision={startDecision}
        onToggleStatus={toggleDocumentStatus}
        toolbar={
          <CustomerKycFilters
            draftKeyword={draftKeyword}
            branchBound={branchBound}
            branchId={branchId}
            branches={branches}
            docType={docType}
            types={types}
            typesLoading={typesLoading}
            showInactive={showInactive}
            hasQueueFilters={hasQueueFilters}
            onDraftKeywordChange={setDraftKeyword}
            onBranchChange={(value) => writeQuery({ branch_id: value || null }, true)}
            onDocTypeChange={(value) => writeQuery({ doc_type_cd: value || null }, true)}
            onEnsureDocTypes={ensureDocTypes}
            onShowInactiveChange={(checked) => writeQuery({ inactive: checked ? "1" : null }, true)}
            onResetFilters={() =>
              writeQuery({ keyword: null, branch_id: null, doc_type_cd: null, inactive: null }, true)
            }
            onOpenCapturePicker={() => {
              setPickerOpened(true);
              setPickerOpen(true);
            }}
          />
        }
      />
      {pickerOpen || pickerOpened ? (
        <MemberPickerModal
          open={pickerOpen}
          branchId={branchBound && user?.branchId ? Number(user.branchId) : undefined}
          showBranchFilter={!branchBound}
          onClose={() => setPickerOpen(false)}
          onSelect={(picked) => {
            setPickerOpen(false);
            writeQuery({ member_id: String(picked.memberId), kyc_id: null });
          }}
        />
      ) : null}
      {editing != null ? (
        <EditDocumentModal
          document={editing}
          member={null}
          types={types}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      ) : null}
      {decisionConfirmDialog}
      {reviewDialogElement}
    </ModulePageShell>
  );
}
