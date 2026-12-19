import createMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";
import { routing, isAppLocale } from "@/i18n/routing";
import {
  AUTH_SESSION_COOKIE,
  isAuthPublicPath,
} from "@/lib/auth/constants";
import { readSessionFromRequest } from "@/lib/auth/session-edge";
import { requiresHeadOfficePath } from "@/lib/permissions";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { menuTreeChildDtoSchema, menuTreeNodeDtoSchema } from "@/features/navigation/schemas/menu.schema";
import { mapMenuTreeNode } from "@/features/navigation/mappers/menu-mapper";
import { isApiError } from "@/lib/api/errors";
import { validateServerEnv } from "@/lib/config/env";
import { canonicalSavingsDepositsPath } from "@/lib/navigation/savings-deposits-path";

const intlMiddleware = createMiddleware(routing);

function resolveLocaleFromRequest(request: NextRequest): string {
  const cookieLocale = request.cookies.get("NEXT_LOCALE")?.value;
  if (cookieLocale && isAppLocale(cookieLocale)) {
    return cookieLocale;
  }
  return routing.defaultLocale;
}

function rewriteToServiceUnavailable(
  request: NextRequest,
  reason: "config" | "backend" | "forbidden",
  status: number,
): NextResponse {
  const locale = resolveLocaleFromRequest(request);
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}/service-unavailable`;
  url.search = `?reason=${reason}`;
  const headers = new Headers(request.headers);
  headers.set("x-next-intl-locale", locale);
  const response = NextResponse.rewrite(url, {
    status,
    request: { headers },
  });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

const MENU_GUARDED_PREFIXES = ["/master", "/onboarding", "/deposits", "/los", "/lms", "/accounting", "/mis", "/hr", "/security", "/customer-kyc", "/approval"];

async function menuAllowsPath(pathname: string, session: NonNullable<Awaited<ReturnType<typeof readSessionFromRequest>>>): Promise<boolean> {
  const legacy = "/master/agenttargetandincentive";
  const permissionPath = pathname === legacy || pathname.startsWith(`${legacy}/`) ? `/master/agent-commission-setup${pathname.slice(legacy.length)}` : pathname;
  const rows = await api.get<unknown[]>(endpoints.menuTree, {
    accessToken: session.token,
    searchParams: { status: 1, lang: "EN" },
    expectEnvelope: true,
  });
  if (!Array.isArray(rows)) throw new Error("Invalid menu response");
  const routes = rows.flatMap((row) => {
    const parsed = menuTreeNodeDtoSchema.safeParse(row);
    if (!parsed.success || parsed.data.status !== 1) return [];
    const children = parsed.data.children.flatMap((child) => {
      const result = menuTreeChildDtoSchema.safeParse(child);
      return result.success ? [result.data] : [];
    });
    const node = mapMenuTreeNode({ ...parsed.data, children });
    return [node.route, ...node.children.filter((child) => child.status === 1).map((child) => child.route)];
  });
  return routes.some((route) => route != null && route !== "/" && (permissionPath === route || permissionPath.startsWith(`${route}/`)));
}

/**
 * Strip any leading locale segment(s) so paths like `/or/bn/login` become `/login`.
 * With `localePrefix: "never"` public URLs have no locale; this still cleans legacy/bad URLs.
 */
function getPathnameWithoutLocale(pathname: string): string {
  const segments = pathname.split("/").filter(Boolean);
  while (segments.length > 0 && isAppLocale(segments[0]!)) {
    segments.shift();
  }
  return segments.length > 0 ? `/${segments.join("/")}` : "/";
}

/**
 * Next.js 16+: file convention is `proxy.ts` (middleware.ts is deprecated).
 * next-intl still uses createMiddleware(); we compose auth around it here.
 */
export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // API routes are authenticated inside handlers via server session — skip here.
  if (pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  // Missing or invalid environment configuration should render a clean status page
  // instead of crashing at module evaluation or showing a raw runtime overlay.
  if (!validateServerEnv().ok) {
    return rewriteToServiceUnavailable(request, "config", 503);
  }

  // Force-clean legacy prefixed URLs: /en/login → /login (cookie keeps locale).
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length > 0 && isAppLocale(segments[0]!)) {
    const cleaned = getPathnameWithoutLocale(pathname);
    const url = request.nextUrl.clone();
    url.pathname = cleaned;
    url.search = request.nextUrl.search;
    const response = NextResponse.redirect(url);
    // Persist the locale from the old prefix so the language still applies.
    response.cookies.set("NEXT_LOCALE", segments[0]!, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
    return response;
  }

  const pathnameWithoutLocale = getPathnameWithoutLocale(pathname);
  if (pathnameWithoutLocale === "/service-unavailable") {
    return intlMiddleware(request);
  }

  const canonicalPath = canonicalSavingsDepositsPath(pathnameWithoutLocale);
  if (canonicalPath !== pathnameWithoutLocale) {
    const url = request.nextUrl.clone();
    url.pathname = canonicalPath;
    return NextResponse.redirect(url);
  }

  const isPublic = isAuthPublicPath(pathnameWithoutLocale);
  const session = await readSessionFromRequest(request);
  const isAuthenticated = session !== null;

  // Protect authenticated app routes (everything under (app) except auth pages).
  if (!isPublic && !isAuthenticated) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    const redirectResponse = NextResponse.redirect(loginUrl);
    if (request.cookies.has(AUTH_SESSION_COOKIE)) {
      redirectResponse.cookies.set(AUTH_SESSION_COOKIE, "", {
        httpOnly: true,
        path: "/",
        maxAge: 0,
      });
    }
    return redirectResponse;
  }

  // Authenticated users hitting login go to home (no locale prefix in URL).
  if (isAuthenticated && pathnameWithoutLocale === "/login") {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = "/dashboard";
    homeUrl.search = "";
    return NextResponse.redirect(homeUrl);
  }

  // Coarse head-office gate for sensitive pages (Laravel remains API SoT).
  if (
    isAuthenticated &&
    session &&
    requiresHeadOfficePath(pathnameWithoutLocale) &&
    !session.user.isHead && !session.user.isAdmin
  ) {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = "/dashboard";
    homeUrl.search = "";
    return NextResponse.redirect(homeUrl);
  }

  if (
    session &&
    !session.user.isAdmin &&
    pathnameWithoutLocale !== "/approval" &&
    MENU_GUARDED_PREFIXES.some((prefix) => pathnameWithoutLocale === prefix || pathnameWithoutLocale.startsWith(`${prefix}/`))
  ) {
    try {
      if (!(await menuAllowsPath(pathnameWithoutLocale, session))) {
        return rewriteToServiceUnavailable(request, "forbidden", 403);
      }
    } catch (error) {
      if (isApiError(error) && error.isUnauthorized) {
        const loginUrl = request.nextUrl.clone();
        loginUrl.pathname = "/login";
        loginUrl.search = "";
        const response = NextResponse.redirect(loginUrl);
        response.cookies.set(AUTH_SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
        return response;
      }
      return rewriteToServiceUnavailable(request, "backend", 503);
    }
  }

  return intlMiddleware(request);
}

export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
