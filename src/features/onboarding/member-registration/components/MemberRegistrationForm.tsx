"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  User,
  Users,
  Building2,
  Phone,
  CreditCard,
  Briefcase,
  FileText,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import {
  DateField,
  SelectField,
  TextField,
  TextAreaField,
} from "@/components/ui/Form";
import type { SelectOption } from "@/components/ui/Select";
import type { Member, MemberNomineeInput, MemberSaveInput } from "../types/member.types";
import {
  MEMBER_NOMINEE_MAX,
  NOMINEE_MOBILE_PATTERN,
  REF_CODE_MAX_LENGTH,
  nomineeListIssue,
  refCodeError,
} from "../member.constants";
import type { Branch } from "@/features/master/branch/types/branch.types";
import type { Center } from "@/features/master/center/types/center.types";
import type { Staff } from "@/features/master/staff/types/staff.types";
import type { ApplOption } from "@/features/master/appl-options/types/appl-options.types";
import { fetchCenterList } from "@/features/master/center/services/center-client";
import { fetchStaffList } from "@/features/master/staff/services/staff-client";
import { RequiredKycSettings } from "@/features/onboarding/member-kyc/components/RequiredKycSettings";
import { MemberImageInput } from "./MemberImageInput";
import { bffGet, isBffClientError } from "@/lib/client";

export type MemberFormState = {
  // 1. Basic Details
  memberName: string;
  genderCd: string;
  dateOfBirth: string;
  refCode: string;
  photoPath: string;
  signaturePath: string;
  statusCd: "1" | "2";

  // 2. Family & Social
  fatherName: string;
  motherName: string;
  spouseName: string;
  maritalStatusCd: string;
  religionCd: string;
  casteCd: string;

  // 3. Contact & Identity
  mobileNo: string;
  alternateMobileNo: string;
  emailId: string;
  panNo: string;

  // 4. Branch & Location
  branchId: string;
  centerId: string;
  foId: string;
  joiningDate: string;

  // 5. Financial & Banking
  occupationDetails: string;
  monthlyIncome: string;
  monthlyExpense: string;
  bankName: string;
  bankBranch: string;
  bankAccountNo: string;
  ifscCode: string;
  admFees: string;
  admFeePayModeCd: string;

  // 6. Nominee & Remarks
  nomineeName: string;
  nomineeRelation: string;
  nomineeDob: string;
  nomineeMobile: string;
  nomineeShare: string;
  remarks: string;
};

type NomineeRow = {
  key: number;
  name: string;
  relationCd: string;
  dob: string;
  mobile: string;
  share: string;
};

type NomineeRowField = Exclude<keyof NomineeRow, "key">;
type NomineeRowErrors = Partial<Record<NomineeRowField, string>>;

const EMPTY_FORM: MemberFormState = {
  memberName: "",
  genderCd: "",
  dateOfBirth: "",
  refCode: "",
  photoPath: "",
  signaturePath: "",
  statusCd: "1",

  fatherName: "",
  motherName: "",
  spouseName: "",
  maritalStatusCd: "",
  religionCd: "",
  casteCd: "",

  mobileNo: "",
  alternateMobileNo: "",
  emailId: "",
  panNo: "",

  branchId: "",
  centerId: "",
  foId: "",
  joiningDate: "",

  occupationDetails: "",
  monthlyIncome: "",
  monthlyExpense: "",
  bankName: "",
  bankBranch: "",
  bankAccountNo: "",
  ifscCode: "",
  admFees: "",
  admFeePayModeCd: "",

  nomineeName: "",
  nomineeRelation: "",
  nomineeDob: "",
  nomineeMobile: "",
  nomineeShare: "",
  remarks: "",
};

function shareInput(value: string): string {
  const cleaned = value.replace(/[^\d.]/g, "");
  const [whole = "", ...rest] = cleaned.split(".");
  const fraction = rest.join("").slice(0, 2);
  return (cleaned.includes(".") ? `${whole.slice(0, 3)}.${fraction}` : whole.slice(0, 3));
}

function resolveRelationCode(
  stored: string | null | undefined,
  options: ApplOption[],
): string {
  if (!stored) return "";
  const byCode = options.find((opt) => String(opt.optCode) === stored);
  if (byCode) return String(byCode.optCode);
  const byLabel = options.find((opt) => opt.optDescription === stored);
  return byLabel ? String(byLabel.optCode) : stored;
}

