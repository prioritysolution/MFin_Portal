"use client";

import { useEffect, useRef, useState } from "react";
import { Briefcase, Save } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { FormField, TextField, TextAreaField } from "@/components/ui/Form";
import { DatePicker } from "@/components/ui/DatePicker";
import { SelectField } from "@/components/ui/Form";
import { apiDateToIso } from "@/lib/date-format";
import { Textarea } from "@/components/ui/Textarea";
import type { LoanApplicationProject } from "../../types/los.types";
import { parseRupeesToPaise } from "../utils/loan-calculations";
import { approveProject, fetchProjects } from "../../services/los-client";
import { fetchMemberLocations } from "@/features/onboarding/member-location/services/member-location-client";
import type { MemberLocation } from "@/features/onboarding/member-location/types/member-location.types";

const approvalsInFlight = new Set<number>();

export type ProjectFormDraft = {
  projectId: number | null;
  projectName: string;
  projectCategory: string;
  businessActivity: string;
  projectAddress: string;
  memberLocId?: number;
  locationMemberId?: number;
  addressTypeCd?: number | null;
  totalProjectCost: string;
  applicantContribution: string;
  otherFunding: string;
  proposedLoanAmount: string;
  expectedMonthlyNetIncome: string;
  expectedMonthlyRevenue?: string;
  expectedMonthlyExpenditure?: string;
  existingMonthlyIncome: string;
  latitude?: string;
  longitude?: string;
  projectStartDate?: string;
  existingProject?: "" | "1" | "0";
};

export const emptyProjectDraft = (proposedLoan = ""): ProjectFormDraft => ({
  projectId: null,
  projectName: "",
  projectCategory: "",
  businessActivity: "",
  projectAddress: "",
  totalProjectCost: "",
  applicantContribution: "",
  otherFunding: "",
  proposedLoanAmount: proposedLoan,
  expectedMonthlyNetIncome: "",
  expectedMonthlyRevenue: "",
  expectedMonthlyExpenditure: "",
  existingMonthlyIncome: "",
  latitude: "", longitude: "", projectStartDate: "", existingProject: "",
});

const validProjectAmount = (value: string) => /^\d+(?:\.\d{1,2})?$/.test(value) && Number(value) <= 9999999999.99;

export function projectDetailsValid(draft: ProjectFormDraft): boolean {
  const revenue = (draft.expectedMonthlyRevenue ?? "").trim();
  const expenditure = (draft.expectedMonthlyExpenditure ?? "").trim();
  if ((Boolean(revenue) !== Boolean(expenditure)) || (revenue && (!validProjectAmount(revenue) || !validProjectAmount(expenditure)))) return false;
  const amounts = [draft.totalProjectCost, draft.applicantContribution, draft.otherFunding, draft.proposedLoanAmount, draft.existingMonthlyIncome];
  if (amounts.some((amount) => amount.trim() && !validProjectAmount(amount.trim()))) return false;
  return [[draft.latitude, -90, 90], [draft.longitude, -180, 180]].every(([raw, min, max]) => {
    if (typeof raw !== "string" || !raw.trim()) return true;
    const value = Number(raw);
    return /^-?\d+(?:\.\d+)?$/.test(raw.trim()) && Number.isFinite(value) && value >= Number(min) && value <= Number(max);
  });
}

export function projectIncomePayload(draft: ProjectFormDraft, saved?: LoanApplicationProject | null) {
  const revenue = (draft.expectedMonthlyRevenue ?? "").trim();
  const expenditure = (draft.expectedMonthlyExpenditure ?? "").trim();
  if (revenue && expenditure) return { expected_monthly_revenue: Number(revenue), expected_monthly_expenditure: Number(expenditure) };
  if (saved && (saved.expected_monthly_revenue != null || saved.expected_monthly_expenditure != null)) return { expected_monthly_revenue: null, expected_monthly_expenditure: null };
  return {};
}

export function projectExtraFields(draft: ProjectFormDraft) {
  return {
    ...(draft.memberLocId ? { member_loc_id: draft.memberLocId, add_type_cd: draft.addressTypeCd ?? undefined } : draft.addressTypeCd === null ? { add_type_cd: null } : {}),
    latitude: draft.latitude?.trim() ? Number(draft.latitude) : undefined,
    longitude: draft.longitude?.trim() ? Number(draft.longitude) : undefined,
    project_start_date: draft.projectStartDate || undefined,
    existing_project: draft.existingProject ? draft.existingProject === "1" : undefined,
  };
}

