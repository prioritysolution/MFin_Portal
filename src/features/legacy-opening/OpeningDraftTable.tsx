"use client";

import { useEffect, useState } from "react";
import { Check, FileDown, Pencil, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import {
  deleteDrafts,
  downloadDrafts,
  fetchDrafts,
  finalizeDrafts,
} from "./services/opening-deposit-client";
import type { OpeningDraft } from "./services/opening-deposit.schemas";
import { formatDateDMY } from "@/lib/date-format";

export function OpeningDraftTable({
  type,
  revision,
  onEdit,
}: {
  type: 1 | 2 | 3 | 4 | 5;
  revision: number;
  onEdit: (row: OpeningDraft) => void;
}) {
  const t = useTranslations("legacyOpening.draftTable");
  const tAct = useTranslations("legacyOpening.actions");
  const [items, setItems] = useState<OpeningDraft[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [meta, setMeta] = useState<{
    total: number;
    last_page: number;
    opening_balance_total?: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [listError, setListError] = useState("");
  const [actionError, setActionError] = useToastText();
  const [notice, setNotice] = useToastText();
  const [reload, setReload] = useState(0);
  const [pending, setPending] = useState<{ action: "delete" | "finalize"; ids: number[] } | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setListError("");
    fetchDrafts(type, page, pageSize, undefined, `${revision}:${reload}`)
      .then((result) => {
        if (!cancelled) {
          setItems(result.data);
          setMeta(result.meta);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setItems([]);
          setMeta(null);
          setListError(err instanceof Error ? err.message : t("loadError"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [type, page, pageSize, revision, reload, t]);

  async function runBatch() {
    if (!pending || busy) return;
    setBusy(true);
    setActionError("");
    setNotice("");
    try {
      if (pending.action === "delete") await deleteDrafts(pending.ids);
      else await finalizeDrafts(pending.ids);
      setNotice(
        pending.action === "delete"
          ? t("deletedNotice")
          : type === 2
            ? t("finalizeNoticeFd")
            : type === 3
              ? t("finalizeNoticeShare")
              : type === 4
                ? t("finalizeNoticeGf")
                : type === 5
                  ? t("finalizeNoticeTf")
                  : t("finalizeNoticeSb"),
      );
      setSelected([]);
      setPending(null);
      setPage(1);
      setReload((value) => value + 1);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t("updateError"));
      setPending(null);
    } finally {
      setBusy(false);
    }
  }

  const columns: DataTableColumn<OpeningDraft>[] = [
    { id: "type", header: t("columns.accountType"), cell: (row) => row.account_type || "—" },
    { id: "reference", header: t("columns.accountRef"), cell: (row) => row.ref_ac_no || "—" },
    {
      id: "customer",
      header: t("columns.customerGroup"),
      cell: (row) => (
        <div>
          <p className="font-medium text-foreground">{row.customer_name || "—"}</p>
          <p className="text-xs text-muted">{row.customer_code || "—"}</p>
        </div>
      ),
    },
    ...(type === 5
      ? [
          {
            id: "installment",
            header: t("columns.monthlyInstallment"),
            cell: (row: OpeningDraft) =>
              row.installment_amount ? `₹ ${row.installment_amount}` : "—",
          },
        ]
      : []),
    ...(type === 2
      ? [
          {
            id: "product",
            header: t("columns.product"),
            cell: (row: OpeningDraft) =>
              row.prod_type_desc ||
              (row.prod_type_cd != null
                ? t("productPrefix", { id: row.prod_type_cd })
                : "—"),
          },
          {
            id: "scheme",
            header: t("columns.scheme"),
            cell: (row: OpeningDraft) => row.scheme_name || row.scheme_code || "—",
          },
          {
            id: "amount",
            header: t("columns.installmentDeposit"),
            align: "end" as const,
            cell: (row: OpeningDraft) =>
              row.installment_amount ? `₹ ${row.installment_amount}` : "—",
          },
          {
            id: "rate",
            header: t("columns.ratePa"),
            cell: (row: OpeningDraft) => (row.intt_rate != null ? `${row.intt_rate}%` : "—"),
          },
          {
            id: "tenure",
            header: t("columns.tenure"),
            cell: (row: OpeningDraft) => {
              if (row.tenure == null) return "—";
              const unit =
                row.term_cd === 1
                  ? t("units.days")
                  : row.term_cd === 2
                    ? t("units.weeks")
                    : row.term_cd === 3
                      ? t("units.months")
                      : row.term_cd === 4
                        ? t("units.years")
                        : t("termPrefix", { id: row.term_cd ?? "" });
              return `${row.tenure} ${unit}`;
            },
          },
          {
            id: "maturityDate",
            header: t("columns.maturityDate"),
            cell: (row: OpeningDraft) => formatDateDMY(row.maturity_date),
          },
          {
            id: "maturityAmount",
            header: t("columns.maturityAmount"),
            align: "end" as const,
            cell: (row: OpeningDraft) => (row.maturity_amt ? `₹ ${row.maturity_amt}` : "—"),
          },
        ]
      : type === 3
        ? [
            {
              id: "shares",
              header: t("columns.noOfShares"),
              cell: (row: OpeningDraft) => row.no_of_shares ?? "—",
            },
            {
              id: "faceValue",
              header: t("columns.faceValue"),
              cell: (row: OpeningDraft) => (row.face_value ? `₹ ${row.face_value}` : "—"),
            },
          ]
        : type === 4 || type === 5
          ? [
              {
                id: "rate",
                header: t("columns.interestRatePa"),
                cell: (row: OpeningDraft) => (row.intt_rate != null ? `${row.intt_rate}%` : "—"),
              },
            ]
          : [
              {
                id: "scheme",
                header: t("columns.scheme"),
                cell: (row: OpeningDraft) => row.scheme_name || "—",
              },
            ]),
    {
      id: "date",
      header: t("columns.openingDate"),
      cell: (row) => formatDateDMY(row.opening_date),
    },
    ...(type === 1 || type === 2
      ? [
          {
            id: "asOnDate",
            header: t("columns.balanceAsOn"),
            cell: (row: OpeningDraft) => formatDateDMY(row.as_on_date),
          },
        ]
      : []),
    {
      id: "balance",
      header: t("columns.openingBalance"),
      align: "end" as const,
      cell: (row) => `₹ ${row.opening_balance}`,
    },
  ];

  const finalizeTitle =
    type === 2
      ? t("finalizeTitleFd")
      : type === 3
        ? t("finalizeTitleShare")
        : type === 4
          ? t("finalizeTitleGf")
          : type === 5
            ? t("finalizeTitleTf")
            : t("finalizeTitleSb");

  const finalizeDescription = (count: number) =>
    type === 2
      ? t("finalizeDescFd", { count })
      : type === 3
        ? t("finalizeDescShare", { count })
        : type === 4
          ? t("finalizeDescGf", { count })
          : type === 5
            ? t("finalizeDescTf", { count })
            : t("finalizeDescSb", { count });

  return (
    <div className="space-y-3">
      <PageToast message={notice} />
      <PageToast message={actionError} tone="error" />
      <DataTable
        title={t("title")}
        description={t("description", {
          total: meta?.total ?? 0,
          balance: meta?.opening_balance_total ?? "0.00",
        })}
        data={items}
        columns={columns}
        getRowKey={(row) => String(row.opening_id)}
        loading={loading}
        error={Boolean(listError)}
        errorMessage={listError}
        onRetry={() => setReload((value) => value + 1)}
        emptyTitle={t("emptyTitle")}
        emptyMessage={t("emptyMessage")}
        minHeight="0"
        minWidth="850px"
        selection={{
          getRowKey: (row) => String(row.opening_id),
          selectedKeys: selected,
          onSelectionChange: setSelected,
        }}
        rowActions={{
          render: (row) => (
            <div className="flex gap-1">
              <Button
                size="sm"
                variant="secondary"
                icon={Pencil}
                aria-label={t("editAria", { ref: row.ref_ac_no || String(row.opening_id) })}
                onClick={() => onEdit(row)}
              />
              <Button
                size="sm"
                variant="danger"
                icon={Trash2}
                aria-label={t("deleteAria", { ref: row.ref_ac_no || String(row.opening_id) })}
                onClick={() => setPending({ action: "delete", ids: [row.opening_id] })}
              />
            </div>
          ),
        }}
        pagination={{
          page,
          pageSize,
          total: meta?.total ?? 0,
          totalPages: meta?.last_page,
          pageSizeOptions: [20, 50, 100, 200],
          onPageChange: (value) => {
            setPage(value);
            setSelected([]);
          },
          onPageSizeChange: (value) => {
            setPageSize(value);
            setPage(1);
            setSelected([]);
          },
        }}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="danger"
          icon={Trash2}
          disabled={!selected.length || selected.length > 200 || busy}
          onClick={() => setPending({ action: "delete", ids: selected.map(Number) })}
        >
          {tAct("deleteSelected", { count: selected.length })}
        </Button>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            icon={FileDown}
            disabled={busy}
            onClick={() => {
              setActionError("");
              void downloadDrafts(type).catch((err: unknown) =>
                setActionError(err instanceof Error ? err.message : t("exportError")),
              );
            }}
          >
            {tAct("exportFilteredExcel")}
          </Button>
          <Button
            icon={Check}
            disabled={!selected.length || selected.length > 200 || busy}
            onClick={() => setPending({ action: "finalize", ids: selected.map(Number) })}
          >
            {tAct("finalizeSelected", { count: selected.length })}
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={pending !== null}
        onClose={() => {
          if (!busy) setPending(null);
        }}
        onConfirm={runBatch}
        actionType={pending?.action === "finalize" ? "approve" : "delete"}
        title={pending?.action === "finalize" ? finalizeTitle : t("deleteTitle")}
        description={
          pending?.action === "finalize"
            ? finalizeDescription(pending.ids.length)
            : t("deleteDesc", { count: pending?.ids.length ?? 0 })
        }
        confirmLabel={pending?.action === "finalize" ? tAct("finalize") : tAct("delete")}
        loading={busy}
      />
    </div>
  );
}
