import { z } from "zod";
import { apiDateToIso } from "@/lib/date-format";
import type { AuthUserDto, BusinessDayStatus, LoginDataDto } from "@/features/auth/types/auth";

function pickField(raw: Record<string, unknown>, camel: string, snake: string): unknown {
  if (camel in raw) return raw[camel];
  if (snake in raw) return raw[snake];
  return undefined;
}

const roleSchema = z.object({
  roleId: z.number().int().positive(),
  roleName: z.string(),
  isAdmin: z.boolean().optional(),
});

const normalizedAuthUserSchema = z.object({
  userId: z.number().int().positive(),
  orgId: z.number().int().positive(),
  branchId: z.number().int().positive().nullable(),
  userName: z.string().min(1),
  staffId: z.number().int().positive().nullable().optional(),
  fullName: z.string().nullable().optional(),
  shortName: z.string().nullable().optional(),
  employeeCode: z.string().nullable().optional(),
  employeeRefCode: z.string().nullable().optional(),
  designationId: z.number().int().positive().nullable().optional(),
  designationName: z.string().nullable().optional(),
  mobile: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  joinDate: z.string().nullable().optional(),
  isFieldStaff: z.boolean(),
  userPhone: z.string().nullable().optional(),
  isActive: z.boolean(),
  orgDisplayName: z.string().nullable().optional(),
  legalName: z.string().nullable().optional(),
  branchCode: z.string().nullable(),
  branchName: z.string().nullable(),
  isHead: z.boolean(),
  roleId: z.number().int().positive().nullable().optional(),
  roleName: z.string().nullable().optional(),
  isAdmin: z.boolean(),
  roles: z.array(roleSchema).nullable().optional(),
});

function normalizeRoleRaw(role: unknown): unknown {
  if (!role || typeof role !== "object" || Array.isArray(role)) return role;
  const row = role as Record<string, unknown>;
  return {
    roleId: pickField(row, "roleId", "role_id"),
    roleName: pickField(row, "roleName", "role_name"),
    isAdmin: pickField(row, "isAdmin", "is_admin"),
  };
}

function normalizeUserRaw(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const row = raw as Record<string, unknown>;
  const isActiveRaw = pickField(row, "isActive", "is_active");
  const isFieldStaffRaw = pickField(row, "isFieldStaff", "is_field_staff");
  const isAdminRaw = pickField(row, "isAdmin", "is_admin");
  const rolesRaw = row.roles;

  return {
    userId: pickField(row, "userId", "user_id"),
    orgId: pickField(row, "orgId", "org_id"),
    branchId: "branchId" in row || "branch_id" in row ? pickField(row, "branchId", "branch_id") : null,
    userName: pickField(row, "userName", "user_name"),
    staffId: pickField(row, "staffId", "staff_id"),
    fullName: pickField(row, "fullName", "full_name"),
    shortName: pickField(row, "shortName", "short_name"),
    employeeCode: pickField(row, "employeeCode", "employee_code"),
    employeeRefCode: pickField(row, "employeeRefCode", "employee_ref_code"),
    designationId: pickField(row, "designationId", "designation_id"),
    designationName: pickField(row, "designationName", "designation_name"),
    mobile: row.mobile,
    email: row.email,
    joinDate: pickField(row, "joinDate", "join_date"),
    isFieldStaff: isFieldStaffRaw === undefined ? false : isFieldStaffRaw,
    userPhone: pickField(row, "userPhone", "user_phone"),
    isActive: isActiveRaw === undefined && typeof row.status === "number" ? row.status === 1 : isActiveRaw,
    orgDisplayName: pickField(row, "orgDisplayName", "org_disp_nm"),
    legalName: pickField(row, "legalName", "legal_name"),
    branchCode: "branchCode" in row || "branch_code" in row ? pickField(row, "branchCode", "branch_code") : null,
    branchName: "branchName" in row || "branch_name" in row ? pickField(row, "branchName", "branch_name") : null,
    isHead: pickField(row, "isHead", "is_head"),
    roleId: pickField(row, "roleId", "role_id"),
    roleName: pickField(row, "roleName", "role_name"),
    isAdmin: isAdminRaw === undefined ? false : isAdminRaw,
    roles: Array.isArray(rolesRaw) ? rolesRaw.map(normalizeRoleRaw) : rolesRaw,
  };
}

const loginDataSchema = z.object({
  token: z.string().min(1),
  tokenType: z.string().optional(),
  expiresIn: z.number().int().positive().optional(),
  passwordExpired: z.boolean().optional(),
  orgSchema: z.string().optional(),
  user: normalizedAuthUserSchema,
});

