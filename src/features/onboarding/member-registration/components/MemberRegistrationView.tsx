"use client";

import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";

import { useEffect, useState, useCallback, useMemo } from "react";
import { Plus } from "lucide-react";
import { ModulePageShell } from "@/components/shared/ModulePageShell";
import { Button } from "@/components/ui/Button";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { showToast } from "@/components/ui/toast";
import { useRouter } from "@/i18n/navigation";
import { getStoredAuthUser } from "@/features/auth/utils/auth-user-storage";
import { onboardingModulePages } from "@/lib/modules/module.types";
import {
  fetchMembers,
  fetchMemberById,
  isMemberClientError,
  saveMember,
  updateMemberStatus,
} from "../services/member-client";
import type {
  Member,
  MemberFilterValues,
  MemberListResult,
  MemberSaveInput,
  MemberStatus,
} from "../types/member.types";
import { fetchBranchList } from "@/features/master/branch/services/branch-client";
import { fetchCenterList } from "@/features/master/center/services/center-client";
import { fetchStaffList } from "@/features/master/staff/services/staff-client";
import { fetchGroups } from "@/features/onboarding/group-management/services/group-client";
import { fetchApplOptionsBatch } from "@/features/master/appl-options/services/appl-options-client";
import type { Branch } from "@/features/master/branch/types/branch.types";
import type { Center } from "@/features/master/center/types/center.types";
import type { Staff } from "@/features/master/staff/types/staff.types";
import type { ApplOption } from "@/features/master/appl-options/types/appl-options.types";
import type { Group } from "@/features/onboarding/group-management/types/group.types";
import { MemberRegistrationFilters } from "./MemberRegistrationFilters";
import { MemberRegistrationTable } from "./MemberRegistrationTable";
import type { MemberFormState } from "./MemberRegistrationForm";
import { MemberStatusConfirmDialog } from "./MemberStatusConfirmDialog";

const MemberKycModal = dynamic(() => import("@/features/onboarding/member-kyc/components/MemberKycModal").then((mod) => mod.MemberKycModal));
const MemberLocationModal = dynamic(() => import("@/features/onboarding/member-location/components/MemberLocationModal").then((mod) => mod.MemberLocationModal));
const MemberRegistrationDrawer = dynamic(() => import("./MemberRegistrationDrawer").then((mod) => mod.MemberRegistrationDrawer));
const MemberRegistrationForm = dynamic(() => import("./MemberRegistrationForm").then((mod) => mod.MemberRegistrationForm));

const DEFAULT_FILTERS: MemberFilterValues = {
  keyword: "",
  branchId: "",
  centerId: "",
  groupId: "",
  foId: "",
  genderCd: "",
  statusCd: "",
};

function updateUrlQuery(params: Record<string, string | number | undefined | null>) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  for (const [key, val] of Object.entries(params)) {
    if (val != null && val !== "") {
      url.searchParams.set(key, String(val));
    } else {
      url.searchParams.delete(key);
    }
  }
  window.history.replaceState(null, "", url.toString());
}

