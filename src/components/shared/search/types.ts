import type { ReactNode } from "react";
import type { BadgeTone } from "@/components/ui/Badge";
import type { SelectOption } from "@/components/ui/Select";

export type SearchResultItem<T = unknown> = {
  id: string | number;
  label: string;
  code?: string | null;
  subtitle?: string | null;
  meta?: string | null;
  group?: string | null;
  badge?: {
    label: string;
    tone?: BadgeTone;
  } | null;
  disabled?: boolean;
  disabledReason?: string | null;
  raw: T;
};

export type SearchPageResult<T = unknown> = {
  items: SearchResultItem<T>[];
  total: number;
  page: number;
  perPage: number;
  lastPage: number;
};

export type ExactLookupOutcome<T = unknown> =
  | { status: "matched"; item: SearchResultItem<T> }
  | { status: "notFound" | "ambiguous" | "excluded" | "incomplete" };

export type SearchFilterDef = {
  key: string;
  label: string;
  value: string;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  searchable?: boolean;
  clearable?: boolean;
  onChange: (value: string) => void;
};

export type SearchItemRenderContext = {
  active: boolean;
  selected: boolean;
  disabled: boolean;
};

export type SearchItemRenderer<T> = (
  item: SearchResultItem<T>,
  context: SearchItemRenderContext,
) => ReactNode;

export function defaultIsExactLookupQuery(term: string): boolean {
  const trimmed = term.trim();
  if (!trimmed) return false;
  return /^#?[A-Za-z0-9/-]*\d[A-Za-z0-9/-]*$/.test(trimmed);
}

export function meetsSearchThreshold(
  term: string,
  minChars = 2,
  isExactLookup: (query: string) => boolean = defaultIsExactLookupQuery,
): boolean {
  const trimmed = term.trim();
  if (!trimmed) return false;
  return trimmed.length >= minChars || isExactLookup(trimmed);
}
