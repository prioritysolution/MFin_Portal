/** Format an ISO calendar date for display without changing its calendar day. */
export function formatDateDMY(value: string | null | undefined): string {
  if (!value) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

/** Convert API calendar dates and date-times to the ISO form used by controls. */
export function apiDateToIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{2})\/(\d{2})\/(\d{4})(?=$|[T ])(.*)$/.exec(value);
  return match ? `${match[3]}-${match[2]}-${match[1]}${match[4]}` : value;
}

/** Send an ISO calendar date in the format required by Laravel. */
export function isoDateToApi(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}