function mapServerErrorsToFields(
  message: string,
  details: unknown,
): Partial<Record<keyof MemberFormState, string>> {
  const result: Partial<Record<keyof MemberFormState, string>> = {};
  const fieldMap: Record<string, keyof MemberFormState> = {
    member_name: "memberName",
    memberName: "memberName",
    gender_cd: "genderCd",
    genderCd: "genderCd",
    date_of_birth: "dateOfBirth",
    dateOfBirth: "dateOfBirth",
    mobile_no: "mobileNo",
    mobileNo: "mobileNo",
    branch_id: "branchId",
    branchId: "branchId",
    ref_code: "refCode",
    refCode: "refCode",
    father_name: "fatherName",
    fatherName: "fatherName",
    mother_name: "motherName",
    motherName: "motherName",
    spouse_name: "spouseName",
    spouseName: "spouseName",
    marital_status_cd: "maritalStatusCd",
    maritalStatusCd: "maritalStatusCd",
    religion_cd: "religionCd",
    religionCd: "religionCd",
    caste_cd: "casteCd",
    casteCd: "casteCd",
    alternate_mobile_no: "alternateMobileNo",
    alternateMobileNo: "alternateMobileNo",
    email_id: "emailId",
    emailId: "emailId",
    pan_no: "panNo",
    panNo: "panNo",
    center_id: "centerId",
    centerId: "centerId",
    joining_date: "joiningDate",
    joiningDate: "joiningDate",
    bank_account_no: "bankAccountNo",
    bankAccountNo: "bankAccountNo",
    ifsc_code: "ifscCode",
    ifscCode: "ifscCode",
    nominee_name: "nomineeName",
    nomineeName: "nomineeName",
    nominee_relation: "nomineeRelation",
    nominee_rel_cd: "nomineeRelation",
    nomineeRelation: "nomineeRelation",
    nominee_dob: "nomineeDob",
    nomineeDob: "nomineeDob",
    nominee_mobile: "nomineeMobile",
    nomineeMobile: "nomineeMobile",
    fo_id: "foId",
    foId: "foId",
    adm_fees: "admFees",
    adm_fee_pay_mode_cd: "admFeePayModeCd",
    monthly_income: "monthlyIncome",
    monthly_expense: "monthlyExpense",
  };

  if (details && typeof details === "object") {
    const record = details as Record<string, unknown>;
    const errors =
      record.fieldErrors && typeof record.fieldErrors === "object"
        ? (record.fieldErrors as Record<string, unknown>)
        : record;
    for (const [key, value] of Object.entries(errors)) {
      const fieldName = fieldMap[key];
      const first = Array.isArray(value) ? value[0] : value;
      if (fieldName && typeof first === "string") result[fieldName] = first;
    }
  }

  const lower = message.toLowerCase();
  if (lower.includes("member name") && !result.memberName) {
    result.memberName = message;
  } else if ((lower.includes("reference code") || lower.includes("ref code")) && !result.refCode) {
    result.refCode = message;
  } else if (lower.includes("mobile") && !result.mobileNo) {
    result.mobileNo = message;
  } else if (lower.includes("date of birth") || lower.includes("18") && !result.dateOfBirth) {
    result.dateOfBirth = message;
  } else if (lower.includes("pan") && !result.panNo) {
    result.panNo = message;
  } else if (lower.includes("bank account") && !result.bankAccountNo) {
    result.bankAccountNo = message;
  } else if (lower.includes("ifsc") && !result.ifscCode) {
    result.ifscCode = message;
  } else if (lower.includes("branch") && !result.branchId) {
    result.branchId = message;
  }

  return result;
}

