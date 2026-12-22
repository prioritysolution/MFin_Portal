"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Building2,
  Clock,
  CreditCard,
  FileText,
  MapPin,
  Save,
  Users,
  ExternalLink,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Tooltip } from "@/components/ui/Tooltip";
import {
  DateField,
  FormField,
  SelectField,
  TextField,
  TextAreaField,
  CheckboxField,
} from "@/components/ui/Form";
import { TimePicker } from "@/components/ui/TimePicker";
import { Link } from "@/i18n/navigation";
import type { SelectOption } from "@/components/ui/Select";
import type { Group, GroupMemberLimits, GroupSaveInput } from "../types/group.types";
import type { Branch } from "@/features/master/branch/types/branch.types";
import type { Center } from "@/features/master/center/types/center.types";
import type { State } from "@/features/master/organization/types/organization.types";
import type { Staff } from "@/features/master/staff/types/staff.types";
import type { ApplOption } from "@/features/master/appl-options/types/appl-options.types";
import { fetchCenterList } from "@/features/master/center/services/center-client";
import { fetchStaffList } from "@/features/master/staff/services/staff-client";
import { fetchMemberships } from "@/features/onboarding/group-member-mapping/services/member-group-client";
import type { GroupMembership } from "@/features/onboarding/group-member-mapping/types/member-group.types";
import { fetchGroupAdmissionFeeOptions, isGroupClientError } from "../services/group-client";
import type { GroupAdmissionFeeOptions } from "../types/group.types";

export type GroupFormState = {
  groupName: string;
  branchId: string;
  groupTypeCd: string;
  refCode: string;
  centerId: string;
  formationDate: string;
  registrationNo: string;
  registrationDate: string;
  memberNo: string;
  groupGenderCd: string;
  foId: string;
  meetingFrequencyCd: string;
  meetingDayCd: string;
  meetingTime: string;
  villageName: string;
  gpName: string;
  blockName: string;
  districtName: string;
  stateCd: string;
  pinCode: string;
  bankName: string;
  bankBranch: string;
  bankAccountNo: string;
  ifscCode: string;
  presidentMemberId: string;
  secretaryMemberId: string;
  treasurerMemberId: string;
  savingsAmount: string;
  internalLending: boolean;
  grade: string;
  gradeDate: string;
  admFees: string;
  admFeePayModeCd: string;
  remarks: string;
  statusCd: "1" | "2";
};

const EMPTY_FORM: GroupFormState = {
  groupName: "",
  branchId: "",
  groupTypeCd: "1",
  refCode: "",
  centerId: "",
  formationDate: "",
  registrationNo: "",
  registrationDate: "",
  memberNo: "",
  groupGenderCd: "",
  foId: "",
  meetingFrequencyCd: "",
  meetingDayCd: "",
  meetingTime: "",
  villageName: "",
  gpName: "",
  blockName: "",
  districtName: "",
  stateCd: "",
  pinCode: "",
  bankName: "",
  bankBranch: "",
  bankAccountNo: "",
  ifscCode: "",
  presidentMemberId: "",
  secretaryMemberId: "",
  treasurerMemberId: "",
  savingsAmount: "",
  internalLending: false,
  grade: "",
  gradeDate: "",
  admFees: "",
  admFeePayModeCd: "",
  remarks: "",
  statusCd: "1",
};

export type GroupManagementFormProps = {
  open: boolean;
  editing: Group | null;
  saving: boolean;
  branches: Branch[];
  states: State[];
  typeOptions: ApplOption[];
  genderOptions: ApplOption[];
  frequencyOptions: ApplOption[];
  dayOptions: ApplOption[];
  isBranchBound?: boolean;
  defaultBranchId?: number;
  memberLimits?: GroupMemberLimits | null;
  serverFieldErrors?: Partial<Record<keyof GroupFormState, string>>;
  onClose: () => void;
  onSubmit: (input: GroupSaveInput) => void;
};

function getMemberCountError(
  raw: string,
  limits: GroupMemberLimits | null | undefined,
  isEdit: boolean,
  activeMembers: number,
): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) {
    return isEdit ? undefined : "Number of members is required.";
  }
  if (!/^\d+$/.test(trimmed)) {
    return "Enter a valid positive whole number.";
  }
  const num = Number(trimmed);
  if (!isEdit && num < 1) {
    return "Enter at least 1 member.";
  }
  const cfgMin = !isEdit && limits && limits.min > 0 ? limits.min : null;
  const cfgMax = !isEdit && limits && limits.max > 0 ? limits.max : null;
  if (cfgMin != null && num < cfgMin) {
    return `Must be at least ${cfgMin} members (per Global Settings).`;
  }
  if (isEdit && num < activeMembers) {
    return `Cannot be below current active member count (${activeMembers}).`;
  }
  if (cfgMax != null && num > cfgMax) {
    return `Must be at most ${cfgMax} members (per Global Settings).`;
  }
  return undefined;
}

