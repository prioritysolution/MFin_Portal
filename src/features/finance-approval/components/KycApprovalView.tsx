"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ExternalLink, RefreshCw, XCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { PageHeader } from "@/components/shared/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SelectField, TextAreaField, TextField } from "@/components/ui/Form";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { fetchApplOptions } from "@/features/master/appl-options/services/appl-options-client";
import { fetchBranchList } from "@/features/master/branch/services/branch-client";
import { OPT_GROUP_DOC_TYPE } from "@/features/onboarding/group-kyc/lib/group-kyc-rules";
import { fetchKycQueue, kycFileUrl, kycRowId, submitKycDecision, type KycQueue, type KycQueueRow } from "../services/approval-kyc-client";
import { isFinanceApprovalClientError } from "../services/finance-approval-client";

type Options = { value: string; label: string }[];
type Props = { isHead: boolean; branchName: string };

export function KycApprovalView(props: Props) {
  const t = useTranslations("financeApproval");
  const [kind, setKind] = useState<KycQueue>("members");

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("pages.kyc")} />
      <div role="group" aria-label={t("pages.kyc")} className="flex gap-2">
        {(["members", "groups"] as const).map((value) => (
          <Button key={value} type="button" variant={kind === value ? "primary" : "secondary"}
            aria-pressed={kind === value} onClick={() => setKind(value)}>
            {t(value)}
          </Button>
        ))}
      </div>
      <KycQueueTable key={kind} kind={kind} {...props} />
    </div>
  );
}

