/** Preserve account scope for authenticated images and never send credentials to legacy hosts. */
export function withdrawalMediaSource(raw: string | null | undefined, accountId: number, kind: "photo" | "signature"): string | null {
  if (!raw) return null;
  if (raw.startsWith("/api/MemberMediaGet?")) {
    const params = new URLSearchParams(raw.slice(raw.indexOf("?") + 1));
    const memberId = Number(params.get("member_id"));
    if (!Number.isSafeInteger(memberId) || memberId < 1 || Number(params.get("account_id")) !== accountId || params.get("kind") !== kind) return null;
    return `/api/onboarding/member-registration/media?${params.toString()}`;
  }
  try {
    const url = new URL(raw);
    return ["https:", "http:"].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}
