import { NextResponse } from "next/server";
import { getLocale } from "next-intl/server";
import { fetchMenuTree } from "@/features/navigation/services/menu-service";
import {
  normalizeMenuLang,
  toMenuLang,
} from "@/features/navigation/utils/menu-lang";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireAuthSession } from "@/lib/auth/bff-scope";
import type { AuthUser } from "@/features/auth/types/auth";

/**
 * Resolve MenuTree `role_id` for Laravel.
 * Prefer the requested query value when it is one of the user's roles.
 * When omitted, pass `role_id` only for single-role users so multi-role
 * users get combined menus via `USP_MENU_LIST_BY_USER`.
 */
function resolveMenuRoleId(
  user: AuthUser,
  requestedRaw: string | null,
): number | undefined {
  const roleIds = Array.from(
    new Set(
      [
        user.roleId,
        ...(Array.isArray(user.roles) ? user.roles.map((role) => role.roleId) : []),
      ].filter((id): id is number => typeof id === "number"),
    ),
  );

  const assigned = new Set(roleIds);

  if (requestedRaw != null && requestedRaw !== "") {
    const requested = Number(requestedRaw);
    if (Number.isFinite(requested) && assigned.has(requested)) {
      return requested;
    }
  }

  if (roleIds.length > 1) return undefined;
  return user.roleId ?? roleIds[0];
}

export async function GET(request: Request) {
  try {
    const session = await requireAuthSession();
    const user = session.user;
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status");
    const roleId = resolveMenuRoleId(user, searchParams.get("role_id"));

    const langParam = searchParams.get("lang") ?? searchParams.get("lang_code");
    const lang =
      langParam != null && langParam.trim() !== ""
        ? normalizeMenuLang(langParam)
        : toMenuLang(await getLocale());

    // Laravel: GET /api/MenuTree?status=1&role_id=…&lang=HI
    const menu = await fetchMenuTree({
      status: statusParam ? Number(statusParam) : 1,
      roleId,
      lang,
    }, session.token);

    return NextResponse.json({
      success: true,
      message: "Menu tree retrieved successfully",
      data: menu,
    });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
