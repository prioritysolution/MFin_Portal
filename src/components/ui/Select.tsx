"use client";

import {
  useEffect,
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { Check, ChevronDown, Search, X } from "lucide-react";

export type SelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
  /** Stable list identity when two options share the same value. */
  id?: string;
};

type SelectProps = {
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  size?: "sm" | "md";
  /** In-menu search. On for every dropdown unless set to false. */
  searchable?: boolean;
  /** Show a clear control once a value is selected. */
  clearable?: boolean;
  searchPlaceholder?: string;
  emptyMessage?: string;
  className?: string;
  /** Optional portal host for dropdowns nested in another popover. */
  portalContainerRef?: RefObject<HTMLElement | null>;
  /** Minimum dropdown width in pixels when the trigger is compact. */
  menuMinWidth?: number;
  /** Expand the dropdown menu to fit long option labels up to the viewport width. */
  menuFitContent?: boolean;
  /** Delegate search and pagination to a remote data source. */
  onSearchChange?: (query: string) => void;
  onReachEnd?: () => void;
  /** Called when the menu is opened, including by keyboard. */
  onOpen?: () => void;
  /** Accessible name when used without a wrapping label. */
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  id?: string;
};

const MAX_MENU_HEIGHT = 320;

/**
 * Project-styled dropdown (listbox). Use instead of native <select>
 * for consistent UI across Master and app pages.
 */
