"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { TextField } from "@/components/ui/Form";
import { changePassword } from "@/features/account/change-password/services/change-password-client";
import { clearStoredAuthUser } from "@/features/auth/utils/auth-user-storage";

const MAX_PASSWORD_BYTES = 72;

type FieldKey = "current" | "new" | "confirm";

type FormState = Record<FieldKey, string>;

const EMPTY_FORM: FormState = {
  current: "",
  new: "",
  confirm: "",
};

export function ChangePasswordForm() {
  const t = useTranslations("account.changePassword");
  const tAuth = useTranslations("auth");
  const tErrors = useTranslations("errors");
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [visible, setVisible] = useState<Record<FieldKey, boolean>>({
    current: false,
    new: false,
    confirm: false,
  });
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldKey, string>>>(
    {},
  );
  const [notice, setNotice] = useState<{ message: string; tone: "success" | "error" } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function update(key: FieldKey, value: string) {
    const nextForm = { ...form, [key]: value };
    setForm(nextForm);
    const issues = validate(nextForm);
    setFieldErrors((current) => {
      const next = { ...current };
      for (const field of ["current", "new", "confirm"] as const) {
        if (!current[field]) continue;
        if (issues[field]) next[field] = issues[field];
        else delete next[field];
      }
      return next;
    });
    setNotice(null);
  }

  function validate(values: FormState): Partial<Record<FieldKey, string>> {
    const next: Partial<Record<FieldKey, string>> = {};
    if (!values.current) next.current = t("errors.current");
    if (!values.new) next.new = t("errors.new");
    else if (new TextEncoder().encode(values.new).length > MAX_PASSWORD_BYTES) {
      next.new = t("errors.maxBytes");
    } else if (values.current && values.new === values.current) {
      next.new = t("errors.same");
    }
    if (!values.confirm) next.confirm = t("errors.confirm");
    else if (values.new && values.confirm !== values.new) {
      next.confirm = t("errors.mismatch");
    }
    return next;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const errors = validate(form);
    setFieldErrors(errors);
    setNotice(null);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      const result = await changePassword({
        current_password: form.current,
        new_password: form.new,
        new_password_confirmation: form.confirm,
      });
      if (result.ok) {
        setForm(EMPTY_FORM);
        setNotice({ tone: "success", message: t("success") });
      } else if (result.status === 422) {
        const fields = result.fieldErrors;
        const next: Partial<Record<FieldKey, string>> = {};
        if (fields?.current_password?.[0]) next.current = fields.current_password[0];
        if (fields?.new_password?.[0]) next.new = fields.new_password[0];
        if (fields?.new_password_confirmation?.[0]) next.confirm = fields.new_password_confirmation[0];
        setFieldErrors(next);
        setNotice({ tone: "error", message: tErrors("validation") });
      } else if (result.status === 401) {
        clearStoredAuthUser();
        setNotice({ tone: "error", message: tErrors("unauthorized") });
      } else if (result.status === 423) {
        setNotice({ tone: "error", message: result.message || tErrors("generic") });
      } else if (result.status === 429) {
        setNotice({ tone: "error", message: t("rateLimit") });
      } else if (result.status === 503) {
        setNotice({ tone: "error", message: result.message || tErrors("generic") });
      } else {
        setNotice({ tone: "error", message: tErrors("generic") });
      }
    } catch {
      setNotice({ tone: "error", message: tErrors("network") });
    } finally {
      setSubmitting(false);
    }
  }

  function passwordField(
    key: FieldKey,
    label: string,
    hint?: string,
  ): ReactNode {
    const shown = visible[key];
    return (
      <TextField
        label={label}
        name={key}
        type={shown ? "text" : "password"}
        required
        value={form[key]}
        disabled={submitting}
        autoComplete={key === "current" ? "current-password" : "new-password"}
        hint={hint}
        error={fieldErrors[key]}
        onChange={(value) => update(key, value)}
        trailing={
          <button
            type="button"
            onClick={() =>
              setVisible((prev) => ({ ...prev, [key]: !prev[key] }))
            }
            className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label={shown ? tAuth("hidePassword") : tAuth("showPassword")}
          >
            {shown ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </button>
        }
      />
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex min-w-0 flex-col gap-4">
      {notice ? <Alert tone={notice.tone}>{notice.message}</Alert> : null}

      <Card title={t("title")} description={t("description")}>
        <div className="grid max-w-xl gap-4">
          {passwordField("current", t("current"))}
          {passwordField("new", t("new"), t("hint"))}
          {passwordField("confirm", t("confirm"))}
        </div>

        <div className="btn-actions mt-5 border-t border-border pt-4">
          <Button type="submit" icon={KeyRound} loading={submitting}>
            {t("save")}
          </Button>
        </div>
      </Card>
    </form>
  );
}
