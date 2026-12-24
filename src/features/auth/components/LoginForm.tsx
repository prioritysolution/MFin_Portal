"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Eye, EyeOff, Loader2, LogIn } from "lucide-react";
import { BrandLoader } from "@/components/shared/BrandLoader";
import { AuthLanguageSelect } from "@/features/auth/components/AuthShell";
import { loginFormSchema } from "@/features/auth/schemas/auth-form.schema";
import { CheckboxField, TextField } from "@/components/ui/Form";
import { Link, useRouter } from "@/i18n/navigation";
import { endpoints } from "@/lib/api/endpoints";
import { clearMenuClientCache } from "@/features/navigation/services/menu-client";
import { clearDedupe } from "@/lib/client/request-dedupe";
import { storeAuthUser } from "@/features/auth/utils/auth-user-storage";
import {
  readRememberedLogin,
  saveRememberedLogin,
} from "@/features/auth/utils/remember-login";

export function LoginForm() {
  const t = useTranslations("auth");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const [orgId, setOrgId] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);

  useEffect(() => {
    const saved = readRememberedLogin();
    if (!saved) return;
    setRemember(saved.remember);
    if (saved.login) setUsername(saved.login);
    if (saved.orgId) setOrgId(saved.orgId);
  }, []);

  function updateRemember(next: boolean) {
    setRemember(next);
    saveRememberedLogin(next, next ? username : "", next ? orgId : "");
  }
  const [verifying, setVerifying] = useState(false);
  const [isNavPending, startNavTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const isBusy = verifying || isNavPending;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBusy) return;
    setError(null);

    const parsed = loginFormSchema.safeParse({ orgId, username, password });
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      const next: Record<string, string> = {};
      for (const key of Object.keys(flat)) {
        if (flat[key as keyof typeof flat]?.length) {
          next[key] = t(`errors.${key}` as "errors.username");
        }
      }
      setFieldErrors(next);
      return;
    }

    setFieldErrors({});
    setVerifying(true);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch(endpoints.auth.login, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        credentials: "same-origin",
        signal: controller.signal,
        body: JSON.stringify({
          orgCode: Number(parsed.data.orgId),
          login: parsed.data.username,
          password: parsed.data.password,
          remember,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        message?: string;
        code?: string;
        data?: { user?: import("@/features/auth/types/auth").AuthUser };
        errors?: { remaining_minutes?: number; remaining_attempts?: number } | null;
      };

      if (!mountedRef.current) return;

      if (!response.ok || payload.success === false) {
        if (payload.code === "NETWORK") {
          setError(tErrors("network"));
          return;
        }
        if (payload.code === "TIMEOUT" || response.status === 408 || response.status === 504) {
          setError(tErrors("timeout"));
          return;
        }
        if (payload.code === "CONFIG") {
          setError(tErrors("configUnavailable"));
          return;
        }
        if (response.status >= 500) {
          setError(tErrors("generic"));
          return;
        }
        const message = response.status === 401
          ? t("invalidCredentials")
          : payload.message || t("invalidCredentials");
        const minutes = payload.errors?.remaining_minutes;
        const attempts = payload.errors?.remaining_attempts;
        setError(response.status === 423 && typeof minutes === "number"
          ? `${message} ${t("lockRemaining", { minutes })}`
          : response.status === 401 && typeof attempts === "number"
            ? `${message} ${t("attemptsRemaining", { attempts })}`
            : message);
        return;
      }

      if (!payload.data?.user) {
        setError(tErrors("network"));
        return;
      }

      saveRememberedLogin(remember, parsed.data.username, parsed.data.orgId);
      clearDedupe();
      storeAuthUser(payload.data.user);
      clearMenuClientCache();
      startNavTransition(() => {
        router.replace("/dashboard");
      });
      return;
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === "AbortError") {
        return;
      }
      if (mountedRef.current) {
        setError(tErrors("network"));
      }
    } finally {
      if (mountedRef.current) {
        setVerifying(false);
      }
    }
  }

  return (
    <form autoComplete="off" onSubmit={handleSubmit} className="flex w-full flex-col gap-3.5">
      <TextField
        label={t("orgId")}
        name="orgId"
        required
        placeholder={t("orgIdPlaceholder")}
        value={orgId}
        maxLength={3}
        inputMode="numeric"
        restrict="digits"
        error={fieldErrors.orgId}
        onKeyDown={(e) => {
          if (
            !/[0-9]/.test(e.key) &&
            !["Backspace", "Delete", "ArrowLeft", "ArrowRight", "Tab", "Enter"].includes(
              e.key,
            ) &&
            !e.ctrlKey &&
            !e.metaKey
          ) {
            e.preventDefault();
          }
        }}
        validate={(value, final) =>
          final && !/^\d{3}$/.test(value.trim())
            ? t("errors.orgId")
            : undefined
        }
        onChange={(value) => {
          const digits = value.replace(/\D/g, "").slice(0, 3);
          setOrgId(digits);
          if (fieldErrors.orgId && /^\d{3}$/.test(digits)) {
            setFieldErrors((prev) => {
              const next = { ...prev };
              delete next.orgId;
              return next;
            });
          }
          if (remember) saveRememberedLogin(true, username, digits);
        }}
      />

      <TextField
        label={t("emailUsername")}
        name="username"
        required
        placeholder={t("emailUsername")}
        value={username}
        maxLength={100}
        error={fieldErrors.username}
        validate={(value, final) =>
          final && !value.trim() ? t("errors.username") : undefined
        }
        onChange={(value) => {
          setUsername(value);
          if (value.trim()) setFieldErrors((prev) => { const next = { ...prev }; delete next.username; return next; });
          if (remember) saveRememberedLogin(true, value, orgId);
        }}
      />

      <TextField
        label={t("password")}
        name="password"
        type={showPassword ? "text" : "password"}
        required
        placeholder={t("password")}
        value={password}
        maxLength={128}
        error={fieldErrors.password}
        validate={(value, final) =>
          final && !value ? t("errors.password") : undefined
        }
        onChange={(value) => {
          setPassword(value);
          if (value) setFieldErrors((prev) => { const next = { ...prev }; delete next.password; return next; });
        }}
        trailing={
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            className="cursor-pointer rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label={showPassword ? t("hidePassword") : t("showPassword")}
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </button>
        }
      />

      <AuthLanguageSelect />

      {error ? (
        <p
          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={isBusy}
        aria-busy={isBusy ? "true" : undefined}
        className="mt-1 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#1B74D6] text-[15px] font-semibold text-white shadow-[0_10px_24px_-8px_rgba(27,116,214,0.55)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#1668c2] hover:shadow-lg active:translate-y-0 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-70"
      >
        {isBusy ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
            {t("signingIn")}
          </>
        ) : (
          <>
            <LogIn className="h-4 w-4" aria-hidden="true" />
            {t("login")}
          </>
        )}
      </button>

      {isNavPending ? (
        <BrandLoader variant="overlay" delayMs={350} message={t("signingIn")} />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5 text-sm">
        <CheckboxField
          label={t("rememberMe")}
          checked={remember}
          onChange={updateRemember}
        />
        <Link
          href="/forgot-password"
          className="cursor-pointer font-semibold text-[#1B74D6] transition-colors hover:text-[#0D5FBF] hover:underline"
        >
          {t("forgotPassword")}
        </Link>
      </div>
    </form>
  );
}