export function MemberRegistrationView() {
  const t = useTranslations("onboarding.memberRegistration");
  const router = useRouter();
  const pageMeta = useMemo(() => onboardingModulePages.memberRegistration.toJSON(), []);
  const [user, setUser] = useState<ReturnType<typeof getStoredAuthUser>>(null);
  const [initialized, setInitialized] = useState(false);
  const isBranchBound = Boolean(user && !user.isHead && !user.isAdmin && user.branchId);

  const [filters, setFilters] = useState<MemberFilterValues>(DEFAULT_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [debouncedKeyword, setDebouncedKeyword] = useState("");

  useEffect(() => {
    const storedUser = getStoredAuthUser();
    const params = new URLSearchParams(window.location.search);
    const branchBound = Boolean(storedUser && !storedUser.isHead && !storedUser.isAdmin && storedUser.branchId);
    const keyword = params.get("keyword") || "";
    const initialPage = Number(params.get("page"));
    const initialPageSize = Number(params.get("per_page"));
    setUser(storedUser);
    setFilters({
      keyword,
      branchId: branchBound && storedUser?.branchId ? String(storedUser.branchId) : params.get("branch_id") || "",
      centerId: params.get("center_id") || "",
      groupId: params.get("group_id") || "",
      foId: params.get("fo_id") || "",
      genderCd: params.get("gender_cd") || "",
      statusCd: params.get("status_cd") || "",
    });
    setDebouncedKeyword(keyword);
    setPage(Number.isFinite(initialPage) && initialPage > 0 ? initialPage : 1);
    setPageSize(Number.isFinite(initialPageSize) && initialPageSize > 0 ? initialPageSize : 50);
    setInitialized(true);
  }, []);

  // Debounced search query
  useEffect(() => {
    if (!initialized) return;
    const handler = setTimeout(() => {
      setDebouncedKeyword(filters.keyword);
    }, 300);
    return () => clearTimeout(handler);
  }, [filters.keyword, initialized]);

  // Master lookup data
  const [branches, setBranches] = useState<Branch[]>([]);
  const [centers, setCenters] = useState<Center[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [genderOptions, setGenderOptions] = useState<ApplOption[]>([]);
  const [maritalOptions, setMaritalOptions] = useState<ApplOption[]>([]);
  const [religionOptions, setReligionOptions] = useState<ApplOption[]>([]);
  const [casteOptions, setCasteOptions] = useState<ApplOption[]>([]);
  const [relationOptions, setRelationOptions] = useState<ApplOption[]>([]);
  const [paymentOptions, setPaymentOptions] = useState<ApplOption[]>([]);
  const [formLookupsLoaded, setFormLookupsLoaded] = useState(false);

  // Main table data state
  const [items, setItems] = useState<Member[]>([]);
  const [meta, setMeta] = useState<MemberListResult["meta"] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  // Dialog & drawer states
  const [viewingMember, setViewingMember] = useState<Member | null>(null);
  const [kycMember, setKycMember] = useState<Member | null>(null);
  const [locationMember, setLocationMember] = useState<Member | null>(null);
  const [kycOpened, setKycOpened] = useState(false);
  const [locationOpened, setLocationOpened] = useState(false);
  useEffect(() => { if (kycMember) setKycOpened(true); }, [kycMember]);
  useEffect(() => { if (locationMember) setLocationOpened(true); }, [locationMember]);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverFieldErrors, setServerFieldErrors] = useState<Partial<Record<keyof MemberFormState, string>>>({});
  const [statusDialogTarget, setStatusDialogTarget] = useState<Member | null>(null);
  const [statusDialogNext, setStatusDialogNext] = useState<MemberStatus | null>(null);

  const [successMessage, setSuccessMessage] = useToastText();

  const handleLookupError = useCallback((err: unknown, active: boolean) => {
    if (isMemberClientError(err) && err.status === 401) {
      router.replace("/login");
    } else if (active) {
      showToast("Failed to load reference lookups", "error");
    }
  }, [router]);

  // 1. Initial lookup loads (only branches and gender needed by the directory filters)
  useEffect(() => {
    let active = true;

    async function loadLookups() {
      try {
        const [bRes, options] = await Promise.all([
          fetchBranchList({ page: 1, perPage: 200, isActive: 1 }),
          fetchApplOptionsBatch([28]),
        ]);
        if (!active) return;
        setBranches(bRes.items);
        setGenderOptions(options[28] ?? []);
      } catch (err) {
        handleLookupError(err, active);
      }
    }

    loadLookups();
    return () => {
      active = false;
    };
  }, [handleLookupError]);

  // 1b. Lazy-load form-only option groups once the Add/Edit modal opens
  useEffect(() => {
    if (!formOpen || formLookupsLoaded) return;
    let active = true;

    async function loadFormLookups() {
      try {
        const options = await fetchApplOptionsBatch([29, 30, 32, 35, 41]);
        if (!active) return;
        setMaritalOptions(options[29] ?? []);
        setReligionOptions(options[30] ?? []);
        setCasteOptions(options[32] ?? []);
        setRelationOptions(options[35] ?? []);
        setPaymentOptions((options[41] ?? []).filter((option) => option.isActive && [1, 2, 3].includes(option.optCode)));
        setFormLookupsLoaded(true);
      } catch (err) {
        handleLookupError(err, active);
      }
    }

    loadFormLookups();
    return () => {
      active = false;
    };
  }, [formOpen, formLookupsLoaded, handleLookupError]);

  // 2. Cascade lookups when branch changes
  useEffect(() => {
    let active = true;
    const branchIdNum = Number(filters.branchId);

    async function loadBranchCascade() {
      if (!branchIdNum) {
        setCenters([]);
        setStaff([]);
        setGroups([]);
        return;
      }
      try {
        const [cRes, sRes, grpRes] = await Promise.all([
          fetchCenterList({ page: 1, perPage: 200, branchId: branchIdNum, isActive: 1 }).catch(() => ({ items: [] })),
          fetchStaffList({ page: 1, perPage: 200, branchId: branchIdNum, status: 1 }).catch(() => ({ items: [] })),
          fetchGroups({ branchId: branchIdNum, statusCd: 1, perPage: 200 }).catch(() => ({ items: [] })),
        ]);
        if (!active) return;
        setCenters(cRes.items);
        setStaff(sRes.items);
        setGroups(grpRes.items);
      } catch {
        // ignore cascading errors
      }
    }

    loadBranchCascade();
    return () => {
      active = false;
    };
  }, [filters.branchId]);

  // One list request per settled filter. Search waits for the debounce.
  useEffect(() => {
    if (!initialized) return;
    let active = true;
    const controller = new AbortController();

    async function loadData() {
      setLoading(true);
      setError(false);
      setErrorMessage("");

      try {
        const res = await fetchMembers(
          {
            page,
            perPage: pageSize,
            keyword: debouncedKeyword.trim() || undefined,
            branchId: filters.branchId ? Number(filters.branchId) : undefined,
            centerId: filters.centerId ? Number(filters.centerId) : undefined,
            groupId: filters.groupId ? Number(filters.groupId) : undefined,
            foId: filters.foId ? Number(filters.foId) : undefined,
            genderCd: filters.genderCd ? Number(filters.genderCd) : undefined,
            statusCd: filters.statusCd ? (Number(filters.statusCd) as MemberStatus) : undefined,
          },
          { generation: reloadKey, replace: true, signal: controller.signal },
        );
        if (!active) return;

        setItems(res.items);
        setMeta(res.meta);
        updateUrlQuery({
          page: page > 1 ? page : undefined,
          per_page: pageSize !== 50 ? pageSize : undefined,
          keyword: debouncedKeyword || undefined,
          branch_id: filters.branchId || undefined,
          center_id: filters.centerId || undefined,
          group_id: filters.groupId || undefined,
          fo_id: filters.foId || undefined,
          gender_cd: filters.genderCd || undefined,
          status_cd: filters.statusCd || undefined,
        });
      } catch (err) {
        if (!active) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (isMemberClientError(err) && err.status === 401) {
          router.replace("/login");
          return;
        }
        setError(true);
        const msg = isMemberClientError(err) ? err.message : "Failed to load member records.";
        setErrorMessage(msg);
        showToast(msg, "error");
      } finally {
        if (active) setLoading(false);
      }
    }

    loadData();
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    page,
    pageSize,
    debouncedKeyword,
    filters.branchId,
    filters.centerId,
    filters.groupId,
    filters.foId,
    filters.genderCd,
    filters.statusCd,
    reloadKey,
    router,
    initialized,
  ]);

  // Handlers
  const handleFilterReset = useCallback(() => {
    const defaultBranch = isBranchBound && user?.branchId ? String(user.branchId) : "";
    setFilters({ ...DEFAULT_FILTERS, branchId: defaultBranch });
    setPage(1);
  }, [isBranchBound, user]);

  const handleOpenCreate = useCallback(() => {
    setEditingMember(null);
    setServerFieldErrors({});
    setFormOpen(true);
  }, []);

  const handleOpenEdit = useCallback((member: Member) => {
    if (member.statusCd === 4 || member.statusCd === 5) {
      showToast("Closed or Deceased members cannot be edited.", "warning");
      return;
    }
    setEditingMember(member);
    setServerFieldErrors({});
    setFormOpen(true);
  }, []);

  const handleView = useCallback((member: Member) => {
    setViewingMember(member);
    void fetchMemberById(member.memberId).then((fresh) => {
      if (fresh) setViewingMember((current) => current?.memberId === member.memberId ? fresh : current);
    }).catch(() => showToast("Could not refresh member details.", "error"));
  }, []);

  const handleRequestStatus = useCallback((member: Member, nextStatus: MemberStatus) => {
    setStatusDialogTarget(member);
    setStatusDialogNext(nextStatus);
  }, []);

  async function handleExecuteStatusChange() {
    if (!statusDialogTarget || statusDialogNext == null) return;
    const target = statusDialogTarget;
    const nextStatus = statusDialogNext;
    setStatusDialogTarget(null);
    setStatusDialogNext(null);

    try {
      const updated = await updateMemberStatus(target.memberId, nextStatus);
      const msg = `Member status updated to ${updated?.statusDesc || "new status"}`;
      setSuccessMessage(msg);
      showToast(msg, "success");
      setReloadKey((k) => k + 1);

      if (viewingMember && viewingMember.memberId === target.memberId) {
        setViewingMember(updated ? { ...viewingMember, ...updated } : null);
      }
    } catch (err) {
      if (isMemberClientError(err) && err.status === 401) {
        router.replace("/login");
        return;
      }
      const msg = isMemberClientError(err) ? err.message : "Unable to change member status";
      showToast(msg, "error");
    }
  }

  async function handleFormSubmit(input: MemberSaveInput) {
    setSaving(true);
    setServerFieldErrors({});
    try {
      await saveMember(input);
      const msg = editingMember ? "Member updated successfully" : "Member created successfully";
      setSuccessMessage(msg);
      showToast(msg, "success");
      setFormOpen(false);
      setEditingMember(null);
      setReloadKey((k) => k + 1);
    } catch (err) {
      if (isMemberClientError(err) && err.status === 401) {
        router.replace("/login");
        return;
      }
      const msg = isMemberClientError(err) ? err.message : "Unable to save member";
      showToast(msg, "error");
      if (isMemberClientError(err)) {
        const mapped = mapServerErrorsToFields(err.message, err.details);
        setServerFieldErrors(mapped);
      }
    } finally {
      setSaving(false);
    }
  }

  const hasFiltersApplied = Boolean(
    debouncedKeyword ||
    filters.branchId ||
    filters.centerId ||
    filters.groupId ||
    filters.foId ||
    filters.genderCd ||
    filters.statusCd,
  );


  return (
    <ModulePageShell page={pageMeta}>
      <PageToast message={successMessage} />

      {/* Error notification banner if any */}
      {errorMessage && items.length > 0 ? (
        <div
          role="alert"
          className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            className="cursor-pointer font-bold underline"
            onClick={() => setReloadKey((k) => k + 1)}
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* Top Filter Panel */}
      <MemberRegistrationFilters
        values={filters}
        branches={branches}
        centers={centers}
        groups={groups}
        staff={staff}
        genderOptions={genderOptions}
        isBranchBound={isBranchBound}
        onChange={(next) => {
          setFilters(next);
          setPage(1);
        }}
        onReset={handleFilterReset}
      />

      {/* Main Members Directory Table */}
      <MemberRegistrationTable
        items={items}
        meta={meta}
        page={page}
        pageSize={pageSize}
        loading={loading}
        error={error}
        errorMessage={errorMessage}
        hasFiltersApplied={hasFiltersApplied}
        onRetry={() => setReloadKey((k) => k + 1)}
        onPageChange={setPage}
        onPageSizeChange={(ps) => {
          setPageSize(ps);
          setPage(1);
        }}
        onView={handleView}
        onEdit={handleOpenEdit}
        onOpenKyc={setKycMember}
        onOpenLocation={setLocationMember}
        onRequestStatusChange={handleRequestStatus}
        onResetFilters={handleFilterReset}
        onCreateNew={handleOpenCreate}
        headerActions={
          <Button
            type="button"
            icon={Plus}
            onClick={handleOpenCreate}
          >
            {t("createMember")}
          </Button>
        }
      />

      {(kycMember != null || kycOpened) && <MemberKycModal
        member={kycMember}
        open={kycMember != null}
        onClose={() => setKycMember(null)}
        onCountsChange={(targetMemberId, counts) => {
          setItems((current) =>
            current.map((row) =>
              row.memberId === targetMemberId ? { ...row, ...counts } : row,
            ),
          );
          setViewingMember((current) =>
            current?.memberId === targetMemberId ? { ...current, ...counts } : current,
          );
        }}
        onChanged={(targetMemberId) => {
          void fetchMemberById(targetMemberId)
            .then((fresh) => {
              if (!fresh) return;
              setItems((current) =>
                current.map((row) => (row.memberId === targetMemberId ? fresh : row)),
              );
              setViewingMember((current) =>
                current?.memberId === targetMemberId ? fresh : current,
              );
              setKycMember((current) =>
                current?.memberId === targetMemberId ? fresh : current,
              );
            })
            .catch(() => undefined);
        }}
      />}
      {(locationMember != null || locationOpened) && <MemberLocationModal
        member={locationMember}
        open={locationMember != null}
        onClose={() => {
          const memberId = locationMember?.memberId;
          setLocationMember(null);
          setReloadKey((key) => key + 1);
          if (memberId) void fetchMemberById(memberId).then((fresh) => {
            if (fresh) setViewingMember((current) => current?.memberId === memberId ? fresh : current);
          }).catch(() => showToast("Could not refresh member details.", "error"));
        }}
      />}

      {/* View Drawer (Read-only Slide-over) */}
      {viewingMember ? (
        <MemberRegistrationDrawer
          member={viewingMember}
          onClose={() => setViewingMember(null)}
          onEdit={(m) => {
            setViewingMember(null);
            handleOpenEdit(m);
          }}
          onRequestStatusChange={handleRequestStatus}
          onOpenLocation={setLocationMember}
        />
      ) : null}

      {/* Add / Edit Form Modal */}
      {formOpen ? (
        <MemberRegistrationForm
          open={formOpen}
          editing={editingMember}
          branches={branches}
          genderOptions={genderOptions}
          maritalOptions={maritalOptions}
          religionOptions={religionOptions}
          casteOptions={casteOptions}
          relationOptions={relationOptions}
          paymentOptions={paymentOptions}
          isBranchBound={isBranchBound}
          userBranchId={user?.branchId ?? undefined}
          serverFieldErrors={serverFieldErrors}
          submitting={saving}
          onClose={() => {
            setFormOpen(false);
            setEditingMember(null);
            setServerFieldErrors({});
          }}
          onSubmit={handleFormSubmit}
        />
      ) : null}

      {/* Status Confirm Dialog */}
      {statusDialogTarget && statusDialogNext != null ? (
        <MemberStatusConfirmDialog
          member={statusDialogTarget}
          targetStatus={statusDialogNext}
          onClose={() => {
            setStatusDialogTarget(null);
            setStatusDialogNext(null);
          }}
          onConfirm={handleExecuteStatusChange}
        />
      ) : null}
    </ModulePageShell>
  );
}