function describeMemberLimits(
  limits: GroupMemberLimits | null | undefined,
  activeMembers: number,
  isEdit: boolean,
): {
  minAttr: number;
  maxAttr: number | undefined;
  placeholder: string;
  hint: string;
} {
  const cfgMin = !isEdit && limits && limits.min > 0 ? limits.min : null;
  const cfgMax = !isEdit && limits && limits.max > 0 ? limits.max : null;
  const minAttr = isEdit ? activeMembers : (cfgMin ?? 1);
  const maxAttr = cfgMax ?? undefined;

  let placeholder = isEdit ? "Optional" : "Enter member count";
  let hint = "No global limit configured";

  if (cfgMin != null && cfgMax != null) {
    placeholder = `${minAttr}–${cfgMax}`;
    hint = "Per Global Settings";
  } else if (cfgMin != null) {
    placeholder = `Min ${minAttr}`;
    hint = `Minimum ${cfgMin} (per Global Settings)`;
  } else if (cfgMax != null) {
    placeholder = `${minAttr}–${cfgMax}`;
    hint = `Maximum ${cfgMax} (per Global Settings)`;
  }

  return { minAttr, maxAttr, placeholder, hint };
}

export function GroupManagementForm({
  open,
  editing,
  saving,
  branches,
  states,
  typeOptions,
  genderOptions,
  frequencyOptions,
  dayOptions,
  isBranchBound = false,
  defaultBranchId,
  memberLimits = null,
  serverFieldErrors = {},
  onClose,
  onSubmit,
}: GroupManagementFormProps) {
  const t = useTranslations("onboarding.groupManagement");
  const tFee = useTranslations("groupAdmissionFee");
  const [feeOptions, setFeeOptions] = useState<GroupAdmissionFeeOptions | null>(null);
  const [feeError, setFeeError] = useState<string | null>(null);
  const [feeLoading, setFeeLoading] = useState(false);
  const [feeReload, setFeeReload] = useState(0);
  const [collectLegacyFee, setCollectLegacyFee] = useState(false);
  const feeTouched = useRef(false);
  const modeTouched = useRef(false);
  const [form, setForm] = useState<GroupFormState>(() => {
    if (editing) {
      return {
        groupName: editing.groupName,
        branchId: String(editing.branchId),
        groupTypeCd: String(editing.groupTypeCd),
        refCode: editing.refCode ?? "",
        centerId: editing.centerId ? String(editing.centerId) : "",
        formationDate: editing.formationDate ?? "",
        registrationNo: editing.registrationNo ?? "",
        registrationDate: editing.registrationDate ?? "",
        memberNo: editing.memberNo != null ? String(editing.memberNo) : "",
        groupGenderCd: editing.groupGenderCd ? String(editing.groupGenderCd) : "",
        foId: editing.foId ? String(editing.foId) : "",
        meetingFrequencyCd: editing.meetingFrequencyCd
          ? String(editing.meetingFrequencyCd)
          : "",
        meetingDayCd: editing.meetingDayCd ? String(editing.meetingDayCd) : "",
        meetingTime: editing.meetingTime ?? "",
        villageName: editing.villageName ?? "",
        gpName: editing.gpName ?? "",
        blockName: editing.blockName ?? "",
        districtName: editing.districtName ?? "",
        stateCd: editing.stateCd ? String(editing.stateCd) : "",
        pinCode: editing.pinCode ?? "",
        bankName: editing.bankName ?? "",
        bankBranch: editing.bankBranch ?? "",
        bankAccountNo: editing.bankAccountNo ?? "",
        ifscCode: editing.ifscCode ?? "",
        presidentMemberId: editing.presidentMemberId
          ? String(editing.presidentMemberId)
          : "",
        secretaryMemberId: editing.secretaryMemberId
          ? String(editing.secretaryMemberId)
          : "",
        treasurerMemberId: editing.treasurerMemberId
          ? String(editing.treasurerMemberId)
          : "",
        savingsAmount:
          editing.savingsAmount != null ? String(editing.savingsAmount) : "",
        internalLending: Boolean(editing.internalLending),
        grade: editing.grade ?? "",
        gradeDate: editing.gradeDate ?? "",
        admFees: editing.admFees != null ? String(editing.admFees) : "",
        admFeePayModeCd: editing.admFeePayModeCd != null ? String(editing.admFeePayModeCd) : "",
        remarks: editing.remarks ?? "",
        statusCd: editing.statusCd === 2 ? "2" : "1",
      };
    }
    return {
      ...EMPTY_FORM,
      branchId: defaultBranchId ? String(defaultBranchId) : "",
    };
  });

  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof GroupFormState, string>>
  >({});

  // Sync form state when editing changes or re-fetches
  useEffect(() => {
    if (editing) {
      setForm({
        groupName: editing.groupName,
        branchId: String(editing.branchId),
        groupTypeCd: String(editing.groupTypeCd),
        refCode: editing.refCode ?? "",
        centerId: editing.centerId ? String(editing.centerId) : "",
        formationDate: editing.formationDate ?? "",
        registrationNo: editing.registrationNo ?? "",
        registrationDate: editing.registrationDate ?? "",
        memberNo: editing.memberNo != null ? String(editing.memberNo) : "",
        groupGenderCd: editing.groupGenderCd ? String(editing.groupGenderCd) : "",
        foId: editing.foId ? String(editing.foId) : "",
        meetingFrequencyCd: editing.meetingFrequencyCd
          ? String(editing.meetingFrequencyCd)
          : "",
        meetingDayCd: editing.meetingDayCd ? String(editing.meetingDayCd) : "",
        meetingTime: editing.meetingTime ?? "",
        villageName: editing.villageName ?? "",
        gpName: editing.gpName ?? "",
        blockName: editing.blockName ?? "",
        districtName: editing.districtName ?? "",
        stateCd: editing.stateCd ? String(editing.stateCd) : "",
        pinCode: editing.pinCode ?? "",
        bankName: editing.bankName ?? "",
        bankBranch: editing.bankBranch ?? "",
        bankAccountNo: editing.bankAccountNo ?? "",
        ifscCode: editing.ifscCode ?? "",
        presidentMemberId: editing.presidentMemberId
          ? String(editing.presidentMemberId)
          : "",
        secretaryMemberId: editing.secretaryMemberId
          ? String(editing.secretaryMemberId)
          : "",
        treasurerMemberId: editing.treasurerMemberId
          ? String(editing.treasurerMemberId)
          : "",
        savingsAmount:
          editing.savingsAmount != null ? String(editing.savingsAmount) : "",
        internalLending: Boolean(editing.internalLending),
        grade: editing.grade ?? "",
        gradeDate: editing.gradeDate ?? "",
        admFees: editing.admFees != null ? String(editing.admFees) : "",
        admFeePayModeCd: editing.admFeePayModeCd != null ? String(editing.admFeePayModeCd) : "",
        remarks: editing.remarks ?? "",
        statusCd: editing.statusCd === 2 ? "2" : "1",
      });
    } else {
      setForm({
        ...EMPTY_FORM,
        branchId: defaultBranchId ? String(defaultBranchId) : "",
      });
    }
  }, [editing, defaultBranchId]);

  useEffect(() => {
    if (!open) return;
    feeTouched.current = false;
    modeTouched.current = false;
    setCollectLegacyFee(false);
  }, [open, editing?.groupId]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setFeeOptions(null);
    setFeeError(null);
    setFeeLoading(true);
    void fetchGroupAdmissionFeeOptions(controller.signal).then((options) => {
      if (controller.signal.aborted) return;
      setFeeOptions(options);
      if (!editing && !feeTouched.current) setForm((previous) => ({ ...previous, admFees: String(options.defaultAmount) }));
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setFeeError(isGroupClientError(error) ? error.message : error instanceof Error ? error.message : tFee("loadError"));
    }).finally(() => { if (!controller.signal.aborted) setFeeLoading(false); });
    return () => controller.abort();
  }, [open, editing?.groupId, feeReload, tFee]);

  // Sync server errors when prop updates
  useEffect(() => {
    if (Object.keys(serverFieldErrors).length > 0) {
      setFieldErrors((prev) => ({ ...prev, ...serverFieldErrors }));
    }
  }, [serverFieldErrors]);

  const [formCenters, setFormCenters] = useState<Center[]>([]);
  const [formStaff, setFormStaff] = useState<Staff[]>([]);
  const [groupMembers, setGroupMembers] = useState<GroupMembership[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [lookupBranch, setLookupBranch] = useState("");
  const [lookupStatus, setLookupStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [lookupReload, setLookupReload] = useState(0);

  const editingGroupId = editing?.groupId ?? null;
  useEffect(() => {
    if (!open || !editingGroupId) {
      setGroupMembers([]);
      setMembersLoading(false);
      return;
    }
    let active = true;
    setMembersLoading(true);
    fetchMemberships({ groupId: editingGroupId, isActive: true, perPage: 200 })
      .then((res) => {
        if (active) setGroupMembers(res.items);
      })
      .catch(() => {
        if (active) setGroupMembers([]);
      })
      .finally(() => {
        if (active) setMembersLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, editingGroupId]);

  useEffect(() => {
    const branchId = Number(form.branchId);
    if (!open || !branchId) { setFormCenters([]); setFormStaff([]); setLookupBranch(""); setLookupStatus("idle"); return; }
    let cancelled = false;
    setFormCenters([]); setFormStaff([]); setLookupBranch(form.branchId); setLookupStatus("loading");
    async function load() {
      try {
        const [centerResult, staffResult] = await Promise.all([
          fetchCenterList({ page: 1, perPage: 200, branchId, isActive: 1 }),
          fetchStaffList({ page: 1, perPage: 200, branchId, status: 1 }),
        ]);
        if (!cancelled) { setFormCenters(centerResult.items); setFormStaff(staffResult.items); setLookupStatus("ready"); }
      } catch {
        if (!cancelled) setLookupStatus("error");
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [open, form.branchId, lookupReload]);

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const branchOptions: SelectOption[] = useMemo(
    () =>
      branches.map((b) => ({
        value: String(b.branchId),
        label: `${b.branchName} (${b.branchCode})`,
      })),
    [branches],
  );

  const centerOptions: SelectOption[] = useMemo(
    () =>
      [...(editing && String(editing.branchId) === form.branchId && editing.centerId && !formCenters.some((c) => c.centerId === editing.centerId) ? [{ value: String(editing.centerId), label: editing.centerName || `#${editing.centerId}` }] : []), ...formCenters.map((c) => ({
        value: String(c.centerId),
        label: c.centerName,
      }))],
    [formCenters, editing, form.branchId],
  );

  const staffOptions: SelectOption[] = useMemo(
    () =>
      [...(editing && String(editing.branchId) === form.branchId && editing.foId && !formStaff.some((s) => s.staffId === editing.foId) ? [{ value: String(editing.foId), label: editing.foName || `#${editing.foId}` }] : []), ...formStaff.map((s) => ({
        value: String(s.staffId),
        label: `${s.fullName} (${s.employeeCode})`,
      }))],
    [formStaff, editing, form.branchId],
  );

  const stateOptions: SelectOption[] = useMemo(
    () =>
      states.map((s) => ({
        value: String(s.stateCd),
        label: s.stateName,
      })),
    [states],
  );

  const groupGenderOptions: SelectOption[] = useMemo(
    () =>
      genderOptions.map((o) => ({
        value: String(o.optCode),
        label: o.optDescription,
      })),
    [genderOptions],
  );

  const frequencySelectOptions: SelectOption[] = useMemo(
    () =>
      frequencyOptions.map((o) => ({
        value: String(o.optCode),
        label: o.optDescription,
      })),
    [frequencyOptions],
  );

  const daySelectOptions: SelectOption[] = useMemo(
    () =>
      dayOptions.map((o) => ({
        value: String(o.optCode),
        label: o.optDescription,
      })),
    [dayOptions],
  );

  const memberLimitMeta = useMemo(
    () => describeMemberLimits(memberLimits, editing?.activeMembers ?? 0, Boolean(editing)),
    [memberLimits, editing],
  );

  const officeBearerBaseOptions: SelectOption[] = useMemo(() => {
    const map = new Map<string, string>();
    for (const member of groupMembers) {
      const id = String(member.memberId);
      const code = member.memberCode || `ID ${member.memberId}`;
      map.set(id, `${member.memberName} (${code})`);
    }
    if (editing) {
      const existing: Array<[number | null, string | null]> = [
        [editing.presidentMemberId, editing.presidentName],
        [editing.secretaryMemberId, editing.secretaryName],
        [editing.treasurerMemberId, editing.treasurerName],
      ];
      for (const [id, name] of existing) {
        if (id && !map.has(String(id))) {
          map.set(String(id), name ? `${name} (ID ${id})` : `Member #${id}`);
        }
      }
    }
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [groupMembers, editing]);

  const filterBearerOptions = (excludeA: string, excludeB: string) =>
    officeBearerBaseOptions.filter(
      (opt) => opt.value !== excludeA && opt.value !== excludeB,
    );

  // Office bearer options (president / secretary / treasurer)
  const isBranchLocked = Boolean(
    isBranchBound || (editing && editing.activeMembers > 0),
  );

  function updateField<K extends keyof GroupFormState>(
    key: K,
    value: GroupFormState[K],
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  }

  function handleBranchChange(newBranchId: string) {
    updateField("branchId", newBranchId);
    updateField("centerId", "");
    updateField("foId", "");
  }

  function validate(): boolean {
    const errors: Partial<Record<keyof GroupFormState, string>> = {};

    // Group name
    if (!form.groupName.trim()) {
      errors.groupName = "Group name is required.";
    } else if (form.groupName.trim().length > 250) {
      errors.groupName = "Maximum 250 characters.";
    }

    // Branch
    if (!form.branchId) {
      errors.branchId = "Branch is required.";
    }

    // Group type
    if (!form.groupTypeCd) {
      errors.groupTypeCd = "Group type is required.";
    }

    // Formation date
    if (form.formationDate && form.formationDate > today) {
      errors.formationDate = "Formation date cannot be in the future.";
    }

    // Registration date
    if (form.registrationDate && form.registrationDate > today) {
      errors.registrationDate = "Registration date cannot be in the future.";
    }
    if (
      form.formationDate &&
      form.registrationDate &&
      form.registrationDate < form.formationDate
    ) {
      errors.registrationDate =
        "Registration date must be on or after formation date.";
    }

    const memberError = getMemberCountError(
      form.memberNo,
      memberLimits,
      Boolean(editing),
      editing?.activeMembers ?? 0,
    );
    if (memberError) {
      errors.memberNo = memberError;
    }

    // PIN code: 6 digits, not starting with 0
    if (form.pinCode && !/^[1-9]\d{5}$/.test(form.pinCode)) {
      errors.pinCode = "PIN must be 6 digits and cannot start with 0.";
    }

    // Bank Account & IFSC: must be given together
    const hasAccount = Boolean(form.bankAccountNo.trim());
    const hasIfsc = Boolean(form.ifscCode.trim());

    if (hasAccount && !/^\d{6,20}$/.test(form.bankAccountNo.trim())) {
      errors.bankAccountNo = "Bank account number must be 6–20 digits.";
    }

    if (hasIfsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(form.ifscCode.trim().toUpperCase())) {
      errors.ifscCode = "Enter a valid 11-character IFSC code (e.g. SBIN0001234).";
    }

    if (hasAccount && !hasIfsc) {
      errors.ifscCode = "IFSC code is required when bank account is entered.";
    }
    if (hasIfsc && !hasAccount) {
      errors.bankAccountNo =
        "Bank account number is required when IFSC is entered.";
    }

    // Grade and grade date
    if (form.gradeDate && form.gradeDate > today) {
      errors.gradeDate = "Grade date cannot be in the future.";
    }
    if (form.gradeDate && !form.grade.trim()) {
      errors.grade = "Grade is required when grade date is specified.";
    }

    // Savings & Admission fees
    if (
      form.savingsAmount &&
      (!/^\d+(\.\d{1,2})?$/.test(form.savingsAmount) ||
        Number(form.savingsAmount) > 999999.99)
    ) {
      errors.savingsAmount = "Enter a valid amount up to 999999.99.";
    }
    if (
      form.admFees &&
      (!/^\d+(\.\d{1,2})?$/.test(form.admFees) ||
        Number(form.admFees) > 9999.99)
    ) {
      errors.admFees = "Enter a valid fee up to 9999.99.";
    }
    if (!editing && !feeOptions) errors.admFees = tFee("optionsRequired");
    const effectiveFee = form.admFees.trim() ? Number(form.admFees) : !editing ? (feeOptions?.defaultAmount ?? 0) : 0;
    const needsMode = (!editing || feeTouched.current || modeTouched.current || collectLegacyFee) && effectiveFee > 0;
    if (needsMode && (!form.admFeePayModeCd || (feeOptions && !feeOptions.paymentModes.some((mode) => String(mode.code) === form.admFeePayModeCd)))) errors.admFeePayModeCd = tFee("modeRequired");
    if (needsMode && !feeOptions) errors.admFeePayModeCd = tFee("optionsRequired");

    // Office bearers: must be different if set
    if (editing) {
      const p = form.presidentMemberId ? Number(form.presidentMemberId) : null;
      const s = form.secretaryMemberId ? Number(form.secretaryMemberId) : null;
      const tr = form.treasurerMemberId ? Number(form.treasurerMemberId) : null;

      if (p && s && p === s) {
        errors.secretaryMemberId = "Secretary must be different from President.";
      }
      if (p && tr && p === tr) {
        errors.treasurerMemberId = "Treasurer must be different from President.";
      }
      if (s && tr && s === tr) {
        errors.treasurerMemberId = "Treasurer must be different from Secretary.";
      }
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  function handleSubmit() {
    if (!validate()) return;

    const valueOrNull = (v: string) => (v.trim() ? v.trim() : null);
    const numOrNull = (v: string) => (v.trim() ? Number(v.trim()) : null);

    const payload: GroupSaveInput = {
      ...(editing ? { groupId: editing.groupId } : {}),
      groupName: form.groupName.trim(),
      branchId: Number(form.branchId),
      groupTypeCd: Number(form.groupTypeCd),
      refCode: valueOrNull(form.refCode),
      centerId: numOrNull(form.centerId),
      formationDate: valueOrNull(form.formationDate),
      registrationNo: valueOrNull(form.registrationNo),
      registrationDate: valueOrNull(form.registrationDate),
      memberNo: numOrNull(form.memberNo),
      groupGenderCd: numOrNull(form.groupGenderCd),
      foId: numOrNull(form.foId),
      meetingFrequencyCd: numOrNull(form.meetingFrequencyCd),
      meetingDayCd: form.meetingFrequencyCd ? numOrNull(form.meetingDayCd) : null,
      meetingTime: valueOrNull(form.meetingTime),
      villageName: valueOrNull(form.villageName),
      gpName: valueOrNull(form.gpName),
      blockName: valueOrNull(form.blockName),
      districtName: valueOrNull(form.districtName),
      stateCd: numOrNull(form.stateCd),
      pinCode: valueOrNull(form.pinCode),
      bankName: valueOrNull(form.bankName),
      bankBranch: valueOrNull(form.bankBranch),
      bankAccountNo: valueOrNull(form.bankAccountNo),
      ifscCode: form.ifscCode ? form.ifscCode.trim().toUpperCase() : null,
      savingsAmount: numOrNull(form.savingsAmount),
      internalLending: form.internalLending,
      grade: form.grade ? form.grade.trim().toUpperCase() : null,
      gradeDate: valueOrNull(form.gradeDate),
      ...(!editing || feeTouched.current ? { admFees: numOrNull(form.admFees) } : {}),
      ...(((!editing && (form.admFees.trim() ? Number(form.admFees) : (feeOptions?.defaultAmount ?? 0)) > 0) || modeTouched.current || collectLegacyFee) && Number(form.admFees || feeOptions?.defaultAmount || 0) > 0 ? { admFeePayModeCd: numOrNull(form.admFeePayModeCd) } : {}),
      remarks: valueOrNull(form.remarks),
      ...(!editing ? { statusCd: Number(form.statusCd) as 1 | 2 } : {}),
      ...(editing
        ? {
            presidentMemberId: numOrNull(form.presidentMemberId),
            secretaryMemberId: numOrNull(form.secretaryMemberId),
            treasurerMemberId: numOrNull(form.treasurerMemberId),
          }
        : {}),
    };

    onSubmit(payload);
  }

  const cardStyle =
    "rounded-2xl border border-border bg-surface-muted/20 p-4 sm:p-5 transition";

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={editing ? t("editGroup") : t("createGroup")}
        size="xl"
        className="max-h-[calc(100dvh-2rem)]"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-muted">
              {editing ? (
                <span>Editing Group Code: {editing.groupCode}</span>
              ) : (
                <span>{t("requiredFields")}</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                onClick={onClose}
                disabled={saving}
              >
                {t("cancel")}
              </Button>
              <Button icon={Save} loading={saving} onClick={handleSubmit}>
                {t("saveGroup")}
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-5">
          {/* Section 1: Basic Details */}
          <section className={cardStyle}>
            <div className="mb-4 flex items-center gap-2 border-b border-border/70 pb-2">
              <Building2 className="h-4 w-4 text-brand" />
              <h3 className="text-sm font-bold text-slate-900">
                1. {t("basicDetails")}
              </h3>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {/* Group Name */}
              <TextField
                label={t("groupName")}
                required
                maxLength={250}
                placeholder="e.g. Maa Durga SHG"
                value={form.groupName}
                error={fieldErrors.groupName}
                onChange={(val) => updateField("groupName", val)}
              />

              {/* Group Type (Segmented control) */}
              <FormField
                label={t("groupType")}
                required
                error={fieldErrors.groupTypeCd}
              >
                <div className="flex h-10 rounded-xl border border-border bg-surface p-1">
                  <button
                    type="button"
                    className={`flex-1 rounded-lg text-xs font-bold transition ${
                      form.groupTypeCd === "1"
                        ? "bg-violet-600 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                    onClick={() => updateField("groupTypeCd", "1")}
                  >
                    SHG
                  </button>
                  <button
                    type="button"
                    className={`flex-1 rounded-lg text-xs font-bold transition ${
                      form.groupTypeCd === "2"
                        ? "bg-cyan-700 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                    onClick={() => updateField("groupTypeCd", "2")}
                  >
                    JLG
                  </button>
                </div>
              </FormField>

              {/* Branch */}
              {isBranchLocked ? (
                <Tooltip
                  label={
                    editing && editing.activeMembers > 0
                      ? "Branch can't change while the group has active members."
                      : "Locked to user branch."
                  }
                  side="top"
                >
                  <SelectField
                    label={t("branch")}
                    required
                    options={branchOptions}
                    value={form.branchId}
                    onChange={handleBranchChange}
                    disabled
                    error={fieldErrors.branchId}
                  />
                </Tooltip>
              ) : (
                <SelectField
                  label={t("branch")}
                  required
                  options={branchOptions}
                  value={form.branchId}
                  onChange={handleBranchChange}
                  error={fieldErrors.branchId}
                  placeholder="Select branch"
                />
              )}

              {/* Center */}
              <SelectField
                label={t("center")}
                options={centerOptions}
                value={form.centerId}
                onChange={(val) => updateField("centerId", val)}
                disabled={!form.branchId || lookupBranch !== form.branchId || lookupStatus !== "ready"}
                error={fieldErrors.centerId}
                placeholder={lookupStatus === "loading" ? "Loading centers..." : "Select center (optional)"}
              />

              {/* Formation Date */}
              <DateField
                label={t("formationDate")}
                value={form.formationDate}
                max={today}
                onChange={(val) => updateField("formationDate", val)}
                error={fieldErrors.formationDate}
              />

              {/* No. of Members */}
              <TextField
                label={t("memberCount")}
                required={!editing}
                type="number"
                step={1}
                restrict="digits"
                min={memberLimitMeta.minAttr}
                max={memberLimitMeta.maxAttr}
                placeholder={memberLimitMeta.placeholder}
                value={form.memberNo}
                error={
                  fieldErrors.memberNo ??
                  (editing && form.memberNo.trim() !== ""
                    ? getMemberCountError(
                        form.memberNo,
                        memberLimits,
                        true,
                        editing.activeMembers,
                      )
                    : undefined)
                }
                hint={memberLimitMeta.hint}
                validate={(val, final) =>
                  final
                    ? getMemberCountError(
                        val,
                        memberLimits,
                        Boolean(editing),
                        editing?.activeMembers ?? 0,
                      )
                    : undefined
                }
                onChange={(val) => updateField("memberNo", val)}
              />

              {/* Group Gender */}
              <SelectField
                label={t("gender")}
                options={groupGenderOptions}
                value={form.groupGenderCd}
                onChange={(val) => updateField("groupGenderCd", val)}
                searchable={false}
                placeholder="Select gender"
              />

              {/* Ref Code */}
              <TextField
                label={t("referenceCode")}
                maxLength={25}
                placeholder="e.g. NB-001"
                value={form.refCode}
                error={fieldErrors.refCode}
                hint="External code, e.g. NRLM / bank SHG code"
                onChange={(val) => updateField("refCode", val)}
              />

              {/* Registration No */}
              <TextField
                label={t("registrationNo")}
                maxLength={50}
                placeholder="e.g. REG/2026/1"
                value={form.registrationNo}
                error={fieldErrors.registrationNo}
                onChange={(val) => updateField("registrationNo", val)}
              />

              {/* Registration Date */}
              <DateField
                label={t("registrationDate")}
                value={form.registrationDate}
                min={form.formationDate || undefined}
                max={today}
                onChange={(val) => updateField("registrationDate", val)}
                error={fieldErrors.registrationDate}
              />

              {/* Field Officer */}
              <SelectField
                label={t("fieldOfficer")}
                options={staffOptions}
                value={form.foId}
                onChange={(val) => updateField("foId", val)}
                disabled={!form.branchId || lookupBranch !== form.branchId || lookupStatus !== "ready"}
                placeholder={lookupStatus === "loading" ? "Loading field officers..." : "Select field officer"}
              />
            </div>
            {lookupStatus === "error" && <p role="alert" className="mt-3 text-sm text-rose-600">Could not load centers and field officers. <button type="button" className="underline" onClick={() => setLookupReload((value) => value + 1)}>Retry</button></p>}
          </section>

          {/* Section 2: Meeting Details */}
          <section className={cardStyle}>
            <div className="mb-4 flex items-center gap-2 border-b border-border/70 pb-2">
              <Clock className="h-4 w-4 text-brand" />
              <h3 className="text-sm font-bold text-slate-900">
                2. {t("meetingDetails")}
              </h3>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <SelectField
                label={t("meetingFrequency")}
                options={frequencySelectOptions}
                value={form.meetingFrequencyCd}
                searchable={false}
                placeholder="Select frequency"
                onChange={(val) => {
                  updateField("meetingFrequencyCd", val);
                  if (!val) updateField("meetingDayCd", "");
                }}
              />

              <SelectField
                label={t("meetingDay")}
                options={daySelectOptions}
                value={form.meetingDayCd}
                disabled={!form.meetingFrequencyCd}
                searchable={false}
                placeholder="Select day"
                onChange={(val) => updateField("meetingDayCd", val)}
              />

              <FormField label={t("meetingTime")} error={fieldErrors.meetingTime}>
                <TimePicker
                  value={form.meetingTime}
                  onChange={(val) => updateField("meetingTime", val)}
                  placeholder="Select time"
                />
              </FormField>
            </div>
          </section>

          {/* Section 3: Address */}
          <section className={cardStyle}>
            <div className="mb-4 flex items-center gap-2 border-b border-border/70 pb-2">
              <MapPin className="h-4 w-4 text-brand" />
              <h3 className="text-sm font-bold text-slate-900">
                3. {t("addressDetails")}
              </h3>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <TextField
                label={t("village")}
                maxLength={100}
                placeholder="Enter village"
                value={form.villageName}
                onChange={(val) => updateField("villageName", val)}
              />

              <TextField
                label={t("gramPanchayat")}
                maxLength={100}
                placeholder="Enter GP"
                value={form.gpName}
                onChange={(val) => updateField("gpName", val)}
              />

              <TextField
                label={t("block")}
                maxLength={100}
                placeholder="Enter block"
                value={form.blockName}
                onChange={(val) => updateField("blockName", val)}
              />

              <TextField
                label={t("district")}
                maxLength={100}
                placeholder="Enter district"
                value={form.districtName}
                onChange={(val) => updateField("districtName", val)}
              />

              <SelectField
                label={t("state")}
                options={stateOptions}
                value={form.stateCd}
                placeholder="Select state"
                onChange={(val) => updateField("stateCd", val)}
              />

              <TextField
                label={t("pinCode")}
                restrict="digits"
                maxLength={6}
                placeholder="e.g. 700091"
                value={form.pinCode}
                error={fieldErrors.pinCode}
                onChange={(val) => updateField("pinCode", val)}
              />
            </div>
          </section>

          {/* Section 4: Bank Details */}
          <section className={cardStyle}>
            <div className="mb-4 flex items-center gap-2 border-b border-border/70 pb-2">
              <CreditCard className="h-4 w-4 text-brand" />
              <h3 className="text-sm font-bold text-slate-900">
                4. {t("bankDetails")}
              </h3>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <TextField
                label={t("bankName")}
                maxLength={150}
                placeholder="e.g. State Bank of India"
                value={form.bankName}
                onChange={(val) => updateField("bankName", val)}
              />

              <TextField
                label={t("bankBranch")}
                maxLength={150}
                placeholder="e.g. Salt Lake Branch"
                value={form.bankBranch}
                onChange={(val) => updateField("bankBranch", val)}
              />

              <TextField
                label={t("accountNumber")}
                restrict="digits"
                maxLength={20}
                placeholder="6–20 digits"
                value={form.bankAccountNo}
                error={fieldErrors.bankAccountNo}
                onChange={(val) => updateField("bankAccountNo", val)}
              />

              <TextField
                label={t("ifsc")}
                restrict="code"
                maxLength={11}
                placeholder="e.g. SBIN0001234"
                value={form.ifscCode}
                error={fieldErrors.ifscCode}
                onChange={(val) => updateField("ifscCode", val.toUpperCase())}
              />
            </div>
          </section>

          {/* Section 5: Office Bearers */}
          {editing ? (
            <section className={cardStyle}>
              <div className="mb-4 flex items-center justify-between border-b border-border/70 pb-2">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-brand" />
                  <h3 className="text-sm font-bold text-slate-900">
                    5. {t("officeBearers")}
                  </h3>
                </div>
                <Link
                  href={`/onboarding/group-member-mapping?groupId=${editing.groupId}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                >
                  Group Member Mapping <ExternalLink className="h-3 w-3" />
                </Link>
              </div>

              {editing.activeMembers === 0 && groupMembers.length === 0 ? (
                <div className="mb-3 rounded-xl border border-dashed border-amber-300 bg-amber-50/70 p-3">
                  <p className="text-xs text-amber-800">
                    No active members mapped in this group yet. Add members first in{" "}
                    <Link
                      href={`/onboarding/group-member-mapping?groupId=${editing.groupId}`}
                      className="font-semibold underline"
                    >
                      Group Member Mapping
                    </Link>{" "}
                    before assigning office bearers.
                  </p>
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-3">
                <SelectField
                  label={t("president")}
                  options={filterBearerOptions(form.secretaryMemberId, form.treasurerMemberId)}
                  value={form.presidentMemberId}
                  error={fieldErrors.presidentMemberId}
                  disabled={membersLoading && officeBearerBaseOptions.length === 0}
                  placeholder={membersLoading ? "Loading members..." : "Select president"}
                  onChange={(val) => updateField("presidentMemberId", val)}
                />

                <SelectField
                  label={t("secretary")}
                  options={filterBearerOptions(form.presidentMemberId, form.treasurerMemberId)}
                  value={form.secretaryMemberId}
                  error={fieldErrors.secretaryMemberId}
                  disabled={membersLoading && officeBearerBaseOptions.length === 0}
                  placeholder={membersLoading ? "Loading members..." : "Select secretary"}
                  onChange={(val) => updateField("secretaryMemberId", val)}
                />

                <SelectField
                  label={t("treasurer")}
                  options={filterBearerOptions(form.presidentMemberId, form.secretaryMemberId)}
                  value={form.treasurerMemberId}
                  error={fieldErrors.treasurerMemberId}
                  disabled={membersLoading && officeBearerBaseOptions.length === 0}
                  placeholder={membersLoading ? "Loading members..." : "Select treasurer"}
                  onChange={(val) => updateField("treasurerMemberId", val)}
                />
              </div>
            </section>
          ) : (
            <section className={cardStyle}>
              <div className="flex items-center gap-2 border-b border-border/70 pb-2">
                <Users className="h-4 w-4 text-brand" />
                <h3 className="text-sm font-bold text-slate-900">
                  5. {t("officeBearers")}
                </h3>
              </div>
              <div className="mt-3 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-3.5">
                <p className="text-xs text-muted">
                  Per business rules, office bearers (President, Secretary, Treasurer) are assigned after group creation once members are mapped. You will be able to assign them via <strong>Edit Group</strong> once the group is saved and members are added.
                </p>
              </div>
            </section>
          )}

          {/* Section 6: Financial, Operations & Status */}
          <section className={cardStyle}>
            <div className="mb-4 flex items-center gap-2 border-b border-border/70 pb-2">
              <FileText className="h-4 w-4 text-brand" />
              <h3 className="text-sm font-bold text-slate-900">
                {editing ? "6." : "5."} {t("otherDetails")}
              </h3>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <TextField
                label={t("savings")}
                restrict="decimal"
                placeholder="0.00"
                value={form.savingsAmount}
                error={fieldErrors.savingsAmount}
                onChange={(val) => updateField("savingsAmount", val)}
              />

              <TextField
                label={t("grade")}
                maxLength={10}
                placeholder="e.g. A"
                value={form.grade}
                error={fieldErrors.grade}
                onChange={(val) => updateField("grade", val.toUpperCase())}
              />

              <DateField
                label={t("gradeDate")}
                value={form.gradeDate}
                max={today}
                onChange={(val) => updateField("gradeDate", val)}
                error={fieldErrors.gradeDate}
              />

              <TextField
                label={t("admissionFees")}
                restrict="decimal"
                placeholder="0.00"
                value={form.admFees}
                error={fieldErrors.admFees}
                onChange={(val) => { feeTouched.current = true; updateField("admFees", val); }}
              />

              <SelectField
                label={tFee("paymentMode")}
                value={form.admFeePayModeCd}
                options={feeOptions?.paymentModes.map((mode) => ({ value: String(mode.code), label: mode.label })) ?? []}
                placeholder={feeLoading ? tFee("loading") : tFee("selectMode")}
                disabled={feeLoading || !feeOptions || (form.admFees.trim() ? Number(form.admFees) : !editing ? (feeOptions?.defaultAmount ?? 0) : 0) <= 0}
                error={fieldErrors.admFeePayModeCd}
                onChange={(value) => { modeTouched.current = true; updateField("admFeePayModeCd", value); }}
              />
              {feeError ? <div className="col-span-full text-sm text-danger" role="alert">{feeError} <Button type="button" size="sm" variant="secondary" onClick={() => setFeeReload((value) => value + 1)}>{tFee("retry")}</Button></div> : null}
              {editing?.admFeeVoucherNo ? <p className="col-span-full text-sm text-muted">{tFee("receipt")}: {editing.admFeeVoucherNo}</p> : null}
              {editing && Number(form.admFees || 0) > 0 && !editing.admFeeVoucherId ? <div className="col-span-full"><CheckboxField label={tFee("collectLegacy")} checked={collectLegacyFee} onChange={setCollectLegacyFee} /><p className="text-sm text-muted">{tFee("legacyHint")}</p></div> : null}

              <div className="col-span-full">
                <TextAreaField
                  label={t("remarks")}
                  maxLength={100}
                  placeholder="Additional notes (max 100 characters)"
                  value={form.remarks}
                  rows={2}
                  onChange={(val) => updateField("remarks", val)}
                  hint={`${form.remarks.length}/100 characters`}
                />
              </div>

              <div className="flex items-center pt-2">
                <CheckboxField
                  label={t("internalLending")}
                  checked={form.internalLending}
                  onChange={(checked) =>
                    updateField("internalLending", checked)
                  }
                />
              </div>

              {/* Status on Add only */}
              {!editing ? (
                <div className="flex items-center gap-4 pt-2">
                  <span className="text-xs font-semibold text-slate-600">
                    Initial Status:
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-800">
                    <input autoComplete="off"
                      type="radio"
                      name="initialStatus"
                      checked={form.statusCd === "1"}
                      onChange={() => updateField("statusCd", "1")}
                      className="text-brand focus:ring-brand"
                    />
                    {t("active")}
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-800">
                    <input autoComplete="off"
                      type="radio"
                      name="initialStatus"
                      checked={form.statusCd === "2"}
                      onChange={() => updateField("statusCd", "2")}
                      className="text-brand focus:ring-brand"
                    />
                    {t("inactive")}
                  </label>
                </div>
              ) : null}
            </div>
          </section>
        </div>
      </Modal>
    </>
  );
}
