"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { formatDateDMY } from "@/lib/date-format";
import { Button } from "./Button";
import { Select } from "./Select";
import { addMonths, buildMonthGrid, parseYmd, startOfMonth, toYmd, WEEKDAY_KEYS } from "./date-picker-calendar";

export type DateRange = { fromDate: string; toDate: string };
type Boundary = keyof DateRange;

export type DateRangePickerProps = {
  label?: string;
  fromLabel?: string;
  toLabel?: string;
  placeholder?: string;
  value: DateRange;
  min?: string;
  max?: string;
  clearable?: boolean;
  disabled?: boolean;
  "aria-invalid"?: boolean;
  onChange: (value: DateRange) => void;
};

export function DateRangePicker({
  label,
  fromLabel,
  toLabel,
  placeholder,
  value,
  min,
  max,
  clearable = true,
  disabled = false,
  onChange,
  ...aria
}: DateRangePickerProps) {
  const locale = useLocale();
  const ui = useTranslations("ui");
  const common = useTranslations("common");
  const resolvedLabel = label ?? ui("dateRange");
  const resolvedFromLabel = fromLabel ?? ui("dateRangeFrom");
  const resolvedToLabel = toLabel ?? ui("dateRangeTo");
  const resolvedPlaceholder = placeholder ?? ui("dateRangeAll");
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const calendar = useRef<HTMLDivElement>(null);
  const fromButton = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<"bottom" | "top">("bottom");
  const [style, setStyle] = useState<CSSProperties>();
  const [draft, setDraft] = useState(value);
  const [boundary, setBoundary] = useState<Boundary>("fromDate");
  const minDate = min ? parseYmd(min) : null;
  const maxDate = max ? parseYmd(max) : null;
  const fallbackNow = new Date();
  const upperYear = maxDate ? maxDate.getFullYear() : fallbackNow.getFullYear() + 5;
  const lowerYear = minDate
    ? Math.min(minDate.getFullYear(), upperYear)
    : (maxDate ? maxDate.getFullYear() : fallbackNow.getFullYear()) - 120;
  const [month, setMonth] = useState(() =>
    startOfMonth(maxDate ?? (minDate && minDate > fallbackNow ? minDate : fallbackNow)),
  );
  const formatMonth = new Intl.DateTimeFormat(locale, { month: "long" });
  const formatDay = new Intl.DateTimeFormat(locale, { dateStyle: "full" });
  const yearOptions = Array.from(
    { length: Math.max(1, upperYear - lowerYear + 1) },
    (_, offset) => {
      const year = String(upperYear - offset);
      return { value: year, label: year };
    },
  );

  useEffect(() => {
    if (!open) return;
    function place() {
      const box = trigger.current?.getBoundingClientRect();
      if (!box) return;
      const width = Math.min(320, window.innerWidth - 16);
      const below = window.innerHeight - box.bottom - 14;
      const above = box.top - 14;
      const height = calendar.current?.scrollHeight ?? 406;
      const down = below >= height || below >= above;
      setPlacement(down ? "bottom" : "top");
      setStyle({
        position: "fixed",
        zIndex: 240,
        width,
        left: Math.max(8, Math.min(box.left, window.innerWidth - width - 8)),
        top: down ? box.bottom + 6 : Math.max(8, box.top - 6 - Math.min(height, above)),
        maxHeight: Math.max(120, down ? below : above),
      });
    }
    function closeOutside(event: PointerEvent) {
      if (!(event.target instanceof Node) || trigger.current?.contains(event.target) || panel.current?.contains(event.target)) return;
      setOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || panel.current?.querySelector('[aria-haspopup="listbox"][aria-expanded="true"]')) return;
      setOpen(false);
      trigger.current?.focus();
    }
    place();
    const frame = requestAnimationFrame(() => { place(); fromButton.current?.focus(); });
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    function onScroll(event: Event) {
      if (event.target instanceof Node && panel.current?.contains(event.target)) return;
      place();
    }
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", place);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", place);
    };
  }, [open]);

  function toggle() {
    if (disabled) return;
    if (!open) {
      setDraft(value);
      setBoundary("fromDate");
      const anchor = parseYmd(value.fromDate || value.toDate)
        ?? (maxDate && maxDate < fallbackNow ? maxDate : null)
        ?? (minDate && minDate > fallbackNow ? minDate : null)
        ?? fallbackNow;
      setMonth(startOfMonth(anchor));
    }
    setOpen(!open);
  }

  function choose(day: string) {
    if (boundary === "fromDate") {
      setDraft({ fromDate: day, toDate: draft.toDate >= day ? draft.toDate : "" });
      setBoundary("toDate");
    } else {
      setDraft(draft.fromDate && day < draft.fromDate
        ? { fromDate: day, toDate: draft.fromDate }
        : { ...draft, toDate: day });
    }
  }

  function commit(next: DateRange) {
    const resolved =
      !clearable && next.fromDate && !next.toDate
        ? { fromDate: next.fromDate, toDate: next.fromDate }
        : next;
    onChange(resolved);
    setOpen(false);
    trigger.current?.focus();
  }

  const text = value.fromDate || value.toDate
    ? [value.fromDate ? formatDateDMY(value.fromDate) : "…", value.toDate ? formatDateDMY(value.toDate) : "…"].join(" – ")
    : resolvedPlaceholder;

  const prevMonthDisabled = minDate
    ? startOfMonth(addMonths(month, -1)) < startOfMonth(minDate)
    : month.getFullYear() <= lowerYear && month.getMonth() === 0;
  const nextMonthDisabled = max
    ? toYmd(addMonths(month, 1)) > max
    : month.getFullYear() >= upperYear && month.getMonth() === 11;

  return (
    <>
      <button type="button" ref={trigger} disabled={disabled}
        aria-label={resolvedLabel + ", " + text}
        aria-invalid={aria["aria-invalid"]}
        aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={toggle}
        className="flex w-full items-center gap-2 rounded-[var(--radius-control)] border border-border bg-surface px-3 py-2.5 text-start text-sm outline-none hover:border-border-strong focus-visible:border-brand focus-visible:shadow-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-50">
        <CalendarDays className="size-4 shrink-0 text-muted-soft" aria-hidden="true" />
        <span className={`min-w-0 flex-1 truncate ${value.fromDate || value.toDate ? "font-medium text-slate-900" : "text-muted"}`}>{text}</span>
        <ChevronDown className="size-4 shrink-0 text-muted-soft" aria-hidden="true" />
      </button>
      {open && style ? createPortal(
        <div ref={panel} id={id} role="dialog" aria-label={resolvedLabel} data-placement={placement} style={style}>
          <div ref={calendar} style={{ maxHeight: "inherit" }}
            className="select-menu scrollbar-thin overflow-x-hidden overflow-y-auto rounded-xl border border-border bg-surface p-3 shadow-[var(--shadow-card)]">
          <div className="grid grid-cols-2 gap-2">
            {([["fromDate", resolvedFromLabel], ["toDate", resolvedToLabel]] as const).map(([key, caption]) => (
              <button key={key} ref={key === "fromDate" ? fromButton : undefined} type="button"
                aria-pressed={boundary === key} onClick={() => setBoundary(key)}
                className="rounded-lg border border-border px-2.5 py-1.5 text-start text-xs aria-pressed:border-brand aria-pressed:bg-brand-soft focus-visible:outline-2 focus-visible:outline-brand">
                <span className="block text-muted">{caption}</span>
                <span className="font-medium">{draft[key] ? formatDateDMY(draft[key]) : ui("datePlaceholder")}</span>
              </button>
            ))}
          </div>
          <div className="my-2 flex items-center justify-between gap-1">
            <Button type="button" size="sm" variant="ghost" icon={ChevronLeft} aria-label={ui("calendarPrevMonth")}
              disabled={prevMonthDisabled}
              onClick={() => setMonth((current) => addMonths(current, -1))} />
            <span className="min-w-0 flex-1 truncate text-center text-sm font-medium">{formatMonth.format(month)}</span>
            <Select aria-label={ui("calendarYear")} size="sm" options={yearOptions} value={String(month.getFullYear())}
              clearable={false} portalContainerRef={panel} menuMinWidth={160} className="w-[5.5rem] shrink-0"
              onChange={(year) => {
                const targetYear = Number(year);
                let targetMonth = month.getMonth();
                if (maxDate && targetYear === maxDate.getFullYear()) {
                  targetMonth = Math.min(targetMonth, maxDate.getMonth());
                }
                if (minDate && targetYear === minDate.getFullYear()) {
                  targetMonth = Math.max(targetMonth, minDate.getMonth());
                }
                setMonth(new Date(targetYear, targetMonth, 1));
              }} />
            <Button type="button" size="sm" variant="ghost" icon={ChevronRight} aria-label={ui("calendarNextMonth")}
              disabled={nextMonthDisabled}
              onClick={() => setMonth((current) => addMonths(current, 1))} />
          </div>
          <div className="grid grid-cols-7 gap-y-0.5">
            {WEEKDAY_KEYS.map((key) => <span key={key} className="py-1 text-center text-xs text-muted">{ui(key)}</span>)}
            {buildMonthGrid(month).map((day) => {
              const ymd = toYmd(day);
              const endpoint = ymd === draft.fromDate || ymd === draft.toDate;
              const inRange = ymd > draft.fromDate && ymd < draft.toDate && Boolean(draft.fromDate);
              const outOfBounds = (min != null && ymd < min) || (max != null && ymd > max);
              const tone = endpoint ? "rounded-md bg-brand font-semibold text-white" : inRange
                ? "bg-brand-soft text-brand-ink"
                : day.getMonth() === month.getMonth() ? "text-slate-800 hover:bg-surface-muted" : "text-muted-soft hover:bg-surface-muted";
              return (
                <button key={ymd} type="button" aria-label={formatDay.format(day)} aria-pressed={endpoint}
                  disabled={outOfBounds} onClick={() => choose(ymd)}
                  className={"h-8 rounded-md text-sm outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-35 " + tone}>
                  {day.getDate()}
                </button>
              );
            })}
          </div>
          <div className={`mt-2 flex items-center gap-2 border-t border-border pt-2 ${clearable ? "justify-between" : "justify-end"}`}>
            {clearable ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => commit({ fromDate: "", toDate: "" })}>{ui("dateClear")}</Button>
            ) : null}
            <Button type="button" size="sm" variant="primary"
              disabled={!clearable && !draft.fromDate && !draft.toDate}
              onClick={() => commit(draft)}>{common("apply")}</Button>
          </div>
          </div>
        </div>, document.body,
      ) : null}
    </>
  );
}