export function projectFundingExceedsCost(draft: ProjectFormDraft): boolean {
  if (!draft.totalProjectCost.trim()) return false;
  const total = parseRupeesToPaise(draft.totalProjectCost);
  const funding = [draft.applicantContribution, draft.otherFunding, draft.proposedLoanAmount].reduce((sum, value) => sum + parseRupeesToPaise(value), BigInt(0));
  return funding > total;
}

export function LoanProjectsSection({
  applicationId,
  memberId,
  persistedProject,
  draft,
  onChangeDraft,
  onSavePersistedProject,
  savingChild,
  canApproveProject = false,
  calculatedForecast = true,
  onProjectRefreshed,
  onApprovalBusyChange,
}: {
  applicationId: number | null;
  memberId?: number | null;
  persistedProject: LoanApplicationProject | null;
  draft: ProjectFormDraft;
  onChangeDraft: (updater: (prev: ProjectFormDraft) => ProjectFormDraft) => void;
  onSavePersistedProject: (draft: ProjectFormDraft) => Promise<void>;
  savingChild: boolean;
  canApproveProject?: boolean;
  calculatedForecast?: boolean;
  onProjectRefreshed?: (project: LoanApplicationProject) => void;
  onApprovalBusyChange?: (busy: boolean) => void;
}) {
  const t = useTranslations("los.applications.workspace.projects");
  const tVisit = useTranslations("loanModule.screens.fieldVerification.visit");
  const format = useFormatter();
  const [error, setError] = useState<string | null>(null);
  const [locations, setLocations] = useState<MemberLocation[]>([]);
  const [locationsLoading, setLocationsLoading] = useState(false);
  const [locationsError, setLocationsError] = useState(false);
  const [locationsRetry, setLocationsRetry] = useState(0);
  useEffect(() => {
    if (memberId && draft.memberLocId && draft.locationMemberId !== memberId) {
      onChangeDraft((prev) => ({ ...prev, memberLocId: undefined, locationMemberId: undefined, addressTypeCd: null, projectAddress: "" }));
    }
  }, [draft.memberLocId, draft.locationMemberId, memberId, onChangeDraft]);
  useEffect(() => {
    const controller = new AbortController();
    setLocations([]); setLocationsError(false);
    if (!memberId) { setLocationsLoading(false); return () => controller.abort(); }
    setLocationsLoading(true);
    fetchMemberLocations({ memberId, isActive: true, page: 1, perPage: 50 }, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setLocations(result.items.filter((item) => item.memberId === memberId && item.isActive)); })
      .catch(() => { if (!controller.signal.aborted) setLocationsError(true); })
      .finally(() => { if (!controller.signal.aborted) setLocationsLoading(false); });
    return () => controller.abort();
  }, [memberId, locationsRetry]);
  const [savedNotice, setSavedNotice] = useState(false);
  const [approvalRemarks, setApprovalRemarks] = useState("");
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [approvalUncertain, setApprovalUncertain] = useState(false);
  const approvalLock = useRef(false);

  // Sync persisted project into draft when loaded
  useEffect(() => {
    if (!persistedProject) return;
    onChangeDraft((prev) => {
      if (prev.projectId === persistedProject.project_id) return prev;
      return {
        projectId: persistedProject.project_id,
        projectName: persistedProject.project_name || "",
        projectCategory: persistedProject.project_category || "",
        businessActivity: persistedProject.business_activity || "",
        projectAddress: persistedProject.project_address || "",
        latitude: persistedProject.latitude == null ? "" : String(persistedProject.latitude),
        longitude: persistedProject.longitude == null ? "" : String(persistedProject.longitude),
        projectStartDate: persistedProject.project_start_date ? (apiDateToIso(persistedProject.project_start_date) ?? "") : "",
        existingProject: persistedProject.existing_project == null ? "" : persistedProject.existing_project ? "1" : "0",
        totalProjectCost:
          persistedProject.total_project_cost != null
            ? String(persistedProject.total_project_cost)
            : "",
        applicantContribution:
          persistedProject.applicant_contribution != null
            ? String(persistedProject.applicant_contribution)
            : "",
        otherFunding:
          persistedProject.other_funding != null
            ? String(persistedProject.other_funding)
            : "",
        proposedLoanAmount:
          persistedProject.proposed_loan_amount != null
            ? String(persistedProject.proposed_loan_amount)
            : prev.proposedLoanAmount,
        expectedMonthlyNetIncome:
          persistedProject.expected_monthly_net_income != null
            ? String(persistedProject.expected_monthly_net_income)
            : "",
        expectedMonthlyRevenue: persistedProject.expected_monthly_revenue == null ? "" : String(persistedProject.expected_monthly_revenue),
        expectedMonthlyExpenditure: persistedProject.expected_monthly_expenditure == null ? "" : String(persistedProject.expected_monthly_expenditure),
        existingMonthlyIncome:
          persistedProject.existing_monthly_income != null
            ? String(persistedProject.existing_monthly_income)
            : "",
      };
    });
  }, [persistedProject, onChangeDraft]);

  const money = (v: number) =>
    format.number(v, {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    });

  const financingInputs = [draft.totalProjectCost, draft.applicantContribution, draft.otherFunding];
  const requiredFinancingPaise = financingInputs.every((value) => /^\d+(?:\.\d{1,2})?$/.test(value.trim()))
    ? parseRupeesToPaise(financingInputs[0]) - parseRupeesToPaise(financingInputs[1]) - parseRupeesToPaise(financingInputs[2]) : null;
  const requiredFinancing = requiredFinancingPaise == null ? null : Number(requiredFinancingPaise > BigInt(0) ? requiredFinancingPaise : BigInt(0)) / 100;
  const hasRevenuePair = Boolean((draft.expectedMonthlyRevenue ?? "").trim() || (draft.expectedMonthlyExpenditure ?? "").trim());
  const clearingSavedRevenuePair = !hasRevenuePair && (persistedProject?.expected_monthly_revenue != null || persistedProject?.expected_monthly_expenditure != null);
  const revenue = (draft.expectedMonthlyRevenue ?? "").trim();
  const expenditure = (draft.expectedMonthlyExpenditure ?? "").trim();
  const projectedNet = validProjectAmount(revenue) && validProjectAmount(expenditure) ? Number(parseRupeesToPaise(revenue) - parseRupeesToPaise(expenditure)) / 100 : null;
  const forecastMatchesSaved = projectedNet != null && persistedProject?.expected_monthly_revenue != null &&
    persistedProject.expected_monthly_expenditure != null &&
    Number(revenue) === Number(persistedProject.expected_monthly_revenue) &&
    Number(expenditure) === Number(persistedProject.expected_monthly_expenditure);
  const monthlyNet = forecastMatchesSaved ? persistedProject?.expected_monthly_net_income ?? projectedNet : projectedNet;
  const netDisplay = hasRevenuePair || clearingSavedRevenuePair ? String(monthlyNet ?? "") : draft.expectedMonthlyNetIncome;

  const refreshApproval = async () => {
    if (!applicationId || !persistedProject) throw new Error(t("approvalUncertain"));
    const projects = await fetchProjects(applicationId);
    const matching = projects.filter((project) => project.project_id === persistedProject.project_id && project.loan_application_id === applicationId);
    if (matching.length !== 1 || matching[0].feasibility_approved_by === undefined || matching[0].feasibility_approved_at === undefined) throw new Error(t("approvalUncertain"));
    onProjectRefreshed?.(matching[0]);
    return matching[0];
  };
  const handleApprove = async () => {
    if (!persistedProject || !canApproveProject || approvalLock.current || approvalUncertain || approvalsInFlight.has(persistedProject.project_id)) return;
    if (!approvalRemarks.trim() || approvalRemarks.trim().length > 500) { setError(t("approvalRemarksRequired")); return; }
    approvalLock.current = true; approvalsInFlight.add(persistedProject.project_id); setApprovalBusy(true); onApprovalBusyChange?.(true); setError(null);
    try {
      const before = await refreshApproval();
      if (before.feasibility_approved_by && before.feasibility_approved_at) { setApprovalRemarks(""); return; }
      if (before.feasibility_approved_by !== null || before.feasibility_approved_at !== null) throw new Error(t("approvalUncertain"));
      await approveProject(persistedProject.project_id, approvalRemarks.trim());
      const refreshed = await refreshApproval();
      if (!refreshed.feasibility_approved_by || !refreshed.feasibility_approved_at) throw new Error(t("approvalUncertain"));
      setApprovalRemarks(""); setSavedNotice(true);
    } catch {
      setApprovalUncertain(true);
      setError(t("approvalUncertain"));
    } finally { approvalLock.current = false; approvalsInFlight.delete(persistedProject.project_id); setApprovalBusy(false); onApprovalBusyChange?.(false); }
  };

  const handleSaveNow = async () => {
    setError(null);
    setSavedNotice(false);
    if (!draft.projectName.trim()) {
      setError(t("errors.projectNameRequired"));
      return;
    }
    if (projectFundingExceedsCost(draft)) { setError(t("fundingExceeds")); return; }
    if (!projectDetailsValid(draft)) { setError(t("invalidProjectValues")); return; }
    try {
      await onSavePersistedProject(draft);
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.saveFailed"));
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Briefcase className="h-4 w-4 text-teal-600" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-foreground">{t("title")}</h3>
            <p className="text-xs text-muted">{t("subtitle")}</p>
          </div>
        </div>
        {persistedProject ? (
          <Badge tone="success">{t("savedBadge")}</Badge>
        ) : draft.projectName.trim() ? (
          <Badge tone="neutral">{t("queuedBadge")}</Badge>
        ) : (
          <Badge tone="neutral">{t("optionalBadge")}</Badge>
        )}
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {savedNotice ? <Alert tone="success">{t("savedNotice")}</Alert> : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <TextField
          label={t("projectName")}
          required
          value={draft.projectName}
          placeholder={t("projectNamePlaceholder")}
          onChange={(v) =>
            onChangeDraft((prev) => ({ ...prev, projectName: v }))
          }
        />
        <TextField
          label={t("category")}
          value={draft.projectCategory}
          placeholder={t("categoryPlaceholder")}
          onChange={(v) =>
            onChangeDraft((prev) => ({ ...prev, projectCategory: v }))
          }
        />
        <TextField
          label={t("activity")}
          value={draft.businessActivity}
          placeholder={t("activityPlaceholder")}
          onChange={(v) =>
            onChangeDraft((prev) => ({ ...prev, businessActivity: v }))
          }
        />
      </div>

      <SelectField label={t("registeredAddress")} value={draft.locationMemberId === memberId && draft.memberLocId ? String(draft.memberLocId) : ""} disabled={!memberId || locationsLoading} options={[{ value: "", label: t("manualAddress") }, ...locations.map((location) => ({ value: String(location.memberLocId), label: `${location.addTypeDesc ?? ""} · ${location.fullAddress ?? location.addressLine1}` }))]} onChange={(value) => {
        const location = locations.find((item) => String(item.memberLocId) === value);
        onChangeDraft((prev) => location ? { ...prev, memberLocId: location.memberLocId, locationMemberId: location.memberId, addressTypeCd: location.addTypeCd, projectAddress: location.fullAddress ?? location.addressLine1 } : { ...prev, memberLocId: undefined, locationMemberId: undefined, addressTypeCd: null });
      }} />
      {locationsError ? <div className="flex items-center gap-2 text-xs text-red-600"><span>{t("addressLoadError")}</span><Button type="button" size="sm" variant="secondary" onClick={() => setLocationsRetry((value) => value + 1)}>{t("retryAddresses")}</Button></div> : null}
      {!locationsLoading && !locationsError ? <p className="text-xs text-muted">{!memberId ? t("selectBorrowerForAddress") : locations.length === 0 ? t("noRegisteredAddresses") : t("addressSelectionHint")}</p> : null}
      {persistedProject?.add_type_name && !draft.memberLocId && draft.addressTypeCd !== null ? <p className="text-xs text-muted">{t("registeredAddress")}: {persistedProject.add_type_name}</p> : null}
      <FormField label={t("address")}>
        <Textarea
          rows={2}
          value={draft.projectAddress}
          readOnly={Boolean(draft.memberLocId && draft.locationMemberId === memberId)}
          placeholder={t("addressPlaceholder")}
          onChange={(e) =>
            onChangeDraft((prev) => ({
              ...prev,
              projectAddress: e.target.value,
              addressTypeCd: null,
            }))
          }
        />
      </FormField>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <TextField
          label={t("totalCost")}
          value={draft.totalProjectCost}
          restrict="decimal"
          onChange={(v) =>
            onChangeDraft((prev) => ({ ...prev, totalProjectCost: v }))
          }
        />
        <TextField
          label={t("applicantContribution")}
          value={draft.applicantContribution}
          restrict="decimal"
          onChange={(v) =>
            onChangeDraft((prev) => ({ ...prev, applicantContribution: v }))
          }
        />
        <TextField
          label={t("proposedLoan")}
          value={draft.proposedLoanAmount}
          restrict="decimal"
          onChange={(v) =>
            onChangeDraft((prev) => ({ ...prev, proposedLoanAmount: v }))
          }
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <TextField label={t("expectedRevenue")} value={draft.expectedMonthlyRevenue ?? ""} restrict="decimal" onChange={(value) => onChangeDraft((prev) => ({ ...prev, expectedMonthlyRevenue: value }))} />
        <TextField label={t("expectedExpenditure")} value={draft.expectedMonthlyExpenditure ?? ""} restrict="decimal" onChange={(value) => onChangeDraft((prev) => ({ ...prev, expectedMonthlyExpenditure: value }))} />
      </div>
      <p className="text-xs text-muted">{calculatedForecast ? tVisit("forecastHelp") : t("revenuePairHint")}</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <TextField
          label={t("expectedMonthlyNetIncome")}
          value={netDisplay}
          readOnly={calculatedForecast || hasRevenuePair || clearingSavedRevenuePair}
          restrict="decimal"
          onChange={(v) =>
            onChangeDraft((prev) => ({ ...prev, expectedMonthlyNetIncome: v }))
          }
        />
        <TextField
          label={t("existingMonthlyIncome")}
          value={draft.existingMonthlyIncome}
          restrict="decimal"
          onChange={(v) =>
            onChangeDraft((prev) => ({ ...prev, existingMonthlyIncome: v }))
          }
        />
        <div className="rounded-lg border border-border bg-surface-muted/40 p-2.5 text-xs">
          <span className="text-[11px] text-muted">{t("requiredFinancing")}</span>
          <p className="mt-1 font-bold tabular-nums text-foreground">
            {requiredFinancing == null || !Number.isFinite(requiredFinancing) ? "—" : money(requiredFinancing)}
          </p>
        </div>
      </div>

      <TextField label={t("otherFunding")} value={draft.otherFunding} restrict="decimal" onChange={(v) => onChangeDraft((prev) => ({ ...prev, otherFunding: v }))} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <TextField label={t("latitude")} value={draft.latitude ?? ""} onChange={(value) => onChangeDraft((prev) => ({ ...prev, latitude: value }))} />
        <TextField label={t("longitude")} value={draft.longitude ?? ""} onChange={(value) => onChangeDraft((prev) => ({ ...prev, longitude: value }))} />
        <FormField label={t("startDate")}><DatePicker value={draft.projectStartDate ?? ""} onChange={(value) => onChangeDraft((prev) => ({ ...prev, projectStartDate: value }))} /></FormField>
        <SelectField label={t("existingProject")} value={draft.existingProject ?? ""} options={[{value:"1",label:t("yes")},{value:"0",label:t("no")}]} onChange={(value) => onChangeDraft((prev) => ({ ...prev, existingProject: value === "1" ? "1" : value === "0" ? "0" : "" }))} />
      </div>

      <p className="text-xs text-muted">{t("feasibilityNote")}</p>
      {persistedProject ? <div className="space-y-2 rounded-lg border border-border p-3 text-sm">
        <p className="font-semibold">{t("feasibilityTitle")}</p>
        {persistedProject.feasibility_approved_by === undefined || persistedProject.feasibility_approved_at === undefined ? <p>{t("approvalUnknown")}</p> : persistedProject.feasibility_approved_by && persistedProject.feasibility_approved_at ? <><p>{t("approvalApproved", { id: persistedProject.feasibility_approved_by, date: persistedProject.feasibility_approved_at })}</p>{persistedProject.feasibility_approval_remarks ? <p>{persistedProject.feasibility_approval_remarks}</p> : null}</> : <p>{t("approvalPending")}</p>}
        {canApproveProject && persistedProject.feasibility_approved_by === null && persistedProject.feasibility_approved_at === null ? <><TextAreaField label={t("approvalRemarks")} value={approvalRemarks} maxLength={500} onChange={setApprovalRemarks} /><Button type="button" size="sm" disabled={approvalBusy || savingChild || approvalUncertain || !approvalRemarks.trim()} loading={approvalBusy} onClick={() => void handleApprove()}>{t("approveFeasibility")}</Button></> : null}
        {approvalUncertain ? <Button type="button" variant="secondary" size="sm" disabled={approvalBusy} onClick={() => { setApprovalBusy(true); void refreshApproval().then(() => { setApprovalUncertain(false); setError(null); }).catch(() => setError(t("approvalUncertain"))).finally(() => setApprovalBusy(false)); }}>{t("refreshFeasibility")}</Button> : null}
      </div> : null}

      {applicationId ? (
        <div>
          <Button
            type="button"
            size="sm"
            icon={Save}
            disabled={!draft.projectName.trim() || savingChild || approvalBusy || approvalUncertain}
            loading={savingChild}
            onClick={handleSaveNow}
          >
            {persistedProject ? t("updateProject") : t("saveProject")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
