"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DateField, SelectField, TextField } from "@/components/ui/Form";
import { Modal } from "@/components/ui/Modal";
import { formatDateDMY } from "@/lib/date-format";
import { fetchChargeSetups, type ChargeSetup } from "@/features/master/charges-setup";
import type { FinYear } from "@/features/master/fin-year";
import { finalizeLoanDrafts } from "./services/opening-loan-client";
import {
  loanFinalizeInputSchema,
  type LoanDraft,
  type LoanFinalizeDetail,
  type LoanFinalizeResult,
} from "./services/opening-loan.schemas";
import { openingDateBeforeFinancialYear, openingDateToInput } from "./services/opening-date";

type InstallmentRow = {
  key: string;
  dueDate: string;
  principalDue: string;
  interestDue: string;
};

type ChargeRow = {
  key: string;
  chargeId: string;
  chargeAmount: string;
  taxAmount: string;
};

type DraftOverrides = {
  expanded: boolean;
  installments: InstallmentRow[];
  charges: ChargeRow[];
};

const MONEY_PATTERN = /^\d{1,8}(?:\.\d{1,2})?$/;

function todayLocal(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function toPaise(value: string | null | undefined): number | null {
  if (!value || !MONEY_PATTERN.test(value.trim())) return null;
  const [whole, frac = ""] = value.trim().split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0").slice(0, 2));
}

function draftMissingRequirements(row: LoanDraft): string[] {
  const missing: string[] = [];
  if (!openingDateToInput(row.disb_date)) missing.push("disbursement date");
  if (
    row.repay_type_cd == null ||
    row.repay_schedule_cd == null ||
    row.loan_duration == null ||
    row.duration_cd == null
  ) {
    missing.push("repayment terms");
  }
  if (row.opening_balance_prn == null || row.opening_balance_prn.trim() === "") {
    missing.push("opening principal");
  }
  return missing;
}

export function LoanFinalizeModal({
  open,
  drafts,
  selectedFinYear,
  branchId,
  onClose,
  onFinalized,
}: {
  open: boolean;
  drafts: LoanDraft[];
  selectedFinYear?: FinYear;
  branchId?: number;
  onClose: () => void;
  onFinalized: (result: LoanFinalizeResult) => void;
}) {
  const beforeFy = openingDateBeforeFinancialYear(selectedFinYear?.startDate);
  const today = todayLocal();
  const maxDate = beforeFy ? (beforeFy < today ? beforeFy : today) : today;
  const defaultAsOnDate = maxDate;
  const [asOnDate, setAsOnDate] = useState(defaultAsOnDate);
  const [overrides, setOverrides] = useState<Record<number, DraftOverrides>>({});
  const [chargesCatalog, setChargesCatalog] = useState<ChargeSetup[]>([]);
  const [chargesLoading, setChargesLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [seenOpen, setSeenOpen] = useState(false);

  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open) {
      setAsOnDate(maxDate);
      setOverrides({});
      setError("");
    }
  }

  useEffect(() => {
    if (!open || chargesCatalog.length > 0) return;
    let cancelled = false;
    setChargesLoading(true);
    fetchChargeSetups("loan", { page: 1, perPage: 200, isActive: 1 })
      .then((res) => {
        if (!cancelled) {
          setChargesCatalog(res.items.filter((item) => item.isActive));
        }
      })
      .catch(() => {
        if (!cancelled) setChargesCatalog([]);
      })
      .finally(() => {
        if (!cancelled) setChargesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, chargesCatalog.length]);

  const readinessIssues = useMemo(
    () =>
      drafts
        .map((draft) => ({ draft, missing: draftMissingRequirements(draft) }))
        .filter((entry) => entry.missing.length > 0),
    [drafts],
  );

  function getOverride(openingId: number): DraftOverrides {
    return overrides[openingId] ?? { expanded: false, installments: [], charges: [] };
  }

  function updateOverride(openingId: number, patch: Partial<DraftOverrides>) {
    setOverrides((current) => ({
      ...current,
      [openingId]: {
        ...(current[openingId] ?? { expanded: false, installments: [], charges: [] }),
        ...patch,
      },
    }));
    setError("");
  }

  function addInstallment(openingId: number) {
    const current = getOverride(openingId);
    updateOverride(openingId, {
      expanded: true,
      installments: [
        ...current.installments,
        {
          key: `${openingId}-inst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          dueDate: "",
          principalDue: "",
          interestDue: "0.00",
        },
      ],
    });
  }

  function addCharge(openingId: number) {
    const current = getOverride(openingId);
    updateOverride(openingId, {
      expanded: true,
      charges: [
        ...current.charges,
        {
          key: `${openingId}-chg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          chargeId: "",
          chargeAmount: "",
          taxAmount: "0.00",
        },
      ],
    });
  }

  async function submit() {
    if (busy || drafts.length === 0) return;
    setError("");

    if (!asOnDate) {
      setError("Select the opening balance as-on date.");
      return;
    }
    if (asOnDate > maxDate) {
      setError(
        beforeFy
          ? `Opening balance as on date must be before the active financial year (on or before ${formatDateDMY(maxDate)}).`
          : "As-on date cannot be in the future.",
      );
      return;
    }
    if (readinessIssues.length > 0) {
      const first = readinessIssues[0]!;
      setError(
        `Draft ${first.draft.ref_ac_no || `#${first.draft.opening_id}`} is missing ${first.missing.join(", ")}. Edit it before finalizing.`,
      );
      return;
    }

    const details: LoanFinalizeDetail[] = [];
    for (const draft of drafts) {
      const entry = overrides[draft.opening_id];
      if (!entry) continue;

      const installments = entry.installments.map((row, index) => ({
        index,
        due_date: row.dueDate.trim(),
        principal_due: row.principalDue.trim(),
        interest_due: row.interestDue.trim() || "0.00",
      }));

      if (installments.length > 0) {
        for (const inst of installments) {
          if (!inst.due_date || !MONEY_PATTERN.test(inst.principal_due) || !MONEY_PATTERN.test(inst.interest_due)) {
            setError(
              `Complete due date, principal, and interest for installment #${inst.index + 1} on ${draft.ref_ac_no || `#${draft.opening_id}`}.`,
            );
            return;
          }
        }
        const expectedDisb = toPaise(draft.loan_amount);
        const totalPrincipal = installments.reduce(
          (sum, row) => sum + (toPaise(row.principal_due) ?? 0),
          0,
        );
        if (expectedDisb != null && totalPrincipal !== expectedDisb) {
          setError(
            `Total custom installment principal for ${draft.ref_ac_no || `#${draft.opening_id}`} must equal the disbursement amount (₹ ${draft.loan_amount}).`,
          );
          return;
        }
      }

      const charges = entry.charges.map((row, index) => ({
        index,
        charge_id: Number(row.chargeId),
        charge_amount: row.chargeAmount.trim(),
        tax_amount: row.taxAmount.trim() || "0.00",
      }));

      for (const chg of charges) {
        if (!Number.isInteger(chg.charge_id) || chg.charge_id <= 0 || !MONEY_PATTERN.test(chg.charge_amount) || !MONEY_PATTERN.test(chg.tax_amount)) {
          setError(
            `Complete charge selection and amounts for charge #${chg.index + 1} on ${draft.ref_ac_no || `#${draft.opening_id}`}.`,
          );
          return;
        }
      }

      if (installments.length > 0 || charges.length > 0) {
        details.push({
          opening_id: draft.opening_id,
          ...(installments.length > 0
            ? {
                installments: installments.map(({ due_date, principal_due, interest_due }) => ({
                  due_date,
                  principal_due,
                  interest_due,
                })),
              }
            : {}),
          ...(charges.length > 0
            ? {
                charges: charges.map(({ charge_id, charge_amount, tax_amount }) => ({
                  charge_id,
                  charge_amount,
                  tax_amount,
                })),
              }
            : {}),
        });
      }
    }

    const parsed = loanFinalizeInputSchema.safeParse({
      opening_ids: drafts.map((d) => d.opening_id),
      as_on_date: asOnDate,
      ...(branchId != null ? { branch_id: branchId } : {}),
      ...(details.length > 0 ? { details } : {}),
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || "Invalid loan finalization parameters.");
      return;
    }

    setBusy(true);
    try {
      const result = await finalizeLoanDrafts(parsed.data);
      onFinalized(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not finalize selected loan drafts.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      confirmOnClose={false}
      confirmOnSave={false}
      size="xl"
      title={`Finalize ${drafts.length} loan draft${drafts.length === 1 ? "" : "s"}`}
      subtitle="Creates the loan application, sanction, active account, historical disbursement, schedule, and opening balance reconciliation without GL vouchers."
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="button"
            icon={Check}
            loading={busy}
            disabled={drafts.length === 0 || readinessIssues.length > 0}
            onClick={() => void submit()}
          >
            Finalize {drafts.length} draft{drafts.length === 1 ? "" : "s"}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <DateField
            label="Opening balance as on date"
            value={asOnDate}
            onChange={(value) => {
              setAsOnDate(value);
              setError("");
            }}
            max={maxDate}
            required
            hint={
              beforeFy
                ? `Before the active financial year (on or before ${formatDateDMY(maxDate)}).`
                : `Effective date for recorded balances (on or before ${formatDateDMY(maxDate)}).`
            }
          />
          <div className="rounded-xl border border-border bg-surface-muted/50 p-3 text-xs text-muted">
            <p className="font-medium text-slate-800">Before finalizing</p>
            <p className="mt-1">
              Each draft requires a disbursement date, complete repayment terms, and an opening principal balance. If accrued regular interest applies, ensure it is recorded (or zero).
            </p>
          </div>
        </div>

        {readinessIssues.length > 0 ? (
          <Alert tone="warning">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-medium">
                  {readinessIssues.length} selected draft{readinessIssues.length === 1 ? " is" : "s are"} incomplete
                </p>
                <p className="mt-0.5 text-xs">
                  Edit incomplete drafts first so disbursement date, repayment terms, and opening principal are filled.
                </p>
              </div>
            </div>
          </Alert>
        ) : null}

        {error ? <Alert tone="error">{error}</Alert> : null}

        <div className="max-h-[26rem] space-y-2.5 overflow-y-auto pr-1">
          {drafts.map((draft) => {
            const missing = draftMissingRequirements(draft);
            const entry = getOverride(draft.opening_id);
            const disbIso = openingDateToInput(draft.disb_date);
            const overrideCount = entry.installments.length + entry.charges.length;

            return (
              <div
                key={draft.opening_id}
                className="rounded-xl border border-border bg-surface p-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-900">
                        {draft.ref_ac_no || `Draft #${draft.opening_id}`}
                      </span>
                      <span className="font-medium text-slate-900">
                        {draft.customer_name || "—"}
                      </span>
                      {draft.customer_code ? (
                        <span className="font-mono text-xs text-muted">
                          {draft.customer_code}
                        </span>
                      ) : null}
                      {missing.length > 0 ? (
                        <Badge tone="warning" caps={false}>
                          Missing: {missing.join(", ")}
                        </Badge>
                      ) : (
                        <Badge tone="success" caps={false}>
                          Ready
                        </Badge>
                      )}
                      {overrideCount > 0 ? (
                        <Badge tone="info" caps={false}>
                          {overrideCount} custom item{overrideCount === 1 ? "" : "s"}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {draft.scheme_name || draft.scheme_code || "—"}
                      {" · "}Disbursed: ₹ {draft.loan_amount ?? "—"}
                      {disbIso ? ` on ${formatDateDMY(disbIso)}` : ""}
                      {" · "}Principal: ₹ {draft.opening_balance_prn ?? "—"}
                      {" · "}Interest: ₹ {draft.opening_balance_intt ?? "0.00"}
                      {draft.opening_od_intt && Number(draft.opening_od_intt) > 0
                        ? ` · OD Intt: ₹ ${draft.opening_od_intt}`
                        : ""}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    icon={entry.expanded ? ChevronUp : ChevronDown}
                    onClick={() => updateOverride(draft.opening_id, { expanded: !entry.expanded })}
                  >
                    {entry.expanded ? "Hide overrides" : "Installments / charges"}
                  </Button>
                </div>

                {entry.expanded ? (
                  <div className="mt-3 space-y-4 border-t border-border pt-3">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-slate-800">
                            Original schedule override (optional)
                          </p>
                          <p className="text-[11px] text-muted">
                            Leave empty to auto-build from scheme &amp; EMI. If supplied, order by due date and match disbursement (₹ {draft.loan_amount ?? "0.00"}).
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          icon={Plus}
                          onClick={() => addInstallment(draft.opening_id)}
                        >
                          Add installment
                        </Button>
                      </div>
                      {entry.installments.map((inst, idx) => (
                        <div
                          key={inst.key}
                          className="grid grid-cols-1 gap-2 rounded-lg border border-border bg-surface-muted/30 p-2.5 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
                        >
                          <DateField
                            label={`Due date #${idx + 1}`}
                            value={inst.dueDate}
                            onChange={(value) => {
                              const next = [...entry.installments];
                              next[idx] = { ...inst, dueDate: value };
                              updateOverride(draft.opening_id, { installments: next });
                            }}
                            required
                          />
                          <TextField
                            label="Principal due"
                            value={inst.principalDue}
                            onChange={(value) => {
                              const next = [...entry.installments];
                              next[idx] = { ...inst, principalDue: value };
                              updateOverride(draft.opening_id, { installments: next });
                            }}
                            inputMode="decimal"
                            required
                          />
                          <TextField
                            label="Interest due"
                            value={inst.interestDue}
                            onChange={(value) => {
                              const next = [...entry.installments];
                              next[idx] = { ...inst, interestDue: value };
                              updateOverride(draft.opening_id, { installments: next });
                            }}
                            inputMode="decimal"
                            required
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="danger"
                            icon={Trash2}
                            aria-label={`Remove installment ${idx + 1}`}
                            onClick={() =>
                              updateOverride(draft.opening_id, {
                                installments: entry.installments.filter((_, i) => i !== idx),
                              })
                            }
                          />
                        </div>
                      ))}
                    </div>

                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-slate-800">
                            Historical outstanding charges (optional)
                          </p>
                          <p className="text-[11px] text-muted">
                            Add only documented unpaid fees belonging to this legacy loan.
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          icon={Plus}
                          disabled={chargesLoading || chargesCatalog.length === 0}
                          onClick={() => addCharge(draft.opening_id)}
                        >
                          Add charge
                        </Button>
                      </div>
                      {entry.charges.map((chg, idx) => (
                        <div
                          key={chg.key}
                          className="grid grid-cols-1 gap-2 rounded-lg border border-border bg-surface-muted/30 p-2.5 sm:grid-cols-[1.4fr_1fr_1fr_auto] sm:items-end"
                        >
                          <SelectField
                            label="Charge"
                            value={chg.chargeId}
                            onChange={(value) => {
                              const next = [...entry.charges];
                              next[idx] = { ...chg, chargeId: value };
                              updateOverride(draft.opening_id, { charges: next });
                            }}
                            options={chargesCatalog.map((c) => ({
                              value: String(c.chargeId),
                              label: c.chargeName,
                            }))}
                            placeholder="Select charge"
                            required
                          />
                          <TextField
                            label="Charge amount"
                            value={chg.chargeAmount}
                            onChange={(value) => {
                              const next = [...entry.charges];
                              next[idx] = { ...chg, chargeAmount: value };
                              updateOverride(draft.opening_id, { charges: next });
                            }}
                            inputMode="decimal"
                            required
                          />
                          <TextField
                            label="Tax amount"
                            value={chg.taxAmount}
                            onChange={(value) => {
                              const next = [...entry.charges];
                              next[idx] = { ...chg, taxAmount: value };
                              updateOverride(draft.opening_id, { charges: next });
                            }}
                            inputMode="decimal"
                            required
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="danger"
                            icon={Trash2}
                            aria-label={`Remove charge ${idx + 1}`}
                            onClick={() =>
                              updateOverride(draft.opening_id, {
                                charges: entry.charges.filter((_, i) => i !== idx),
                              })
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}
