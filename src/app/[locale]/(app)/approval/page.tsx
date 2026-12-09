import { getLocale } from "next-intl/server";
import { fetchMenuTree } from "@/features/navigation/services/menu-service";
import { resolveMenuRoute } from "@/features/navigation/utils/menu-route-fallbacks";
import { redirect } from "@/i18n/navigation";
import { getAuthSession } from "@/lib/auth/session";

export default async function ApprovalPage() {
  const [locale, session] = await Promise.all([getLocale(), getAuthSession()]);
  if (!session) return redirect({ href: "/login", locale });

  const menu = await fetchMenuTree({ lang: "EN" }, session.token).catch(() => []);
  const children = menu.find((node) => node.menuId === 22)?.children ?? [];
  const first = children.find((child) => child.status === 1 && child.submenuId >= 1 && child.submenuId <= 8);
  const href = first
    ? resolveMenuRoute({
        route: first.route,
        menuId: first.menuId,
        submenuId: first.submenuId,
        name: first.nameDefault ?? first.name,
      })
    : null;
  return redirect({ href: href ?? "/dashboard", locale });
}
