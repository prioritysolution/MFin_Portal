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

export function DateRangePicker({ label, fromLabel, toLabel, placeholder, value, max, onChange }: {
  label: string;
  fromLabel: string;
  toLabel: string;
  placeholder: string;
  value: DateRange;
  max: string;
  onChange: (value: DateRange) => void;
}) {
  const locale = useLocale();
  const ui = useTranslations("ui");
  const common = useTranslations("common");
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const fromButton = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState<CSSProperties>();
  const [draft, setDraft] = useState(value);
  const [boundary, setBoundary] = useState<Boundary>("fromDate");
  const maxDate = parseYmd(max) ?? new Date();
  const [month, setMonth] = useState(() => startOfMonth(maxDate));
  const formatMonth = new Intl.DateTimeFormat(locale, { month: "long" });
  const formatDay = new Intl.DateTimeFormat(locale, { dateStyle: "full" });
  const yearOptions = Array.from({ length: 121 }, (_, offset) => {
    const year = String(maxDate.getFullYear() - offset);
    return { value: year, label: year };
  });

  useEffect(() => {
    if (!open) return;
    function place() {
      const box = trigger.current?.getBoundingClientRect();
      if (!box) return;
      const width = Math.min(320, window.innerWidth - 16);
      const below = window.innerHeight - box.bottom - 14;
      const above = box.top - 14;
      const height = panel.current?.scrollHeight ?? 406;
      const down = below >= height || below >= above;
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
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open]);

  function toggle() {
    if (!open) {
      setDraft(value);
      setBoundary("fromDate");
      setMonth(startOfMonth(parseYmd(value.fromDate || value.toDate) ?? maxDate));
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
    onChange(next);
    setOpen(false);
    trigger.current?.focus();
  }

  const text = value.fromDate || value.toDate
    ? [value.fromDate ? formatDateDMY(value.fromDate) : "…", value.toDate ? formatDateDMY(value.toDate) : "…"].join(" – ")
    : placeholder;

  return (
    <>
      <button type="button" ref={trigger} aria-label={label + ", " + text}
        aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={toggle}
        className="flex w-full items-center gap-2 rounded-[var(--radius-control)] border border-border bg-surface px-3 py-2.5 text-start text-sm outline-none hover:border-border-strong focus-visible:border-brand focus-visible:shadow-[var(--focus-ring)]">
        <CalendarDays className="size-4 shrink-0 text-muted-soft" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{text}</span>
        <ChevronDown className="size-4 shrink-0 text-muted-soft" aria-hidden="true" />
      </button>
      {open && style ? createPortal(
        <div ref={panel} id={id} role="dialog" aria-label={label} style={style}
          className="overflow-y-auto rounded-xl border border-border bg-surface p-3 shadow-[var(--shadow-card)]">
          <div className="grid grid-cols-2 gap-2">
            {([["fromDate", fromLabel], ["toDate", toLabel]] as const).map(([key, caption]) => (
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
              disabled={month.getFullYear() <= maxDate.getFullYear() - 120 && month.getMonth() === 0}
              onClick={() => setMonth((current) => addMonths(current, -1))} />
            <span className="min-w-0 flex-1 truncate text-center text-sm font-medium">{formatMonth.format(month)}</span>
            <Select aria-label={ui("calendarYear")} size="sm" options={yearOptions} value={String(month.getFullYear())}
              clearable={false} portalContainerRef={panel} className="w-[5.5rem]"
              onChange={(year) => setMonth(new Date(Number(year), Number(year) === maxDate.getFullYear()
                ? Math.min(month.getMonth(), maxDate.getMonth()) : month.getMonth(), 1))} />
            <Button type="button" size="sm" variant="ghost" icon={ChevronRight} aria-label={ui("calendarNextMonth")}
              disabled={toYmd(addMonths(month, 1)) > max}
              onClick={() => setMonth((current) => addMonths(current, 1))} />
          </div>
          <div className="grid grid-cols-7 gap-y-0.5">
            {WEEKDAY_KEYS.map((key) => <span key={key} className="py-1 text-center text-xs text-muted">{ui(key)}</span>)}
            {buildMonthGrid(month).map((day) => {
              const ymd = toYmd(day);
              const endpoint = ymd === draft.fromDate || ymd === draft.toDate;
              const inRange = ymd > draft.fromDate && ymd < draft.toDate && Boolean(draft.fromDate);
              const tone = endpoint ? "rounded-md bg-brand font-semibold text-white" : inRange
                ? "bg-brand-soft text-brand-ink"
                : day.getMonth() === month.getMonth() ? "text-slate-800 hover:bg-surface-muted" : "text-muted-soft hover:bg-surface-muted";
              return (
                <button key={ymd} type="button" aria-label={formatDay.format(day)} aria-pressed={endpoint}
                  disabled={ymd > max} onClick={() => choose(ymd)}
                  className={"h-8 rounded-md text-sm outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-35 " + tone}>
                  {day.getDate()}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => commit({ fromDate: "", toDate: "" })}>{ui("dateClear")}</Button>
            <Button type="button" size="sm" variant="primary" onClick={() => commit(draft)}>{common("apply")}</Button>
          </div>
        </div>, document.body,
      ) : null}
    </>
  );
}
