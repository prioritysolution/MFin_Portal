import { apiDateToIso, formatDateDMY } from "@/lib/date-format";
import type { LoanApplicationTimelineEvent } from "../types/los.types";

export function latestTimelineEvent(events: readonly LoanApplicationTimelineEvent[], matches: (stage: string) => boolean) {
  return events.reduce<LoanApplicationTimelineEvent | null>((latest, event) => {
    if (!matches(event.stage.trim().toLowerCase())) return latest;
    if (!latest) return event;
    const sequence = Number(event.seq) - Number(latest.seq);
    if (sequence !== 0) return sequence > 0 ? event : latest;
    const date = apiDateToIso(event.details?.recorded_at ?? event.date) ?? "";
    const latestDate = apiDateToIso(latest.details?.recorded_at ?? latest.date) ?? "";
    if (date >= latestDate) return event;
    return latest;
  }, null);
}

export function formatTimelineDate(value: string | null | undefined): string | null {
  const iso = apiDateToIso(value);
  if (!iso) return null;
  const match = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2})?))?/.exec(iso);
  if (!match) return value ?? null;
  return [formatDateDMY(match[1]), match[2]].filter(Boolean).join(" ");
}
