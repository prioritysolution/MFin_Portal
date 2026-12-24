import { withRequestSessionCache } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import {
  changeMemberStatus,
  listMembers,
  saveMember,
} from "@/features/onboarding/member-registration/services/member.service";
import {
  MEMBER_NOMINEE_MAX,
  nomineeListIssue,
  refCodeError,
  type NomineeListIssue,
} from "@/features/onboarding/member-registration/member.constants";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { hasApiCapability } from "@/lib/api/server-capabilities";
import { ApiError } from "@/lib/api/errors";
import type {
  MemberListQuery,
  MemberNomineeInput,
  MemberSaveInput,
  MemberStatus,
} from "@/features/onboarding/member-registration/types/member.types";

function optionalNumber(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

const NOMINEE_ISSUE_MESSAGES: Record<NomineeListIssue, string> = {
  max: `A member can have at most ${MEMBER_NOMINEE_MAX} nominees`,
  invalid: "One or more nominee details are invalid",
  duplicate: "The same nominee is added more than once",
  shareRequired: "Enter a share percentage for every nominee",
  shareTotal: "Nominee shares must total 100%",
};

function optionalText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** `undefined` when the client did not send a list, so older callers keep the single-nominee fields. */
function parseNominees(value: unknown): MemberNomineeInput[] | undefined | "invalid" {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) return "invalid";
  const result: MemberNomineeInput[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return "invalid";
    const row = item as Record<string, unknown>;
    const share = row.sharePercent ?? row.share_percent;
    result.push({
      name: optionalText(row.name ?? row.nominee_name) ?? "",
      relationCd: Number(row.relationCd ?? row.nominee_rel_cd),
      dob: optionalText(row.dob ?? row.nominee_dob),
      mobile: optionalText(row.mobile ?? row.nominee_mobile),
      sharePercent: share === null || share === undefined || share === "" ? null : Number(share),
    });
  }
  return result;
}

export async function GET(request: Request) {
  return withRequestSessionCache(async () => {
  try {
    const user = await requireSessionUser();
    const params = new URL(request.url).searchParams;
    const requestedBranch = optionalNumber(params.get("branch_id"));
    const exactCode = params.get("exact_code")?.trim() || undefined;
    if (exactCode && exactCode.length > 150) throw new ApiError({ message: "Exact code is too long", status: 422, code: "VALIDATION" });
    const exactLookupSupported = Boolean(exactCode && hasApiCapability(user, "exact_member_lookup"));
    const query: MemberListQuery = {
      page: optionalNumber(params.get("page")),
      perPage: optionalNumber(params.get("per_page")),
      memberId: optionalNumber(params.get("member_id")),
      keyword: exactCode && !exactLookupSupported ? exactCode : (params.get("keyword") ?? params.get("search"))?.trim() || undefined,
      exactCode: exactLookupSupported ? exactCode : undefined,
      branchId: resolveBranchFilter(user, requestedBranch),
      centerId: optionalNumber(params.get("center_id")),
      groupId: optionalNumber(params.get("group_id")),
      unassigned: params.get("unassigned") === "1" || params.get("unassigned") === "true" ? true : undefined,
      foId: optionalNumber(params.get("fo_id")),
      genderCd: optionalNumber(params.get("gender_cd")),
      statusCd: optionalNumber(params.get("status_cd")) as MemberStatus | undefined,
    };
    const result = await listMembers(query, request.signal);
    return NextResponse.json({
      success: true,
      message: "Members retrieved successfully",
      data: { ...result, ...(exactCode ? { exactLookupSupported } : {}) },
      meta: result.meta,
    });
  } catch (error) {
    return toBffErrorResponse(error);
  }

  });
}

