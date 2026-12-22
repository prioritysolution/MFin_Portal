"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";

export function memberImageSource(url: string | null | undefined, memberId: number, kind: "photo" | "signature") {
  if (!url) return "";
  if (url.startsWith("/api/MemberMediaGet?")) return `/api/onboarding/member-registration/media?member_id=${memberId}&kind=${kind}`;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password ? parsed.href : "";
  } catch { return ""; }
}

export function MemberImageInput({ label, file, existing, memberId, kind, busy, onChange, onRemove }: {
  label: string; file: File | null; existing?: string | null; memberId?: number;
  kind: "photo" | "signature"; busy: boolean; onChange: (file: File) => void; onRemove: () => void;
}) {
  const t = useTranslations("onboarding.memberRegistration");
  const ref = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const src = file ? preview : memberId ? memberImageSource(existing, memberId, kind) : "";
  return <div className="min-w-0 space-y-2 rounded-xl border border-border bg-surface p-3">
    <p className="text-sm font-semibold">{label}</p>
    <div className="relative flex h-32 items-center justify-center overflow-hidden rounded-lg bg-surface-muted">
      {src && !failed ? <img src={src} alt={label} className="h-full w-full object-contain" onError={() => setFailed(true)} /> : <ImagePlus className="h-8 w-8 text-muted" aria-hidden="true" />}
      {busy && file ? <div className="absolute inset-0 flex items-center justify-center bg-surface/80" role="status">
        <span className="h-7 w-7 animate-spin rounded-full border-2 border-brand border-t-transparent motion-reduce:animate-none" />
        <span className="sr-only">{t("uploadingImage")}</span>
      </div> : null}
    </div>
    <p className="text-xs text-muted">{t("imageRequirements")}</p>
    {error ? <p role="alert" className="text-xs text-red-600">{error}</p> : null}
    <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label={label} disabled={busy}
      onChange={(event) => {
        const selected = event.target.files?.[0];
        event.target.value = "";
        if (!selected) return;
        if (!["image/jpeg", "image/png", "image/webp"].includes(selected.type) || selected.size === 0 || selected.size > 5 * 1024 * 1024) {
          setError(t("invalidImage")); return;
        }
        setError(""); setFailed(false); onChange(selected);
      }} />
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="secondary" icon={ImagePlus} disabled={busy} onClick={() => ref.current?.click()}>{t(src ? "replaceImage" : "chooseImage")}</Button>
      {(file || existing) ? <Button size="sm" variant="ghost" icon={Trash2} disabled={busy} onClick={() => { setError(""); setFailed(false); onRemove(); }}>{t("removeImage")}</Button> : null}
    </div>
  </div>;
}
