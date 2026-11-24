/** Translate documented Laravel date fields without touching free text or report periods. */
function isDateField(key: string): boolean {
  const normalized = key.replace(/\[\d*\]/g, "").replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
  return /(^|_)(date|dates|dob|datetime|timestamp)(_|$)/.test(normalized) || /(?:^|_)(as_on|as_of|paid_upto|paid_up_to|intt_paid_upto)$/.test(normalized) || /_(?:at|from|frm|to|upto|until|through|on)$/.test(normalized);
}

function convertDate(value: string, direction: "out" | "in"): string {
  const pattern = direction === "out"
    ? /^(\d{4})-(\d{2})-(\d{2})(?=$|[T ])(.*)$/
    : /^(\d{2})\/(\d{2})\/(\d{4})(?=$|[T ])(.*)$/;
  const match = pattern.exec(value);
  if (!match) return value;
  return direction === "out"
    ? `${match[3]}/${match[2]}/${match[1]}${match[4]}`
    : `${match[3]}-${match[2]}-${match[1]}${match[4]}`;
}

export function convertApiDates(value: unknown, direction: "out" | "in", key = "", dateParameter = false): unknown {
  if (typeof value === "string") return isDateField(key) || dateParameter ? convertDate(value, direction) : value;
  if (Array.isArray(value)) return value.map((item) => convertApiDates(item, direction, key, dateParameter));
  if (!value || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) return value;
  const record = value as Record<string, unknown>;
  const isDateParameter = typeof record.data_type === "string" && record.data_type.toUpperCase() === "DATE";
  return Object.fromEntries(Object.entries(record).map(([name, item]) => [name, convertApiDates(item, direction, name, isDateParameter && name === "parameter_value")]));
}

export function convertApiFormDates(form: FormData): FormData {
  const result = new FormData();
  for (const [key, value] of form.entries()) {
    if (typeof value === "string") result.append(key, convertApiDates(value, "out", key) as string);
    else result.append(key, value);
  }
  return result;
}
