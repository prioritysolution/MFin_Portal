function dayNumber(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const parsed = new Date(ms);
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day ? ms / 86400000 : null;
}

export function depositTimeline(open: string, maturity: string, current: string, lock: string) {
  const start = dayNumber(open), end = dayNumber(maturity), today = dayNumber(current), lockDay = dayNumber(lock);
  if (start == null || end == null || today == null || end <= start) return null;
  const total = end - start;
  const clamp = (value: number) => Math.max(0, Math.min(100, value));
  return {
    total,
    elapsed: Math.max(0, today - start),
    remaining: Math.max(0, end - today),
    progress: clamp((today - start) * 100 / total),
    lock: lockDay == null ? null : clamp((lockDay - start) * 100 / total),
    matured: today >= end,
  };
}
