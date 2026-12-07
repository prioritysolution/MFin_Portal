import { z } from "zod";

/**
 * `login` and `password` match the Laravel contract.
 * `orgCode` selects the organization; its database ID comes from Laravel.
 * `remember` stays on the BFF and is not forwarded upstream.
 */
export const loginRequestSchema = z.object({
  orgCode: z.number().int().min(1).max(127),
  login: z.string().trim().min(1),
  password: z.string().min(1),
  remember: z.boolean().optional(),
});

export type LoginRequest = z.infer<typeof loginRequestSchema>;

export type AuthRoleDto = {
  role_id: number;
  role_name: string;
  is_admin?: boolean;
};

/** Laravel login `data.user` DTO (snake_case; optional fields vary by API version). */
export type AuthUserDto = {
  user_id: number;
  org_id: number;
  branch_id: number | null;
  user_name: string;
  short_name?: string | null;
  staffId?: number | null;
  fullName?: string | null;
  shortName?: string | null;
  employeeCode?: string | null;
  employeeRefCode?: string | null;
  designationId?: number | null;
  designationName?: string | null;
  mobile?: string | null;
  email?: string | null;
  joinDate?: string | null;
  isFieldStaff?: boolean | null;
  is_field_staff?: boolean | null;
  userPhone?: string | null;
  user_code?: string | null;
  user_mob?: string | null;
  user_email?: string | null;
  is_active: boolean;
  login_status?: string | null;
  org_disp_nm: string;
  legal_name: string;
  org_schema: string;
  branch_code: string | null;
  branch_name: string | null;
  is_head: boolean;
  /** Primary role — required for MenuTree `role_id` query. */
  role_id?: number | null;
  role_name?: string | null;
  is_admin?: boolean | null;
  roles?: AuthRoleDto[] | null;
};

/** Laravel login `data` DTO — supports snake_case docs and camelCase live API. */
export type LoginDataDto = {
  token: string;
  token_type?: "Bearer" | string;
  tokenType?: string;
  expires_in?: number;
  expiresIn?: number;
  password_expired?: boolean;
  passwordExpired?: boolean;
  org_schema?: string;
  orgSchema?: string;
  user: AuthUserDto;
};

export type AuthRole = {
  roleId: number;
  roleName: string;
  isAdmin: boolean;
};

/** Frontend domain user model. */
export type AuthUser = {
  userId: number;
  orgId: number;
  branchId: number | null;
  userName: string;
  shortName: string | null;
  staffId: number | null;
  fullName: string | null;
  employeeCode: string | null;
  employeeRefCode: string | null;
  designationId: number | null;
  designationName: string | null;
  mobile: string | null;
  email: string | null;
  joinDate: string | null;
  isFieldStaff: boolean;
  userCode: string;
  userMob: string;
  userPhone: string | null;
  userEmail: string;
  isActive: boolean;
  loginStatus: string;
  orgDisplayName: string;
  legalName: string;
  orgSchema: string;
  branchCode: string | null;
  branchName: string | null;
  isHead: boolean;
  roleId: number | null;
  roleName: string | null;
  isAdmin: boolean;
  roles: AuthRole[];
  passwordExpired?: boolean;
};

export type AuthSession = {
  token: string;
  tokenType: string;
  expiresAt: number;
  orgSchema: string;
  user: AuthUser;
  persist?: boolean;
};

export type BusinessDayStatus = "not_started" | "open" | "closed";

export type BusinessDay = {
  branchId: number | null;
  /** ISO calendar date (YYYY-MM-DD) normalized from Laravel's d/m/Y business_date. */
  businessDate: string;
  /** Original d/m/Y business_date returned by Laravel. */
  businessDateDmy: string;
  currentTime: string | null;
  currentAt: string | null;
  timezone: string;
  dayStatus: BusinessDayStatus | null;
  sod: string | Record<string, unknown> | null;
  eod: string | Record<string, unknown> | null;
};