export async function POST(request: Request) {
  return withRequestSessionCache(async () => {
  try {
    const user = await requireSessionUser();
    const multipart = request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data");
    const form = multipart ? await request.formData() : null;
    const body = (form ? JSON.parse(String(form.get("payload") ?? "null")) : await request.json()) as Record<string, unknown> & {
      action?: "status" | "save";
    };
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid member request" });
    for (const kind of ["photo", "signature"] as const) {
      const file = form?.get(kind);
      if (file == null) continue;
      if (!(file instanceof File) || !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size <= 0 || file.size > 5 * 1024 * 1024) {
        throw new ApiError({ status: 422, code: "VALIDATION", message: "Use a JPEG, PNG, or WebP image up to 5 MiB", details: { [kind]: ["Use a JPEG, PNG, or WebP image up to 5 MiB"] } });
      }
      body[kind] = file;
    }

    if (body.action === "status") {
      const memberId = Number(body.member_id ?? body.memberId);
      const statusCd = Number(body.status_cd ?? body.statusCd) as MemberStatus;
      if (!Number.isFinite(memberId) || ![1, 2, 3, 4, 5].includes(statusCd)) {
        return NextResponse.json({ success: false, message: "Invalid member status request" }, { status: 422 });
      }
      const result = await changeMemberStatus(memberId, statusCd);
      return NextResponse.json({ success: true, message: "Member status updated successfully", data: result });
    }

    const input: Record<string, unknown> = { ...body };
    delete input.action;

    // Normalize field aliases
    const memberId = optionalNumber(String(input.member_id ?? input.memberId ?? input.Member_Id ?? ""));
    const memberName = String(input.member_name ?? input.memberName ?? input.Member_Name ?? "").trim();
    const genderCd = Number(input.gender_cd ?? input.genderCd ?? input.Gender_Cd);
    const dateOfBirth = String(input.date_of_birth ?? input.dateOfBirth ?? input.Date_Of_Birth ?? "").trim();
    const mobileNo = String(input.mobile_no ?? input.mobileNo ?? input.Mobile_No ?? "").trim();
    let branchId = optionalNumber(String(input.branch_id ?? input.branchId ?? input.Branch_Id ?? ""));
    const refCode = String(input.ref_code ?? input.refCode ?? input.Ref_Code ?? "").trim();

    const refCodeMessage = refCodeError(refCode);
    if (refCodeMessage) {
      return NextResponse.json(
        { success: false, message: refCodeMessage, errors: { ref_code: [refCodeMessage] } },
        { status: 422 },
      );
    }

    const nominees = parseNominees(input.nominees);
    const nomineeIssue =
      nominees === "invalid"
        ? "invalid"
        : nominees
          ? nomineeListIssue(nominees, new Date().toISOString().slice(0, 10))
          : null;
    if (nomineeIssue) {
      const message = NOMINEE_ISSUE_MESSAGES[nomineeIssue];
      return NextResponse.json(
        { success: false, message, errors: { nominees: [message] } },
        { status: 422 },
      );
    }

    if (!user.isHead && !user.isAdmin) {
      branchId = resolveBranchFilter(user, branchId);
    }

    const savePayload: MemberSaveInput = {
      ...(input.photo instanceof File ? { photo: input.photo } : {}),
      ...(input.signature instanceof File ? { signature: input.signature } : {}),
      ...(memberId ? { memberId } : {}),
      memberName,
      genderCd,
      dateOfBirth,
      mobileNo,
      branchId: branchId ?? 0,
      ...(Object.hasOwn(input, "ref_code") || Object.hasOwn(input, "refCode") || Object.hasOwn(input, "Ref_Code") ? { refCode: refCode || null } : {}),
      fatherName: (input.father_name ?? input.fatherName ?? input.Father_Name ?? null) as string | null,
      motherName: (input.mother_name ?? input.motherName ?? input.Mother_Name ?? null) as string | null,
      spouseName: (input.spouse_name ?? input.spouseName ?? input.Spouse_Name ?? null) as string | null,
      maritalStatusCd: optionalNumber(String(input.marital_status_cd ?? input.maritalStatusCd ?? input.Marital_Status_Cd ?? "")),
      religionCd: optionalNumber(String(input.religion_cd ?? input.religionCd ?? input.Religion_Cd ?? "")),
      casteCd: optionalNumber(String(input.caste_cd ?? input.casteCd ?? input.Caste_Cd ?? "")),
      alternateMobileNo: (input.alternate_mobile_no ?? input.alternateMobileNo ?? input.Alternate_Mobile_No ?? null) as string | null,
      emailId: (input.email_id ?? input.emailId ?? input.Email_Id ?? null) as string | null,
      panNo: (input.pan_no ?? input.panNo ?? input.Pan_No ?? null) as string | null,
      centerId: optionalNumber(String(input.center_id ?? input.centerId ?? input.Center_Id ?? "")),
      joiningDate: (input.joining_date ?? input.joiningDate ?? input.Joining_Date ?? null) as string | null,
      occupationDetails: (input.occupation_details ?? input.occupationDetails ?? input.Occupation_Details ?? null) as string | null,
      monthlyIncome: optionalNumber(String(input.monthly_income ?? input.monthlyIncome ?? input.Monthly_Income ?? "")),
      monthlyExpense: optionalNumber(String(input.monthly_expense ?? input.monthlyExpense ?? input.Monthly_Expense ?? "")),
      bankName: (input.bank_name ?? input.bankName ?? input.Bank_Name ?? null) as string | null,
      bankBranch: (input.bank_branch ?? input.bankBranch ?? input.Bank_Branch ?? null) as string | null,
      bankAccountNo: (input.bank_account_no ?? input.bankAccountNo ?? input.Bank_Account_No ?? null) as string | null,
      ifscCode: (input.ifsc_code ?? input.ifscCode ?? input.Ifsc_Code ?? null) as string | null,
      nomineeName: (input.nominee_name ?? input.nomineeName ?? input.Nominee_Name ?? null) as string | null,
      nomineeRelation: (input.nominee_relation ?? input.nomineeRelation ?? input.Nominee_Relation ?? null) as string | null,
      nomineeDob: (input.nominee_dob ?? input.nomineeDob ?? input.Nominee_Dob ?? null) as string | null,
      nomineeMobile: (input.nominee_mobile ?? input.nomineeMobile ?? input.Nominee_Mobile ?? null) as string | null,
      ...(nominees && nominees !== "invalid" ? { nominees } : {}),
      photoPath: (input.photo_path ?? input.photoPath ?? input.Photo_Path ?? null) as string | null,
      signaturePath: (input.signature_path ?? input.signaturePath ?? input.Signature_Path ?? null) as string | null,
      foId: optionalNumber(String(input.fo_id ?? input.foId ?? input.Fo_Id ?? "")),
      admFees: optionalNumber(String(input.adm_fees ?? input.admFees ?? input.Adm_Fees ?? "")),
      admFeePayModeCd: optionalNumber(String(input.adm_fee_pay_mode_cd ?? input.admFeePayModeCd ?? "")),
      remarks: (input.remarks ?? input.Remarks ?? null) as string | null,
      statusCd: optionalNumber(String(input.status_cd ?? input.statusCd ?? input.Status_Cd ?? "")) as 1 | 2 | undefined,
      isActive: typeof input.is_active === "boolean" ? input.is_active : typeof input.isActive === "boolean" ? input.isActive : undefined,
    };

    if (memberId) {
      const aliases: Record<string, string[]> = {
        fatherName: ["father_name", "fatherName", "Father_Name"], motherName: ["mother_name", "motherName", "Mother_Name"],
        spouseName: ["spouse_name", "spouseName", "Spouse_Name"], maritalStatusCd: ["marital_status_cd", "maritalStatusCd", "Marital_Status_Cd"],
        religionCd: ["religion_cd", "religionCd", "Religion_Cd"], casteCd: ["caste_cd", "casteCd", "Caste_Cd"],
        alternateMobileNo: ["alternate_mobile_no", "alternateMobileNo", "Alternate_Mobile_No"], emailId: ["email_id", "emailId", "Email_Id"],
        panNo: ["pan_no", "panNo", "Pan_No"], centerId: ["center_id", "centerId", "Center_Id"],
        joiningDate: ["joining_date", "joiningDate", "Joining_Date"], occupationDetails: ["occupation_details", "occupationDetails", "Occupation_Details"],
        monthlyIncome: ["monthly_income", "monthlyIncome", "Monthly_Income"], monthlyExpense: ["monthly_expense", "monthlyExpense", "Monthly_Expense"],
        bankName: ["bank_name", "bankName", "Bank_Name"], bankBranch: ["bank_branch", "bankBranch", "Bank_Branch"],
        bankAccountNo: ["bank_account_no", "bankAccountNo", "Bank_Account_No"], ifscCode: ["ifsc_code", "ifscCode", "Ifsc_Code"],
        nomineeName: ["nominee_name", "nomineeName", "Nominee_Name"], nomineeRelation: ["nominee_relation", "nomineeRelation", "Nominee_Relation"],
        nomineeDob: ["nominee_dob", "nomineeDob", "Nominee_Dob"], nomineeMobile: ["nominee_mobile", "nomineeMobile", "Nominee_Mobile"],
        photoPath: ["photo_path", "photoPath", "Photo_Path"], signaturePath: ["signature_path", "signaturePath", "Signature_Path"],
        foId: ["fo_id", "foId", "Fo_Id"], admFees: ["adm_fees", "admFees", "Adm_Fees"], remarks: ["remarks", "Remarks"],
      };
      const optional = savePayload as unknown as Record<string, unknown>;
      for (const [field, keys] of Object.entries(aliases)) {
        const present = keys.find((key) => Object.hasOwn(input, key));
        if (!present) delete optional[field];
        else if (input[present] === null) optional[field] = null;
      }
    }

    const result = await saveMember(savePayload);
    return NextResponse.json({ success: true, message: "Member saved successfully", data: result });
  } catch (error) {
    return toBffErrorResponse(error);
  }

  });
}
