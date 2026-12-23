"use client";

import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { endpoints } from "@/lib/api/endpoints";

function imageUrl(url: string | null | undefined, memberId: number | undefined, signatoryId: number | null, kind: "photo" | "signature"): string | null {
  if (!url) return null;
  if (url.startsWith("/api/MemberMediaGet?")) {
    const params = new URLSearchParams(url.slice(url.indexOf("?") + 1));
    if (!memberId || Number(params.get("member_id")) !== memberId || params.get("kind") !== kind || (params.has("signatory_id") && Number(params.get("signatory_id")) !== signatoryId)) return null;
    return `/api/onboarding/member-registration/media?${params.toString()}`;
  }
  try {
    const parsed = new URL(url);
    return (parsed.protocol === "https:" || parsed.protocol === "http:") && !parsed.username && !parsed.password ? parsed.href : null;
  } catch { return null; }
}

export function SignatoryImage({ path, url, fallbackUrl, memberId, signatoryId, kind, label, file }: {
  path: string; url?: string | null; fallbackUrl?: string | null; memberId?: number; signatoryId: number | null;
  kind: "photo" | "signature"; label: string; file?: File;
}) {
  const [preview, setPreview] = useState("");
  const [failedSrc, setFailedSrc] = useState("");
  useEffect(() => {
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    setPreview(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  const stored = path.startsWith("specimen/")
    ? `${endpoints.bff.depositSignatoryFile}?path=${encodeURIComponent(path)}`
    : imageUrl(url, memberId, signatoryId, kind);
  const src = file ? preview : stored || (!path ? imageUrl(fallbackUrl, memberId, signatoryId, kind) : null);
  return src && src !== failedSrc ? <a href={src} target="_blank" rel="noreferrer" aria-label={label} className="inline-flex rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"><img key={src} src={src} alt={label} onError={() => setFailedSrc(src)} className="h-12 w-16 rounded-md border border-border bg-surface object-contain" /></a> : <span className="inline-flex h-12 w-16 items-center justify-center rounded-md bg-surface-muted text-muted" aria-label={label}><ImageOff className="h-4 w-4" aria-hidden="true" /></span>;
}