function KycQueueTable({ kind, isHead, branchName }: Props & { kind: KycQueue }) {
  const t = useTranslations("financeApproval");
  const kyc = useTranslations("onboarding.customerKyc");
  const [rows, setRows] = useState<KycQueueRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filtersError, setFiltersError] = useState("");
  const [branches, setBranches] = useState<Options>([]);
  const [docTypes, setDocTypes] = useState<Options>([]);
  const [branch, setBranch] = useState("");
  const [docType, setDocType] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(50);
  const [refresh, setRefresh] = useState(0);
  const [decision, setDecision] = useState<{ row: KycQueueRow; status: 1 | 2 } | null>(null);
  const [remarks, setRemarks] = useState("");
  const [actionError, setActionError] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const [toast, setToast] = useToastText();

  useEffect(() => {
    let cancelled = false;
    void fetchApplOptions(kind === "members" ? 33 : OPT_GROUP_DOC_TYPE)
      .then((options) => {
        if (!cancelled) setDocTypes(options.filter((option) => option.isActive).map((option) => ({
          value: String(option.optCode),
          label: option.optDescription,
        })));
      })
      .catch(() => { if (!cancelled) setFiltersError(t("docTypesLoadError")); });
    if (isHead) {
      void fetchBranchList({ page: 1, perPage: 200, isActive: 1 })
        .then((result) => {
          if (!cancelled) setBranches(result.items.map((item) => ({ value: String(item.branchId), label: item.branchName })));
        })
        .catch(() => { if (!cancelled) setFiltersError(t("branchLoadError")); });
    }
    return () => { cancelled = true; };
  }, [kind, isHead, t]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const timer = window.setTimeout(() => {
      const query = new URLSearchParams({ page: String(page), per_page: String(perPage) });
      if (branch && isHead) query.set("branch_id", branch);
      if (docType) query.set("doc_type_cd", docType);
      if (search.trim()) query.set(kind === "members" ? "keyword" : "group_id", search.trim());
      void fetchKycQueue(kind, query, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) return;
          const last = Math.max(1, Math.ceil(result.total / perPage));
          if (page > last) {
            setPage(last);
            return;
          }
          setRows(result.items);
          setTotal(result.total);
          setLoading(false);
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          setError(isFinanceApprovalClientError(error) ? error.message : t("loadError"));
          setRows([]);
          setTotal(0);
          setLoading(false);
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [branch, docType, isHead, kind, page, perPage, refresh, search, t]);

  function startDecision(row: KycQueueRow, status: 1 | 2) {
    setRemarks("");
    setActionError("");
    setDecision({ row, status });
  }

  async function saveDecision() {
    if (!decision || pending.current) return;
    if (decision.status === 2 && !remarks.trim()) {
      setActionError(kyc("reasonRequired"));
      return;
    }
    pending.current = true;
    setSaving(true);
    setActionError("");
    try {
      const message = await submitKycDecision(kind, kycRowId(decision.row), decision.status, remarks.trim());
      setToast(message || kyc(decision.status === 1 ? "verified" : "rejected"));
      setDecision(null);
      setRefresh((value) => value + 1);
    } catch (error) {
      setActionError(isFinanceApprovalClientError(error) ? error.message : kyc("requestFailed"));
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  const columns: DataTableColumn<KycQueueRow>[] = [
    {
      id: "owner",
      header: kind === "members" ? kyc("member") : t("group"),
      cell: (row) => (
        <div>
          <p className="font-medium">{"memberName" in row ? row.memberName : row.groupName}</p>
          <p className="text-xs text-muted">{row.branchName || "—"}</p>
        </div>
      ),
    },
    {
      id: "document",
      header: kyc("document"),
      cell: (row) => (
        <div>
          <p className="font-medium">{row.docTypeDesc || row.docTypeCd}</p>
          <p className="text-xs text-muted">{"kycNoMasked" in row ? row.kycNoMasked || "—" : row.kycNo}</p>
        </div>
      ),
    },
    {
      id: "files",
      header: t("documents"),
      cell: (row) => (
        <div className="flex gap-3">
          {([["front", row.photoPath], ["back", row.backPhotoPath]] as const).map(([side, path]) => path ? (
            <a key={side} className="inline-flex items-center gap-1 text-brand underline" href={kycFileUrl(row, path)}
              target="_blank" rel="noopener noreferrer">
              {side === "front" ? kyc("front") : t("backDocument")} <ExternalLink className="size-3" aria-hidden />
            </a>
          ) : null)}
          {!row.photoPath && !row.backPhotoPath ? "—" : null}
        </div>
      ),
    },
    {
      id: "expires",
      header: kyc("expiryDate"),
      cell: (row) => (
        <div className="flex flex-wrap items-center gap-2">
          {row.expiryDate || "—"}
          {row.isExpired ? <Badge tone="danger" caps={false}>{kyc("expired")}</Badge> : null}
        </div>
      ),
    },
    { id: "status", header: kyc("status"), cell: () => <Badge tone="warning" caps={false}>{kyc("pending")}</Badge> },
  ];

  return (
    <>
      <PageToast message={toast} />
      {filtersError ? <Alert tone="error">{filtersError}</Alert> : null}
      <FilterPanel onReset={() => { setSearch(""); setBranch(""); setDocType(""); setPage(1); }}>
        <TextField
          label={kind === "members" ? kyc("search") : t("groupId")}
          placeholder={kind === "members" ? kyc("searchPlaceholder") : undefined}
          restrict={kind === "groups" ? "digits" : undefined}
          maxLength={kind === "members" ? 100 : 15}
          value={search}
          onChange={(value) => { setSearch(value); setPage(1); }}
        />
        <SelectField label={kyc("documentType")} value={docType} options={docTypes}
          placeholder={kyc("allTypes")} onChange={(value) => { setDocType(value); setPage(1); }} />
        {isHead ? (
          <SelectField label={t("branch")} value={branch} options={branches}
            placeholder={t("allBranches")} onChange={(value) => { setBranch(value); setPage(1); }} />
        ) : <TextField label={t("branch")} value={branchName} readOnly />}
      </FilterPanel>
      <DataTable
        title={t("pendingDocuments")}
        actions={<Button type="button" variant="secondary" icon={RefreshCw} loading={loading}
          onClick={() => setRefresh((value) => value + 1)}>{t("refresh")}</Button>}
        columns={columns}
        data={rows}
        getRowKey={(row) => String(kycRowId(row))}
        loading={loading}
        error={Boolean(error)}
        errorMessage={error}
        onRetry={() => setRefresh((value) => value + 1)}
        emptyTitle={kyc("emptyPending")}
        minWidth="780px"
        pagination={{ page, pageSize: perPage, total, pageSizeOptions: [20, 50, 100, 200],
          onPageChange: setPage, onPageSizeChange: (size) => { setPerPage(size); setPage(1); } }}
        rowActions={{
          header: t("decision"),
          render: (row) => {
            const disabled = loading || !row.isActive || row.verifyStatus !== 0 || kycRowId(row) <= 0;
            return (
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="success" icon={CheckCircle2} disabled={disabled}
                  onClick={() => startDecision(row, 1)}>{kyc("verify")}</Button>
                <Button type="button" size="sm" variant="danger" icon={XCircle} disabled={disabled}
                  onClick={() => startDecision(row, 2)}>{kyc("reject")}</Button>
              </div>
            );
          },
        }}
      />
      <ConfirmDialog
        open={decision != null}
        onClose={() => { if (!pending.current) setDecision(null); }}
        onConfirm={saveDecision}
        actionType={decision?.status === 1 ? "approve" : "reject"}
        title={decision?.status === 1 ? t("verifyDocument") : t("rejectDocument")}
        description={decision?.status === 1 ? kyc("verifyHint") : kyc("reasonHint")}
        itemName={decision ? ("memberName" in decision.row ? decision.row.memberName : decision.row.groupName) : undefined}
        itemType={decision?.row.docTypeDesc || kyc("document")}
        confirmLabel={decision?.status === 1 ? kyc("verify") : kyc("reject")}
        loading={saving}
        disableBackdropClick={saving}
      >
        {actionError ? <Alert tone="error">{actionError}</Alert> : null}
        <TextAreaField label={decision?.status === 2 ? t("rejectionReason") : t("remarks")}
          value={remarks} onChange={setRemarks} maxLength={200} rows={3} disabled={saving} required={decision?.status === 2} />
      </ConfirmDialog>
    </>
  );
}