export function Select({
  options,
  value,
  onChange,
  placeholder,
  disabled = false,
  size = "md",
  searchable = true,
  clearable = true,
  searchPlaceholder,
  emptyMessage,
  className = "",
  id,
  portalContainerRef,
  menuMinWidth,
  menuFitContent = false,
  onSearchChange,
  onReachEnd,
  onOpen,
  ...aria
}: SelectProps) {
  const t = useTranslations("ui");
  const resolvedPlaceholder = placeholder ?? t("selectPlaceholder");
  const resolvedSearchPlaceholder = searchPlaceholder ?? t("selectSearch");
  const resolvedEmptyMessage = emptyMessage ?? t("selectEmpty");
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const shouldScrollActiveRef = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [placement, setPlacement] = useState<"bottom" | "top">("bottom");
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const [portalHost, setPortalHost] = useState<HTMLElement | null>(null);

  const enableSearch = searchable;
  const canClear = clearable && !disabled && value !== "";

  const selected = options.find((option) => option.value === value);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || onSearchChange) return options;
    return options.filter((option) =>
      option.label.toLowerCase().includes(q),
    );
  }, [options, query, onSearchChange]);

  useEffect(() => { onSearchChange?.(query); }, [query, onSearchChange]);

  const placeMenu = useCallback((): { style: CSSProperties; placement: "bottom" | "top" } | null => {
    const trigger = triggerRef.current?.getBoundingClientRect();
    if (!trigger) return null;
    const gap = 6;
    const spaceBelow = window.innerHeight - trigger.bottom - gap - 8;
    const spaceAbove = trigger.top - gap - 8;
    const measuredHeight = listRef.current ? (searchBoxRef.current?.offsetHeight ?? 0) + listRef.current.scrollHeight + 2 : MAX_MENU_HEIGHT;
    const desiredHeight = Math.min(MAX_MENU_HEIGHT, measuredHeight);
    const openBelow = spaceBelow >= desiredHeight || spaceBelow >= spaceAbove;
    const maxHeight = Math.max(0, Math.min(MAX_MENU_HEIGHT, openBelow ? spaceBelow : spaceAbove));
    const menuHeight = Math.min(desiredHeight, maxHeight);
    const top = openBelow ? trigger.bottom + gap : Math.max(8, trigger.top - gap - menuHeight);
    const maxMenuWidth = Math.max(0, window.innerWidth - 16);
    const minMenuWidth = Math.min(Math.max(trigger.width, menuMinWidth ?? 0), maxMenuWidth);
    const renderedWidth =
      menuFitContent && menuRef.current
        ? Math.min(maxMenuWidth, Math.max(minMenuWidth, Math.ceil(menuRef.current.getBoundingClientRect().width)))
        : minMenuWidth;
    const left = Math.max(8, Math.min(trigger.left, window.innerWidth - renderedWidth - 8));
    const widthStyle: CSSProperties = menuFitContent
      ? { minWidth: minMenuWidth, maxWidth: maxMenuWidth, width: "max-content" }
      : { width: minMenuWidth };
    return {
      placement: openBelow ? "bottom" : "top",
      style: {
        position: "fixed",
        left,
        ...widthStyle,
        top,
        maxHeight,
        zIndex: 240,
      },
    };
  }, [menuMinWidth, menuFitContent]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
      setQuery("");
    }
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        setQuery("");
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !enableSearch) return;
    const frame = requestAnimationFrame(() => searchRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open, enableSearch]);

  useEffect(() => {
    if (!open) return;
    function place() {
      const next = placeMenu();
      if (next) {
        setMenuStyle(next.style);
        setPlacement(next.placement);
      }
    }
    place();
    const frame = requestAnimationFrame(place);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, filtered.length, query, placeMenu]);

  useEffect(() => {
    if (!open || !shouldScrollActiveRef.current) return;
    shouldScrollActiveRef.current = false;
    const frame = requestAnimationFrame(() => {
      optionRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, activeIndex]);

  function openMenu() {
    if (disabled) return;
    setPortalHost(portalContainerRef?.current ?? document.body);
    const next = placeMenu();
    if (next) {
      setMenuStyle(next.style);
      setPlacement(next.placement);
    }
    const selectedIdx = options.findIndex((option) => option.value === value);
    shouldScrollActiveRef.current = selectedIdx > 0;
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);
    setQuery("");
    onOpen?.();
    setOpen(true);
  }

  function choose(next: string) {
    onChange(next);
    setOpen(false);
    setQuery("");
    rootRef.current?.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function clearSelection() {
    onChange("");
    setOpen(false);
    setQuery("");
    rootRef.current?.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function onTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (open) {
      onListKeyDown(event);
      return;
    }
    if (
      event.key === "ArrowDown" ||
      event.key === "Enter" ||
      event.key === " "
    ) {
      event.preventDefault();
      openMenu();
    }
  }

  function onListKeyDown(
    event: KeyboardEvent<HTMLDivElement | HTMLInputElement | HTMLButtonElement>,
  ) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (activeIndex >= filtered.length - 1) onReachEnd?.();
      shouldScrollActiveRef.current = true;
      setActiveIndex((index) =>
        Math.min(index + 1, Math.max(filtered.length - 1, 0)),
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      shouldScrollActiveRef.current = true;
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const option = filtered[activeIndex];
      if (option && !option.disabled) choose(option.value);
    } else if (event.key === "Home") {
      event.preventDefault();
      shouldScrollActiveRef.current = true;
      setActiveIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      shouldScrollActiveRef.current = true;
      setActiveIndex(Math.max(filtered.length - 1, 0));
      onReachEnd?.();
    }
  }

  return (
    <div ref={rootRef} className={`relative ${className}`.trim()}>
      <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        id={id}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={aria["aria-label"]}
        aria-invalid={aria["aria-invalid"]}
        aria-describedby={aria["aria-describedby"]}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={onTriggerKeyDown}
        className={`relative flex w-full items-center justify-between gap-2 border border-border bg-surface text-left text-sm font-medium text-slate-900 outline-none transition hover:border-border-strong focus:border-brand focus:bg-surface focus:shadow-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-50 ${
          size === "sm"
            ? "rounded-lg py-1.5"
            : "rounded-[var(--radius-control)] py-2.5"
        } ${canClear ? "ps-3 pe-16" : "ps-3 pe-8"} ${
          open ? "border-brand bg-surface shadow-[var(--focus-ring)]" : ""
        }`}
      >
        <span
          className={`min-w-0 flex-1 truncate ${
            selected ? "font-medium text-slate-900" : "font-normal text-muted"
          }`}
        >
          {selected?.label ?? resolvedPlaceholder}
        </span>
        <ChevronDown
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted-soft transition ${
            size === "sm" ? "right-2 h-3.5 w-3.5" : "right-3 h-4 w-4"
          } ${open ? "rotate-180" : ""}`}
        />
      </button>
      {canClear ? (
        <button
          type="button"
          aria-label={t("selectClear")}
          onClick={clearSelection}
          className={`absolute top-1/2 flex -translate-y-1/2 items-center justify-center rounded-full text-muted-soft transition hover:bg-surface hover:text-slate-800 ${
            size === "sm" ? "right-7 h-5 w-5" : "right-8 h-6 w-6"
          }`}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      ) : null}
      </div>

      {open && menuStyle.position === "fixed" && typeof document !== "undefined"
        ? createPortal(
        <div
          ref={menuRef}
          id={listId}
          role="listbox"
          tabIndex={-1}
          data-placement={placement}
          onKeyDown={onListKeyDown}
          style={menuStyle}
          className="select-menu flex flex-col overflow-hidden rounded-[var(--radius-control)] border border-border bg-surface shadow-[var(--shadow-card)]"
        >
          {enableSearch ? (
            <div ref={searchBoxRef} className="shrink-0 border-b border-border bg-surface p-2">
              <label className="relative block">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-soft" />
                <input autoComplete="off"
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setActiveIndex(0);
                  }}
                  onKeyDown={onListKeyDown}
                  placeholder={resolvedSearchPlaceholder}
                  aria-label={resolvedSearchPlaceholder}
                  className="w-full rounded-lg border border-border bg-surface py-2 pr-8 pl-8 text-xs font-medium text-slate-900 outline-none placeholder:font-normal placeholder:text-muted-soft focus:border-brand focus:shadow-[var(--focus-ring)]"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label={t("selectClear")}
                    onClick={() => {
                      setQuery("");
                      setActiveIndex(0);
                      searchRef.current?.focus();
                    }}
                    className="absolute top-1/2 right-2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-muted-soft hover:text-slate-800"
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
              </label>
            </div>
          ) : null}

          <ul
            ref={listRef}
            onScroll={(event) => {
              const element = event.currentTarget;
              if (element.scrollHeight - element.scrollTop - element.clientHeight < 40) onReachEnd?.();
            }}
            className={`scrollbar-thin min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain p-1.5 ${
              menuFitContent ? "[scrollbar-gutter:stable]" : ""
            }`.trim()}
          >
            {filtered.length === 0 ? (
              <li className="px-2.5 py-2 text-xs text-muted">{resolvedEmptyMessage}</li>
            ) : (
              filtered.map((option, index) => {
                const isSelected = option.value === value;
                const isActive = index === activeIndex;
                return (
                  <li key={option.id ?? `${option.value}-${index}`}>
                    <button
                      ref={(node) => {
                        optionRefs.current[index] = node;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={option.disabled}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => {
                        if (!option.disabled) choose(option.value);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors duration-100 disabled:cursor-not-allowed disabled:opacity-40 ${
                        isSelected
                          ? "bg-brand-soft font-semibold text-brand-ink"
                          : isActive
                            ? "bg-surface-muted text-slate-800"
                            : "text-slate-700 hover:bg-surface-muted"
                      }`}
                    >
                      <span
                        className={`min-w-0 ${
                          menuFitContent ? "whitespace-normal break-words leading-snug" : "truncate"
                        }`}
                      >
                        {option.label}
                      </span>
                      {isSelected ? (
                        <Check className="h-3.5 w-3.5 shrink-0 text-brand-ink" />
                      ) : null}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>,
        portalHost ?? document.body,
      )
        : null}
    </div>
  );
}