function calculateAge(dobStr: string): number | null {
  if (!dobStr) return null;
  const dob = new Date(dobStr);
  if (isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return age;
}

export type MemberRegistrationFormProps = {
  open: boolean;
  editing: Member | null;
  branches: Branch[];
  genderOptions: ApplOption[];
  maritalOptions: ApplOption[];
  religionOptions: ApplOption[];
  casteOptions: ApplOption[];
  relationOptions: ApplOption[];
  paymentOptions: ApplOption[];
  isBranchBound?: boolean;
  userBranchId?: number;
  serverFieldErrors?: Partial<Record<keyof MemberFormState, string>>;
  submitting?: boolean;
  onClose: () => void;
  onSubmit: (input: MemberSaveInput) => Promise<void> | void;
};

export function MemberRegistrationForm({
  open,
  editing,
  branches,
  genderOptions,
  maritalOptions,
  religionOptions,
  casteOptions,
  relationOptions,
  paymentOptions,
  isBranchBound = false,
  userBranchId,
  serverFieldErrors = {},
  submitting = false,
  onClose,
  onSubmit,
}: MemberRegistrationFormProps) {
  const [form, setForm] = useState<MemberFormState>(EMPTY_FORM);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [signatureFile, setSignatureFile] = useState<File | null>(null);
  const [photoRemoved, setPhotoRemoved] = useState(false);
  const [signatureRemoved, setSignatureRemoved] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof MemberFormState, string>>>({});
  const [extraNominees, setExtraNominees] = useState<NomineeRow[]>([]);
  const [nomineeErrors, setNomineeErrors] = useState<Record<number, NomineeRowErrors>>({});
  const [nomineeListError, setNomineeListError] = useState<string | null>(null);
  const nomineeKey = useRef(0);
  const t = useTranslations("onboarding.memberRegistration");
  const tNominee = useTranslations("onboarding.memberNominees");
  const tFee = useTranslations("groupAdmissionFee");
  const defaultFeeRef = useRef<number | null>(null);
  const feeTouchedRef = useRef(false);
  const initializedFormRef = useRef<string | null>(null);
  const [feeDefault, setFeeDefault] = useState<number | null>(null);
  const [feeError, setFeeError] = useState<string | null>(null);
  const [feeRefresh, setFeeRefresh] = useState(0);
  const today = useMemo(() => new Date().toISOString().split("T")[0], []);

  // Sync state when open or editing changes
  useEffect(() => {
    if (!open) { initializedFormRef.current = null; return; }
    const formKey = editing ? `edit:${editing.memberId}` : "new";
    if (initializedFormRef.current === formKey) return;
    initializedFormRef.current = formKey;
    setPhotoFile(null);
    setSignatureFile(null);
    setPhotoRemoved(false);
    setSignatureRemoved(false);
    setNomineeErrors({});
    setNomineeListError(null);
    if (editing) {
      const [first, ...rest] = editing.nominees;
      setExtraNominees(
        rest.map((n) => ({
          key: ++nomineeKey.current,
          name: n.name,
          relationCd: n.relationCd != null ? String(n.relationCd) : "",
          dob: n.dob ?? "",
          mobile: n.mobile ?? "",
          share: n.sharePercent != null ? String(n.sharePercent) : "",
        })),
      );
      setForm({
        memberName: editing.memberName || "",
        genderCd: editing.genderCd ? String(editing.genderCd) : "",
        dateOfBirth: editing.dateOfBirth || "",
        refCode: editing.refCode || "",
        statusCd: editing.statusCd === 2 ? "2" : "1",
        photoPath: editing.photoPath ?? "",
        signaturePath: editing.signaturePath ?? "",

        fatherName: editing.fatherName || "",
        motherName: editing.motherName || "",
        spouseName: editing.spouseName || "",
        maritalStatusCd: editing.maritalStatusCd ? String(editing.maritalStatusCd) : "",
        religionCd: editing.religionCd ? String(editing.religionCd) : "",
        casteCd: editing.casteCd ? String(editing.casteCd) : "",

        mobileNo: editing.mobileNo || "",
        alternateMobileNo: editing.alternateMobileNo || "",
        emailId: editing.emailId || "",
        panNo: editing.panNo || "",

        branchId: String(editing.branchId || ""),
        centerId: editing.centerId ? String(editing.centerId) : "",
        foId: editing.foId ? String(editing.foId) : "",
        joiningDate: editing.joiningDate || "",

        occupationDetails: editing.occupationDetails || "",
        monthlyIncome: editing.monthlyIncome != null ? String(editing.monthlyIncome) : "",
        monthlyExpense: editing.monthlyExpense != null ? String(editing.monthlyExpense) : "",
        bankName: editing.bankName || "",
        bankBranch: editing.bankBranch || "",
        bankAccountNo: editing.bankAccountNo || "",
        ifscCode: editing.ifscCode || "",
        admFees: editing.admFees != null ? String(editing.admFees) : "",
        admFeePayModeCd: editing.admFeePayModeCd != null ? String(editing.admFeePayModeCd) : "",

        nomineeName: first?.name ?? editing.nomineeName ?? "",
        nomineeRelation:
          first?.relationCd != null
            ? String(first.relationCd)
            : resolveRelationCode(editing.nomineeRelation, relationOptions),
        nomineeDob: first?.dob ?? editing.nomineeDob ?? "",
        nomineeMobile: first?.mobile ?? editing.nomineeMobile ?? "",
        nomineeShare: first?.sharePercent != null ? String(first.sharePercent) : "",
        remarks: editing.remarks || "",
      });
    } else {
      setExtraNominees([]);
      const defaultBranch = isBranchBound && userBranchId ? String(userBranchId) : branches[0] ? String(branches[0].branchId) : "";
      setForm({
        ...EMPTY_FORM,
        branchId: defaultBranch,
        joiningDate: today,
        admFees: defaultFeeRef.current == null ? "" : String(defaultFeeRef.current),
      });
    }
    setFieldErrors({});
  }, [open, editing, branches, isBranchBound, userBranchId, today, relationOptions]);

  useEffect(() => {
    feeTouchedRef.current = false;
    defaultFeeRef.current = null;
  }, [open, editing?.memberId]);

  useEffect(() => {
    if (!open || editing) return;
    const defaultBranch = isBranchBound && userBranchId ? userBranchId : branches[0]?.branchId;
    if (defaultBranch) setForm((previous) => previous.branchId ? previous : { ...previous, branchId: String(defaultBranch) });
  }, [open, editing, branches, isBranchBound, userBranchId]);

  useEffect(() => {
    if (!open || editing) return;
    const controller = new AbortController();
    setFeeDefault(null);
    setFeeError(null);
    void bffGet<{ defaultAmount: number }>("/api/onboarding/member-registration/admission-fee-options", { signal: controller.signal, dedupeKey: "member:admission-fee-options", ttlMs: 0, scope: "auth" }).then((result) => {
      if (controller.signal.aborted) return;
      defaultFeeRef.current = result.defaultAmount;
      setFeeDefault(result.defaultAmount);
      if (!feeTouchedRef.current) setForm((previous) => ({ ...previous, admFees: String(result.defaultAmount) }));
    }).catch((error: unknown) => { if (!controller.signal.aborted) setFeeError(isBffClientError(error) ? error.message : tFee("loadError")); });
    return () => controller.abort();
  }, [open, editing, feeRefresh, tFee]);

  // Merge server-side errors
  useEffect(() => {
    if (serverFieldErrors && Object.keys(serverFieldErrors).length > 0) {
      setFieldErrors((prev) => ({ ...prev, ...serverFieldErrors }));
    }
  }, [serverFieldErrors]);

  const updateField = <K extends keyof MemberFormState>(key: K, value: MemberFormState[K]) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "branchId" && value !== prev.branchId) {
        next.centerId = "";
        next.foId = "";
      }
      return next;
    });
    setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
    if (key === "nomineeShare") setNomineeListError(null);
  };

  const nomineeCount = (form.nomineeName.trim() ? 1 : 0) + extraNominees.length;
  const canAddNominee = 1 + extraNominees.length < MEMBER_NOMINEE_MAX;

  const addNominee = () => {
    if (!form.nomineeName.trim()) {
      setFieldErrors((prev) => ({ ...prev, nomineeName: tNominee("firstRequired") }));
      return;
    }
    if (!canAddNominee) return;
    setExtraNominees((prev) => [
      ...prev,
      { key: ++nomineeKey.current, name: "", relationCd: "", dob: "", mobile: "", share: "" },
    ]);
    setNomineeListError(null);
  };

  const removeNominee = (key: number) => {
    setExtraNominees((prev) => prev.filter((row) => row.key !== key));
    setNomineeErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setNomineeListError(null);
  };

  const updateNominee = (key: number, field: NomineeRowField, value: string) => {
    setExtraNominees((prev) => prev.map((row) => (row.key === key ? { ...row, [field]: value } : row)));
    setNomineeErrors((prev) => ({ ...prev, [key]: { ...prev[key], [field]: undefined } }));
    if (field === "share") setNomineeListError(null);
  };

  const showShares = extraNominees.length > 0;

  const nomineeShareTotal = useMemo(() => {
    const cents = [form.nomineeShare, ...extraNominees.map((row) => row.share)].reduce(
      (sum, value) => sum + Math.round((Number(value) || 0) * 100),
      0,
    );
    return cents / 100;
  }, [form.nomineeShare, extraNominees]);

  const buildNominees = (): MemberNomineeInput[] => {
    if (!form.nomineeName.trim()) return [];
    const share = (value: string) => (showShares && value.trim() ? Number(value) : null);
    return [
      {
        name: form.nomineeName.trim(),
        relationCd: Number(form.nomineeRelation),
        dob: form.nomineeDob || null,
        mobile: form.nomineeMobile.trim() || null,
        sharePercent: share(form.nomineeShare),
      },
      ...extraNominees.map((row) => ({
        name: row.name.trim(),
        relationCd: Number(row.relationCd),
        dob: row.dob || null,
        mobile: row.mobile.trim() || null,
        sharePercent: share(row.share),
      })),
    ];
  };

  // Calculated Age
  const calculatedAge = useMemo(() => calculateAge(form.dateOfBirth), [form.dateOfBirth]);

  const [branchCenters, setBranchCenters] = useState<Center[]>([]);
  const [branchStaff, setBranchStaff] = useState<Staff[]>([]);

  useEffect(() => {
    if (!open) return;
    const branchId = Number(form.branchId);
    if (!branchId) {
      setBranchCenters([]);
      setBranchStaff([]);
      return;
    }

    let active = true;
    Promise.all([
      fetchCenterList({ page: 1, perPage: 200, branchId, isActive: 1 }).catch(() => ({
        items: [] as Center[],
      })),
      fetchStaffList({ page: 1, perPage: 200, branchId, status: 1 }).catch(() => ({
        items: [] as Staff[],
      })),
    ]).then(([centerResult, staffResult]) => {
      if (!active) return;
      const nextCenters = [...centerResult.items];
      if (
        editing?.centerId &&
        editing.branchId === branchId &&
        !nextCenters.some((center) => center.centerId === editing.centerId)
      ) {
        nextCenters.unshift({
          centerId: editing.centerId,
          branchId,
          branchCode: null,
          branchName: null,
          centerName: editing.centerName || `Center ${editing.centerId}`,
          centerAddress: null,
          isActive: false,
        });
      }
      const nextStaff = [...staffResult.items];
      if (
        editing?.foId &&
        editing.branchId === branchId &&
        !nextStaff.some((person) => person.staffId === editing.foId)
      ) {
        nextStaff.unshift({
          staffId: editing.foId,
          branchId,
          employeeCode: editing.foCode || "",
          fullName: editing.foName || `Officer ${editing.foId}`,
          shortName: null,
          designationId: null,
          designationName: null,
          mobile: null,
          email: null,
          joinDate: null,
          aadhaar: null,
          pan: null,
          deviceId: null,
          userId: null,
          status: 1,
          moduleAccess: [],
          createdAt: null,
          updatedAt: null,
        });
      }
      setBranchCenters(nextCenters);
      setBranchStaff(nextStaff);
    });

    return () => {
      active = false;
    };
  }, [open, form.branchId, editing]);

  const branchOptions: SelectOption[] = useMemo(() => {
    const options = branches.map((b) => ({
      value: String(b.branchId),
      label: `${b.branchName} (${b.branchCode})`,
    }));
    if (editing && !branches.some((branch) => branch.branchId === editing.branchId)) {
      options.unshift({
        value: String(editing.branchId),
        label: editing.branchName || `Branch ${editing.branchId}`,
      });
    }
    return options;
  }, [branches, editing]);

  const centerOptions: SelectOption[] = useMemo(
    () => [
      { value: "", label: "None / Not Assigned" },
      ...branchCenters.map((c) => ({
        value: String(c.centerId),
        label: c.centerName,
      })),
    ],
    [branchCenters],
  );

  const staffOptions: SelectOption[] = useMemo(
    () => [
      { value: "", label: "None / Not Assigned" },
      ...branchStaff.map((s) => ({
        value: String(s.staffId),
        label: `${s.fullName} (${s.employeeCode})`,
      })),
    ],
    [branchStaff],
  );

  const genderSelectOptions: SelectOption[] = useMemo(
    () =>
      genderOptions.map((opt) => ({
        id: String(opt.optionId),
        value: String(opt.optCode),
        label: opt.optDescription.toLowerCase() === "male" ? t("male") : opt.optDescription.toLowerCase() === "female" ? t("female") : opt.optDescription.toLowerCase() === "other" ? t("other") : opt.optDescription,
      })),
    [genderOptions, t],
  );

  const maritalSelectOptions: SelectOption[] = useMemo(
    () => [
      { value: "", label: t("selectMarital") },
      ...maritalOptions.map((opt) => ({
        id: String(opt.optionId),
        value: String(opt.optCode),
        label: opt.optDescription,
      })),
    ],
    [maritalOptions, t],
  );

  const religionSelectOptions: SelectOption[] = useMemo(
    () => [
      { value: "", label: t("selectReligion") },
      ...religionOptions.map((opt) => ({
        id: String(opt.optionId),
        value: String(opt.optCode),
        label: opt.optDescription,
      })),
    ],
    [religionOptions, t],
  );

  const casteSelectOptions: SelectOption[] = useMemo(
    () => [
      { value: "", label: t("selectCaste") },
      ...casteOptions.map((opt) => ({
        id: String(opt.optionId),
        value: String(opt.optCode),
        label: opt.optDescription,
      })),
    ],
    [casteOptions, t],
  );

  const relationSelectOptions: SelectOption[] = useMemo(
    () => [
      { value: "", label: "Select relationship" },
      ...relationOptions.map((opt) => ({
        id: String(opt.optionId),
        value: String(opt.optCode),
        label: opt.optDescription,
      })),
    ],
    [relationOptions],
  );

  const validate = (): boolean => {
    const errs: Partial<Record<keyof MemberFormState, string>> = {};

    // 1. Required fields
    if (!form.memberName.trim()) {
      errs.memberName = "Member name is required (max 150 characters)";
    } else if (form.memberName.trim().length > 150) {
      errs.memberName = "Member name cannot exceed 150 characters";
    }

    const refCodeMessage = refCodeError(form.refCode);
    if (refCodeMessage) {
      errs.refCode = refCodeMessage;
    }

    if (!form.genderCd) {
      errs.genderCd = "Please select gender";
    }

    if (!form.dateOfBirth) {
      errs.dateOfBirth = "Date of birth is required";
    } else {
      const age = calculateAge(form.dateOfBirth);
      if (age == null || age < 18 || age > 100) {
        errs.dateOfBirth = "Member must be between 18 and 100 years old";
      }
    }

    if (!form.mobileNo.trim()) {
      errs.mobileNo = "Mobile number is required";
    } else if (!/^[6-9]\d{9}$/.test(form.mobileNo.trim())) {
      errs.mobileNo = "Must be a valid 10-digit mobile number starting with 6-9";
    }

    if (!form.branchId) {
      errs.branchId = "Branch selection is required";
    }

    // 2. Joining date validation
    if (form.joiningDate) {
      if (form.joiningDate > today) {
        errs.joiningDate = "Joining date cannot be in the future";
      }
      if (form.dateOfBirth) {
        const dob = new Date(form.dateOfBirth);
        const jd = new Date(form.joiningDate);
        if (!isNaN(dob.getTime()) && !isNaN(jd.getTime())) {
          let ageAtJoining = jd.getFullYear() - dob.getFullYear();
          const m = jd.getMonth() - dob.getMonth();
          if (m < 0 || (m === 0 && jd.getDate() < dob.getDate())) {
            ageAtJoining--;
          }
          if (ageAtJoining < 18) {
            errs.joiningDate = "Member must be at least 18 years old on joining date";
          }
        }
      }
    }

    // 3. Alternate Mobile
    if (form.alternateMobileNo.trim()) {
      if (!/^[6-9]\d{9}$/.test(form.alternateMobileNo.trim())) {
        errs.alternateMobileNo = "Must be a valid 10-digit number starting with 6-9";
      } else if (form.alternateMobileNo.trim() === form.mobileNo.trim()) {
        errs.alternateMobileNo = "Alternate mobile must be different from primary mobile";
      }
    }

    // 4. PAN Number
    if (form.panNo.trim()) {
      if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(form.panNo.trim())) {
        errs.panNo = "Invalid PAN format (e.g. ABCDE1234F)";
      }
    }

    // 5. Email
    if (form.emailId.trim()) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.emailId.trim())) {
        errs.emailId = "Invalid email address format";
      }
    }

    // 6. Bank & IFSC - Must be given together
    const hasBankAcc = Boolean(form.bankAccountNo.trim());
    const hasIfsc = Boolean(form.ifscCode.trim());
    if (hasBankAcc || hasIfsc) {
      if (!hasBankAcc) {
        errs.bankAccountNo = "Bank account number is required when IFSC is provided";
      } else if (!/^\d{6,20}$/.test(form.bankAccountNo.trim())) {
        errs.bankAccountNo = "Account number must be 6 to 20 digits";
      }

      if (!hasIfsc) {
        errs.ifscCode = "IFSC code is required when bank account is provided";
      } else if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(form.ifscCode.trim())) {
        errs.ifscCode = "Invalid IFSC format (e.g. SBIN0001234)";
      }
    }

    // 7. Nominee validation
    const hasNomineeDetails =
      Boolean(form.nomineeName.trim()) ||
      Boolean(form.nomineeRelation.trim()) ||
      Boolean(form.nomineeDob) ||
      Boolean(form.nomineeMobile.trim());

    if (hasNomineeDetails) {
      if (!form.nomineeName.trim()) {
        errs.nomineeName = "Nominee name is required";
      }
      if (!form.nomineeRelation.trim()) {
        errs.nomineeRelation = "Nominee relationship is required";
      }
      if (form.nomineeDob && form.nomineeDob > today) {
        errs.nomineeDob = "Nominee DOB cannot be in the future";
      }
      if (form.nomineeMobile.trim() && !NOMINEE_MOBILE_PATTERN.test(form.nomineeMobile.trim())) {
        errs.nomineeMobile = "Must be a valid 10-digit mobile number";
      }
    }

    const rowErrs: Record<number, NomineeRowErrors> = {};
    let listError: string | null = null;
    if (extraNominees.length > 0) {
      if (!hasNomineeDetails) errs.nomineeName = tNominee("firstRequired");
      if (!form.nomineeShare.trim()) errs.nomineeShare = tNominee("shareRequired");
      for (const row of extraNominees) {
        const rowErr: NomineeRowErrors = {};
        if (!row.name.trim()) rowErr.name = tNominee("nameRequired");
        if (!row.relationCd) rowErr.relationCd = tNominee("relationRequired");
        if (row.dob && row.dob > today) rowErr.dob = tNominee("dobFuture");
        if (row.mobile && !NOMINEE_MOBILE_PATTERN.test(row.mobile)) rowErr.mobile = tNominee("mobileInvalid");
        if (!row.share.trim()) rowErr.share = tNominee("shareRequired");
        if (Object.keys(rowErr).length > 0) rowErrs[row.key] = rowErr;
      }
      if (Object.keys(errs).length === 0 && Object.keys(rowErrs).length === 0) {
        const issue = nomineeListIssue(buildNominees(), today);
        if (issue === "shareTotal") {
          listError = tNominee("shareTotal", { total: nomineeShareTotal });
        } else if (issue) {
          listError = tNominee(`issues.${issue}`, { max: MEMBER_NOMINEE_MAX });
        }
      }
    }
    setNomineeErrors(rowErrs);
    setNomineeListError(listError);

    // 8. Financial limits
    if (form.monthlyIncome.trim()) {
      const inc = Number(form.monthlyIncome);
      if (isNaN(inc) || inc < 0 || inc > 999999.99) {
        errs.monthlyIncome = "Income must be between 0 and 999,999.99";
      }
    }
    if (form.monthlyExpense.trim()) {
      const exp = Number(form.monthlyExpense);
      if (isNaN(exp) || exp < 0 || exp > 999999.99) {
        errs.monthlyExpense = "Expense must be between 0 and 999,999.99";
      }
    }
    if (!editing && form.admFees.trim()) {
      const fees = Number(form.admFees);
      if (!/^\d+(\.\d{1,2})?$/.test(form.admFees.trim()) || isNaN(fees) || fees < 0 || fees > 9999.99) {
        errs.admFees = "Admission fees must be between 0 and 9,999.99";
      }
    }
    if (!editing && feeDefault == null && !form.admFees.trim()) errs.admFees = tFee("optionsRequired");
    const effectiveFee = form.admFees.trim() ? Number(form.admFees) : !editing ? (feeDefault ?? 0) : 0;
    if (!editing && effectiveFee > 0 && !paymentOptions.some((option) => [1, 3].includes(option.optCode) && String(option.optCode) === form.admFeePayModeCd)) errs.admFeePayModeCd = tFee("modeRequired");

    setFieldErrors(errs);
    return Object.keys(errs).length === 0 && Object.keys(rowErrs).length === 0 && !listError;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    const payload: MemberSaveInput = {
      ...(editing ? { memberId: editing.memberId } : {}),
      memberName: form.memberName.trim(),
      genderCd: Number(form.genderCd),
      dateOfBirth: form.dateOfBirth,
      mobileNo: form.mobileNo.trim(),
      branchId: Number(form.branchId),
      refCode: form.refCode.trim() || null,
      fatherName: form.fatherName.trim() || null,
      motherName: form.motherName.trim() || null,
      spouseName: form.spouseName.trim() || null,
      maritalStatusCd: form.maritalStatusCd ? Number(form.maritalStatusCd) : null,
      religionCd: form.religionCd ? Number(form.religionCd) : null,
      casteCd: form.casteCd ? Number(form.casteCd) : null,
      alternateMobileNo: form.alternateMobileNo.trim() || null,
      emailId: form.emailId.trim().toLowerCase() || null,
      panNo: form.panNo.trim().toUpperCase() || null,
      centerId: form.centerId ? Number(form.centerId) : null,
      joiningDate: form.joiningDate || null,
      occupationDetails: form.occupationDetails.trim() || null,
      monthlyIncome: form.monthlyIncome.trim() ? Number(form.monthlyIncome) : null,
      monthlyExpense: form.monthlyExpense.trim() ? Number(form.monthlyExpense) : null,
      bankName: form.bankName.trim() || null,
      bankBranch: form.bankBranch.trim() || null,
      bankAccountNo: form.bankAccountNo.trim() || null,
      ifscCode: form.ifscCode.trim().toUpperCase() || null,
      nomineeName: form.nomineeName.trim() || null,
      nomineeRelation: form.nomineeRelation.trim() || null,
      nomineeDob: form.nomineeDob || null,
      nomineeMobile: form.nomineeMobile.trim() || null,
      ...((photoFile || signatureFile) && editing && editing.nominees.length === 0 && buildNominees().length === 0
        ? {} : { nominees: buildNominees() }),
      foId: form.foId ? Number(form.foId) : null,
      ...(photoFile ? { photo: photoFile } : photoRemoved ? { photoPath: null } : {}),
      ...(signatureFile ? { signature: signatureFile } : signatureRemoved ? { signaturePath: null } : {}),
      ...(!editing ? { admFees: form.admFees.trim() ? Number(form.admFees) : null } : {}),
      ...(!editing && (form.admFees.trim() ? Number(form.admFees) : (feeDefault ?? 0)) > 0 && form.admFeePayModeCd ? { admFeePayModeCd: Number(form.admFeePayModeCd) } : {}),
      remarks: form.remarks.trim() || null,
      ...(!editing ? { statusCd: form.statusCd === "2" ? 2 : 1 } : {}),
    };

    await onSubmit(payload);
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        confirmOnSave={false}
        title={editing ? t("editNamed", { name: editing.memberName }) : t("register")}
        subtitle={
          editing
            ? t("editSubtitle", { ref: editing.refCode || editing.memberCode })
            : t("registerSubtitle")
        }
        size="xl"
        footer={
          <div className="flex w-full items-center justify-between">
            <span className="text-xs text-muted">
              <span className="text-rose-500">*</span> {t("required")}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                onClick={onClose}
                disabled={submitting}
              >
                {t("cancel")}
              </Button>
              <Button
                variant="primary"
                icon={Save}
                type="submit"
                form="member-registration-form"
                loading={submitting}
              >
                {editing ? t("saveChanges") : t("saveMember")}
              </Button>
            </div>
          </div>
        }
      >
        <form id="member-registration-form" autoComplete="off" onSubmit={handleSubmit} className="space-y-6">
          <RequiredKycSettings open={open} />
          {/* Section 1: Basic & Demographic Details */}
          <section className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-4">
            <div className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wider text-slate-800 uppercase">
              <User className="h-4 w-4 text-brand" />
              1. {t("basicDetails")}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <MemberImageInput key={`photo-${editing?.memberId ?? "new"}`} kind="photo" memberId={editing?.memberId} label={t("photoUpload")} file={photoFile} existing={photoRemoved ? null : editing?.photoUrl}
                busy={submitting} onChange={(file) => { setPhotoFile(file); setPhotoRemoved(false); }}
                onRemove={() => { setPhotoFile(null); setPhotoRemoved(true); }} />
              <MemberImageInput key={`signature-${editing?.memberId ?? "new"}`} kind="signature" memberId={editing?.memberId} label={t("signatureUpload")} file={signatureFile} existing={signatureRemoved ? null : editing?.signatureUrl}
                busy={submitting} onChange={(file) => { setSignatureFile(file); setSignatureRemoved(false); }}
                onRemove={() => { setSignatureFile(null); setSignatureRemoved(true); }} />
              {/* Member Name */}
              <div className="lg:col-span-2">
                <TextField
                  label={t("fullName")}
                  required
                  value={form.memberName}
                  onChange={(val) => updateField("memberName", val)}
                  error={fieldErrors.memberName}
                  placeholder="e.g. Rina Das"
                />
              </div>

              {/* Ref Code (Display ID) */}
              <div>
                <TextField
                  label={t("refCode")}
                  value={form.refCode}
                  maxLength={REF_CODE_MAX_LENGTH}
                  onChange={(val) => updateField("refCode", val)}
                  error={fieldErrors.refCode}
                  placeholder="123456"
                  hint="Optional. Must be unique."
                />
              </div>

              {/* Gender */}
              <div>
                <SelectField
                  label={t("gender")}
                  required
                  value={form.genderCd}
                  onChange={(val) => updateField("genderCd", val)}
                  error={fieldErrors.genderCd}
                  options={genderSelectOptions}
                  placeholder={t("selectGender")}
                />
              </div>

              {/* Date of Birth */}
              <div>
                <DateField
                  label={t("dob")}
                  required
                  value={form.dateOfBirth}
                  max={today}
                  onChange={(val) => updateField("dateOfBirth", val)}
                  error={fieldErrors.dateOfBirth}
                  hint={
                    calculatedAge != null
                      ? `Calculated Age: ${calculatedAge} years`
                      : "Member must be 18–100 years"
                  }
                />
              </div>

              {/* Status on Add */}
              {!editing ? (
                <div>
                  <SelectField
                    label={t("initialStatus")}
                    value={form.statusCd}
                    searchable={false}
                    onChange={(val) => updateField("statusCd", val as "1" | "2")}
                    options={[
                      { value: "1", label: t("active") },
                      { value: "2", label: t("inactive") },
                    ]}
                  />
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Current Status
                  </label>
                  <div className="h-9 flex items-center px-3 rounded-md bg-slate-100 text-xs font-medium text-slate-700">
                    {editing.statusDesc || "Active"} (Managed via Status Action)
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Section 2: Family & Social Background */}
          <section className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-4">
            <div className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wider text-slate-800 uppercase">
              <Users className="h-4 w-4 text-brand" />
              2. {t("familyDetails")}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {/* Father Name */}
              <TextField
                label={t("fatherName")}
                value={form.fatherName}
                onChange={(val) => updateField("fatherName", val)}
                error={fieldErrors.fatherName}
                placeholder="Father's full name"
              />

              {/* Mother Name */}
              <TextField
                label={t("motherName")}
                value={form.motherName}
                onChange={(val) => updateField("motherName", val)}
                error={fieldErrors.motherName}
                placeholder="Mother's full name"
              />

              {/* Spouse Name */}
              <TextField
                label={t("spouseName")}
                value={form.spouseName}
                onChange={(val) => updateField("spouseName", val)}
                error={fieldErrors.spouseName}
                placeholder="Spouse full name (if married)"
              />

              {/* Marital Status */}
              <SelectField
                label={t("maritalStatus")}
                value={form.maritalStatusCd}
                onChange={(val) => updateField("maritalStatusCd", val)}
                options={maritalSelectOptions}
                placeholder={t("selectMarital")}
              />

              {/* Religion */}
              <SelectField
                label={t("religion")}
                value={form.religionCd}
                onChange={(val) => updateField("religionCd", val)}
                options={religionSelectOptions}
                placeholder={t("selectReligion")}
              />

              {/* Caste */}
              <SelectField
                label={t("caste")}
                value={form.casteCd}
                onChange={(val) => updateField("casteCd", val)}
                options={casteSelectOptions}
                placeholder={t("selectCaste")}
              />
            </div>
          </section>

          {/* Section 3: Contact & KYC Identification */}
          <section className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-4">
            <div className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wider text-slate-800 uppercase">
              <Phone className="h-4 w-4 text-brand" />
              3. {t("contactDetails")}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {/* Mobile Number */}
              <div>
                <TextField
                  label={t("primaryMobile")}
                  required
                  value={form.mobileNo}
                  onChange={(val) => updateField("mobileNo", val.replace(/\D/g, "").slice(0, 10))}
                  error={fieldErrors.mobileNo}
                  placeholder="10 digits (6-9)"
                  hint="Starts with 6, 7, 8, 9"
                />
              </div>

              {/* Alternate Mobile */}
              <div>
                <TextField
                  label={t("alternateMobile")}
                  value={form.alternateMobileNo}
                  onChange={(val) => updateField("alternateMobileNo", val.replace(/\D/g, "").slice(0, 10))}
                  error={fieldErrors.alternateMobileNo}
                  placeholder="10 digits (optional)"
                />
              </div>

              {/* PAN Number */}
              <div>
                <TextField
                  label={t("pan")}
                  value={form.panNo}
                  onChange={(val) => updateField("panNo", val.toUpperCase().trim())}
                  error={fieldErrors.panNo}
                  placeholder="ABCDE1234F"
                  hint="Unique 10-char PAN"
                />
              </div>

              {/* Email ID */}
              <div>
                <TextField
                  label={t("email")}
                  value={form.emailId}
                  onChange={(val) => updateField("emailId", val.toLowerCase().trim())}
                  error={fieldErrors.emailId}
                  placeholder="member@example.com"
                />
              </div>
            </div>
          </section>

          {/* Section 4: Branch & Location */}
          <section className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-4">
            <div className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wider text-slate-800 uppercase">
              <Building2 className="h-4 w-4 text-brand" />
              4. {t("branchAssignment")}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {/* Branch */}
              <div>
                <SelectField
                  label={t("branch")}
                  required
                  value={form.branchId}
                  disabled={isBranchBound}
                  onChange={(val) => updateField("branchId", val)}
                  error={fieldErrors.branchId}
                  options={branchOptions}
                  placeholder={t("selectBranch")}
                />
              </div>

              {/* Center */}
              <div>
                <SelectField
                  label={t("center")}
                  value={form.centerId}
                  disabled={!form.branchId}
                  onChange={(val) => updateField("centerId", val)}
                  error={fieldErrors.centerId}
                  options={centerOptions}
                  placeholder={t("selectCenter")}
                />
              </div>

              {/* Field Officer */}
              <div>
                <SelectField
                  label={t("fieldOfficer")}
                  value={form.foId}
                  disabled={!form.branchId}
                  onChange={(val) => updateField("foId", val)}
                  error={fieldErrors.foId}
                  options={staffOptions}
                  placeholder={t("selectOfficer")}
                />
              </div>

              {/* Joining Date */}
              <div>
                <DateField
                  label={t("joiningDate")}
                  value={form.joiningDate}
                  max={today}
                  onChange={(val) => updateField("joiningDate", val)}
                  error={fieldErrors.joiningDate}
                  placeholder={t("selectDate")}
                  hint="Cannot be in the future"
                />
              </div>
            </div>
          </section>

          {/* Section 5: Financial & Banking Information */}
          <section className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-4">
            <div className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wider text-slate-800 uppercase">
              <Briefcase className="h-4 w-4 text-brand" />
              5. {t("financialDetails")}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {/* Occupation */}
              <div className="lg:col-span-2">
                <TextField
                  label={t("occupation")}
                  value={form.occupationDetails}
                  onChange={(val) => updateField("occupationDetails", val)}
                  error={fieldErrors.occupationDetails}
                  placeholder="e.g. Tailoring, Dairy farming, Grocery shop"
                />
              </div>

              {/* Monthly Income */}
              <div>
                <TextField
                  label={t("income")}
                  type="number"
                  value={form.monthlyIncome}
                  onChange={(val) => updateField("monthlyIncome", val)}
                  error={fieldErrors.monthlyIncome}
                  placeholder="0.00"
                />
              </div>

              {/* Monthly Expense */}
              <div>
                <TextField
                  label={t("expense")}
                  type="number"
                  value={form.monthlyExpense}
                  onChange={(val) => updateField("monthlyExpense", val)}
                  error={fieldErrors.monthlyExpense}
                  placeholder="0.00"
                />
              </div>

              {/* Bank Name */}
              <div>
                <TextField
                  label={t("bankName")}
                  value={form.bankName}
                  onChange={(val) => updateField("bankName", val)}
                  placeholder="e.g. State Bank of India"
                />
              </div>

              {/* Bank Branch */}
              <div>
                <TextField
                  label={t("bankBranch")}
                  value={form.bankBranch}
                  onChange={(val) => updateField("bankBranch", val)}
                  placeholder="e.g. Salt Lake Branch"
                />
              </div>

              {/* Bank Account No */}
              <div>
                <TextField
                  label={t("accountNumber")}
                  value={form.bankAccountNo}
                  onChange={(val) => updateField("bankAccountNo", val.replace(/\D/g, "").slice(0, 20))}
                  error={fieldErrors.bankAccountNo}
                  placeholder="6–20 digits"
                  hint="Required with IFSC"
                />
              </div>

              {/* IFSC Code */}
              <div>
                <TextField
                  label={t("ifsc")}
                  value={form.ifscCode}
                  onChange={(val) => updateField("ifscCode", val.toUpperCase().trim())}
                  error={fieldErrors.ifscCode}
                  placeholder="SBIN0001234"
                  hint="11 chars (AAAA0XXXXXX)"
                />
              </div>

              {/* Admission Fees */}
              {!editing ? <div>
                <TextField
                  label={t("admissionFees")}
                  type="number"
                  value={form.admFees}
                  onChange={(val) => { feeTouchedRef.current = true; updateField("admFees", val); }}
                  error={fieldErrors.admFees}
                  placeholder="0.00"
                />
              </div> : null}
              {!editing && (form.admFees.trim() ? Number(form.admFees) : (feeDefault ?? 0)) > 0 ? <SelectField
                label={t("paymentMode")}
                value={form.admFeePayModeCd}
                onChange={(value) => updateField("admFeePayModeCd", value)}
                error={fieldErrors.admFeePayModeCd}
                options={[
                  ...(!paymentOptions.some((option) => [1, 3].includes(option.optCode) && String(option.optCode) === form.admFeePayModeCd) && form.admFeePayModeCd ? [{ value: form.admFeePayModeCd, label: paymentOptions.find((option) => String(option.optCode) === form.admFeePayModeCd)?.optDescription ?? form.admFeePayModeCd, disabled: true }] : []),
                  ...paymentOptions.filter((option) => [1, 3].includes(option.optCode)).map((option) => ({ value: String(option.optCode), label: option.optDescription })),
                ]}
                placeholder={tFee("selectMode")}
                disabled={!paymentOptions.some((option) => [1, 3].includes(option.optCode))}
              /> : null}
              {!editing && feeError && (!form.admFees.trim() || Number(form.admFees) > 0) ? <div role="alert" className="col-span-full text-sm text-danger">{feeError} <Button type="button" size="sm" variant="secondary" onClick={() => setFeeRefresh((value) => value + 1)}>{tFee("retry")}</Button></div> : null}
            </div>
          </section>

          {/* Section 6: Nominee & Other */}
          <section className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-slate-800 uppercase">
                <FileText className="h-4 w-4 text-brand" />
                6. Nominee & Additional Remarks
                {nomineeCount > 0 && (
                  <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold tracking-normal text-brand normal-case">
                    {tNominee("count", { count: nomineeCount, max: MEMBER_NOMINEE_MAX })}
                  </span>
                )}
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={Plus}
                onClick={addNominee}
                disabled={!canAddNominee || submitting}
                tooltip={canAddNominee ? undefined : tNominee("maxReached", { max: MEMBER_NOMINEE_MAX })}
              >
                {tNominee("add")}
              </Button>
            </div>

            <div className={showShares ? "rounded-lg border border-slate-200 bg-white p-3" : undefined}>
            {showShares && (
              <div className="mb-2 flex min-h-8 items-center">
                <p className="text-xs font-semibold text-slate-600">
                  {tNominee("title", { number: 1 })}
                </p>
              </div>
            )}
            <div
              className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${showShares ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}
            >
              {/* Nominee Name */}
              <div>
                <TextField
                  label={tNominee("name")}
                  value={form.nomineeName}
                  onChange={(val) => updateField("nomineeName", val)}
                  error={fieldErrors.nomineeName}
                  placeholder={tNominee("namePlaceholder")}
                  maxLength={150}
                  required={showShares}
                />
              </div>

              {/* Nominee Relationship */}
              <div>
                <SelectField
                  label={tNominee("relation")}
                  value={form.nomineeRelation}
                  searchable={false}
                  placeholder={tNominee("relationPlaceholder")}
                  onChange={(val) => updateField("nomineeRelation", val)}
                  error={fieldErrors.nomineeRelation}
                  options={relationSelectOptions}
                  required={showShares}
                />
              </div>

              {/* Nominee DOB */}
              <div>
                <DateField
                  label={tNominee("dob")}
                  value={form.nomineeDob}
                  max={today}
                  onChange={(val) => updateField("nomineeDob", val)}
                  error={fieldErrors.nomineeDob}
                />
              </div>

              {/* Nominee Mobile */}
              <div>
                <TextField
                  label={tNominee("mobile")}
                  value={form.nomineeMobile}
                  onChange={(val) => updateField("nomineeMobile", val.replace(/\D/g, "").slice(0, 10))}
                  error={fieldErrors.nomineeMobile}
                  placeholder={tNominee("mobilePlaceholder")}
                  inputMode="numeric"
                />
              </div>

              {showShares && (
                <div>
                  <TextField
                    label={tNominee("share")}
                    value={form.nomineeShare}
                    onChange={(val) => updateField("nomineeShare", shareInput(val))}
                    error={fieldErrors.nomineeShare}
                    placeholder={tNominee("sharePlaceholder")}
                    inputMode="decimal"
                    required
                  />
                </div>
              )}
            </div>
            </div>

            {extraNominees.map((row, index) => {
              const rowErr = nomineeErrors[row.key] ?? {};
              return (
                <div
                  key={row.key}
                  className="mt-4 rounded-lg border border-slate-200 bg-white p-3"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-600">
                      {tNominee("title", { number: index + 2 })}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="danger"
                      icon={Trash2}
                      onClick={() => removeNominee(row.key)}
                      disabled={submitting}
                      tooltip={tNominee("remove", { number: index + 2 })}
                      aria-label={tNominee("remove", { number: index + 2 })}
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                    <TextField
                      label={tNominee("name")}
                      value={row.name}
                      onChange={(val) => updateNominee(row.key, "name", val)}
                      error={rowErr.name}
                      placeholder={tNominee("namePlaceholder")}
                      maxLength={150}
                      required
                    />
                    <SelectField
                      label={tNominee("relation")}
                      value={row.relationCd}
                      searchable={false}
                      placeholder={tNominee("relationPlaceholder")}
                      onChange={(val) => updateNominee(row.key, "relationCd", val)}
                      error={rowErr.relationCd}
                      options={relationSelectOptions}
                      required
                    />
                    <DateField
                      label={tNominee("dob")}
                      value={row.dob}
                      max={today}
                      onChange={(val) => updateNominee(row.key, "dob", val)}
                      error={rowErr.dob}
                    />
                    <TextField
                      label={tNominee("mobile")}
                      value={row.mobile}
                      onChange={(val) => updateNominee(row.key, "mobile", val.replace(/\D/g, "").slice(0, 10))}
                      error={rowErr.mobile}
                      placeholder={tNominee("mobilePlaceholder")}
                      inputMode="numeric"
                    />
                    <TextField
                      label={tNominee("share")}
                      value={row.share}
                      onChange={(val) => updateNominee(row.key, "share", shareInput(val))}
                      error={rowErr.share}
                      placeholder={tNominee("sharePlaceholder")}
                      inputMode="decimal"
                      required
                    />
                  </div>
                </div>
              );
            })}

            {showShares && (
              <p
                className={`mt-3 text-xs ${nomineeListError ? "font-medium text-rose-600" : "text-slate-500"}`}
                role={nomineeListError ? "alert" : undefined}
                data-form-error={nomineeListError ? "true" : undefined}
                tabIndex={nomineeListError ? -1 : undefined}
              >
                {nomineeListError ?? tNominee("shareHint", { total: nomineeShareTotal })}
              </p>
            )}

            <div className="mt-4 grid grid-cols-1 gap-4">

              {/* Remarks */}
              <div className="sm:col-span-2 lg:col-span-4">
                <TextAreaField
                  label={t("remarks")}
                  value={form.remarks}
                  onChange={(val) => updateField("remarks", val)}
                  placeholder="Any additional notes or observations..."
                  rows={2}
                />
              </div>
            </div>
          </section>
        </form>
      </Modal>
    </>
  );
}