const meDataSchema = z.object({
  passwordExpired: z.boolean().optional(),
  orgSchema: z.string().optional(),
  user: normalizedAuthUserSchema,
});

export type ParsedAuthUserPayload = z.infer<typeof normalizedAuthUserSchema>;

function formatValidationIssues(error: z.ZodError): string[] {
  return error.issues.slice(0, 8).map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join(".") : "root";
    return `${path}: ${issue.message}`;
  });
}

export function parseLoginDataResponse(
  raw: unknown,
): { ok: true; data: LoginDataDto; userRaw: AuthUserDto & Record<string, unknown> } | { ok: false; issues: string[] } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, issues: ["data: expected object"] };
  }
  const row = raw as Record<string, unknown>;
  const normalized = {
    token: row.token,
    tokenType: pickField(row, "tokenType", "token_type"),
    expiresIn: pickField(row, "expiresIn", "expires_in"),
    passwordExpired: pickField(row, "passwordExpired", "password_expired"),
    orgSchema: pickField(row, "orgSchema", "org_schema"),
    user: normalizeUserRaw(row.user),
  };

  const parsed = loginDataSchema.safeParse(normalized);
  if (!parsed.success) {
    return { ok: false, issues: formatValidationIssues(parsed.error) };
  }

  const rawUser = row.user as AuthUserDto & Record<string, unknown>;
  return {
    ok: true,
    userRaw: rawUser,
    data: {
      token: parsed.data.token,
      tokenType: parsed.data.tokenType,
      expiresIn: parsed.data.expiresIn,
      passwordExpired: parsed.data.passwordExpired,
      orgSchema: parsed.data.orgSchema,
      user: rawUser,
    },
  };
}

export function parseMeDataResponse(
  raw: unknown,
): { ok: true; userRaw: AuthUserDto & Record<string, unknown>; passwordExpired?: boolean; orgSchema?: string } | { ok: false; issues: string[] } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, issues: ["data: expected object"] };
  }
  const row = raw as Record<string, unknown>;
  const normalized = {
    passwordExpired: pickField(row, "passwordExpired", "password_expired"),
    orgSchema: pickField(row, "orgSchema", "org_schema"),
    user: normalizeUserRaw(row.user),
  };

  const parsed = meDataSchema.safeParse(normalized);
  if (!parsed.success) {
    return { ok: false, issues: formatValidationIssues(parsed.error) };
  }

  return {
    ok: true,
    userRaw: row.user as AuthUserDto & Record<string, unknown>,
    passwordExpired: parsed.data.passwordExpired,
    orgSchema: parsed.data.orgSchema,
  };
}

const businessDayStatusSchema = z.enum(["not_started", "open", "closed"]);
const nullableIntSchema = z.union([
  z.number().int(),
  z.string().trim().regex(/^\d+$/).transform(Number),
]).nullable().optional();
const nullableTimestampOrRecordSchema = z.union([
  z.string(),
  z.record(z.string(), z.unknown()),
]).nullable().optional();

const businessDayDataSchema = z.object({
  branch_id: nullableIntSchema,
  business_date: z.string().trim().min(1),
  current_time: z.string().trim().nullable().optional(),
  current_at: z.string().trim().nullable().optional(),
  timezone: z.string().trim().min(1).optional(),
  day_status: businessDayStatusSchema.nullable().optional(),
  sod: nullableTimestampOrRecordSchema,
  eod: nullableTimestampOrRecordSchema,
});

export type ParsedBusinessDayDto = {
  branchId: number | null;
  businessDate: string;
  businessDateDmy: string;
  currentTime: string | null;
  currentAt: string | null;
  timezone: string;
  dayStatus: BusinessDayStatus | null;
  sod: string | Record<string, unknown> | null;
  eod: string | Record<string, unknown> | null;
};

export function parseBusinessDayResponse(
  raw: unknown,
): { ok: true; data: ParsedBusinessDayDto } | { ok: false; issues: string[] } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, issues: ["data: expected object"] };
  }
  const parsed = businessDayDataSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, issues: formatValidationIssues(parsed.error) };
  }
  const iso = apiDateToIso(parsed.data.business_date);
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return { ok: false, issues: ["business_date: expected DD/MM/YYYY or YYYY-MM-DD"] };
  }
  return {
    ok: true,
    data: {
      branchId: parsed.data.branch_id ?? null,
      businessDate: iso,
      businessDateDmy: parsed.data.business_date,
      currentTime: parsed.data.current_time ?? null,
      currentAt: parsed.data.current_at ?? null,
      timezone: parsed.data.timezone ?? "Asia/Kolkata",
      dayStatus: parsed.data.day_status ?? null,
      sod: parsed.data.sod ?? null,
      eod: parsed.data.eod ?? null,
    },
  };
}
