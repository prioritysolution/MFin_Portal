"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ExternalLink, Upload, X } from "lucide-react";
import { endpoints } from "@/lib/api/endpoints";
import { FormField } from "@/components/ui/Form";
import { Button } from "@/components/ui/Button";

const ALLOWED = new Set(["image/jpeg", "image/jpg", "image/png", "application/pdf"]);
const ALLOWED_EXT = /\.(jpg|jpeg|png|pdf)$/i;
const MAX_BYTES = 2 * 1024 * 1024;

function isSupportedKycFile(file: File): boolean {
  const mime = file.type.trim().toLowerCase();
  if (mime) return ALLOWED.has(mime);
  return ALLOWED_EXT.test(file.name);
}

export function KycImageField({
  label,
  memberId,
  value,
  onChange,
  fileUrl = endpoints.bff.memberKycFile,
  ownerField = "member_id",
}: {
  label: string;
  memberId: number;
  value: string;
  onChange: (path: string) => void;
  fileUrl?: string;
  /** Form field the upload route reads the owner id from. */
  ownerField?: "member_id" | "group_id";
}) {
  const t = useTranslations("onboarding.memberKyc");
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState("");
  const [uploadedUrl, setUploadedUrl] = useState<{ path: string; url: string } | null>(null);

  async function choose(file: File | undefined) {
    if (!file) return;
    if (!isSupportedKycFile(file)) {
      setError(t("imageType"));
      return;
    }
    if (file.size > MAX_BYTES) {
      setError(t("imageTooLarge"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.set(ownerField, String(memberId));
      body.set("file", file);
      const response = await fetch(fileUrl, {
        method: "POST",
        body,
        credentials: "same-origin",
      });
      const payload = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        message?: string;
        data?: { path?: string; url?: string };
      };
      if (!response.ok || !payload.data?.path) {
        setError(payload.message || t("requestFailed"));
        return;
      }
      const nextPath = payload.data.path;
      const nextUrl =
        typeof payload.data.url === "string" && /^https?:\/\//i.test(payload.data.url)
          ? payload.data.url
          : null;
      if (preview.startsWith("blob:")) URL.revokeObjectURL(preview);
      const isPdfFile =
        file.type.toLowerCase() === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
      setPreview(isPdfFile ? "" : URL.createObjectURL(file));
      setUploadedUrl(nextUrl ? { path: nextPath, url: nextUrl } : null);
      onChange(nextPath);
    } catch {
      setError(t("requestFailed"));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const isPdf = value.toLowerCase().endsWith(".pdf");
  const stored = value
    ? uploadedUrl && uploadedUrl.path === value
      ? uploadedUrl.url
      : /^https?:\/\//i.test(value)
        ? value
        : `${fileUrl}?path=${encodeURIComponent(value)}`
    : "";
  const image = preview || (value && !isPdf ? stored : "");

  return (
    <FormField label={label} error={error} hint={t("imageHint")}>
      <input autoComplete="off"
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,application/pdf"
        className="sr-only"
        onChange={(event) => void choose(event.target.files?.[0])}
      />
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element -- private upload served by the session route
        <img src={image} alt={label} className="mb-2 h-28 w-full rounded-lg border border-border object-contain" />
      ) : null}
      {isPdf ? (
        <p className="mb-2 flex items-center gap-1.5 text-xs text-muted">
          <span>{t("pdfReady")}</span>
          {stored ? (
            <a
              href={stored}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 text-brand hover:underline"
              aria-label={t("pdfReady")}
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ) : null}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" size="sm" icon={Upload} loading={busy} onClick={() => inputRef.current?.click()}>
          {value ? t("replaceImage") : t("uploadImage")}
        </Button>
        {value ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={X}
            onClick={() => {
              if (preview.startsWith("blob:")) URL.revokeObjectURL(preview);
              setPreview("");
              setUploadedUrl(null);
              onChange("");
            }}
          >
            {t("removeImage")}
          </Button>
        ) : null}
      </div>
    </FormField>
  );
}
