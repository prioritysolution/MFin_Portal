"use client";

import { useState } from "react";
import { memberImageSource } from "./MemberImageInput";

export function MemberPhoto({ path, url, memberId, name, className = "h-12 w-12" }: { path: string | null; url?: string | null; memberId: number; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  let source: string | null = memberImageSource(url, memberId, "photo") || null;
  try {
    const legacyUrl = new URL(path ?? "");
    if (!source && legacyUrl.protocol === "https:" && !legacyUrl.username && !legacyUrl.password) source = legacyUrl.href;
  } catch {
    // Backend media URLs are already resolved through the authenticated proxy.
  }
  if (source && !failed) {
    return <img src={source} alt={name} referrerPolicy="no-referrer" loading="lazy"
      onError={() => setFailed(true)} className={`${className} shrink-0 rounded-full border border-border object-cover`} />;
  }
  return <span aria-hidden="true" className={`${className} inline-flex shrink-0 items-center justify-center rounded-full bg-surface-muted font-semibold text-muted`}>
    {name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
  </span>;
}
