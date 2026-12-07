"use client";

import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { Alert } from "@/components/ui/Alert";
import { Modal } from "@/components/ui/Modal";
import { fetchVoucherApprovalDetails, isFinanceApprovalClientError } from "../services/finance-approval-client";
import type { FinanceApprovalItem, VoucherApprovalDetails, VoucherApprovalPage } from "../types/finance-approval.types";

type Props = { page: VoucherApprovalPage; item: FinanceApprovalItem; onClose: () => void };
type Line = VoucherApprovalDetails["lines"][number];

export function VoucherApprovalDetailModal({ page, item, onClose }: Props) {
  const t = useTranslations("financeApproval");
  const format = useFormatter();
  const [data, setData] = useState<VoucherApprovalDetails | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void fetchVoucherApprovalDetails(page, item.recordId, controller.signal)
      .then(setData)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setError(isFinanceApprovalClientError(error) ? error.message : t("loadError"));
      });
    return () => controller.abort();
  }, [page, item.recordId, t]);

  const money = (value: number | null) => value == null ? "—" : format.number(value, { style: "currency", currency: "INR" });
  const columns: DataTableColumn<Line>[] = [
    { id: "ledger", header: t("ledger"), cell: (line) => line.ledger || "—" },
    { id: "subledger", header: t("subledger"), cell: (line) => line.subledger || "—" },
    { id: "debit", header: t("debit"), align: "end", cell: (line) => money(line.debit) },
    { id: "credit", header: t("credit"), align: "end", cell: (line) => money(line.credit) },
  ];

  return (
    <Modal open title={t("details")} subtitle={item.referenceNo || String(item.recordId)} onClose={onClose}>
      {error ? <Alert tone="error">{error}</Alert> : null}
      {data ? (
        <div className="space-y-4">
          <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
            {[
              [t("reference"), data.reference || item.referenceNo],
              [t("voucherDate"), data.date],
              [t("status"), data.status || item.statusDescription],
              [t("requestedBy"), data.maker || item.requestedByName],
              [t("checker"), data.checker],
              [t("totalDebit"), money(data.totalDebit)],
              [t("totalCredit"), money(data.totalCredit)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-muted">{label}</dt>
                <dd className="font-medium">{value || "—"}</dd>
              </div>
            ))}
          </dl>
          {data.particulars ? <p className="whitespace-pre-wrap text-sm">{data.particulars}</p> : null}
        </div>
      ) : null}
      {!error ? (
        <DataTable
          title={t("ledgerLines")}
          data={data?.lines ?? []}
          columns={columns}
          getRowKey={(_, index) => String(index)}
          loading={data == null}
        />
      ) : null}
    </Modal>
  );
}
