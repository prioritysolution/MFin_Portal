"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { TextField } from "@/components/ui/Form";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { fetchOpeningCustomers } from "./services/opening-deposit-client";
import type { OpeningCustomer } from "./services/opening-deposit.schemas";

export function OpeningCustomerField({
  label,
  type,
  value,
  onSelect,
  onInputChange,
  required = true,
  branchId,
  disabled = false,
}: {
  label: string;
  type: 1 | 2;
  value: string;
  onSelect: (customer: OpeningCustomer) => void;
  onInputChange: (value: string) => void;
  required?: boolean;
  branchId?: number;
  disabled?: boolean;
}) {
  const t = useTranslations("legacyOpening.customerPicker");
  const tAct = useTranslations("legacyOpening.actions");
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [items, setItems] = useState<OpeningCustomer[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [typed, setTyped] = useState<string | null>(null);
  const [lookupState, setLookupState] = useState<
    "idle" | "loading" | "notFound" | "ambiguous" | "error"
  >("idle");
  const onSelectRef = useRef(onSelect);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    if (typed !== null && value !== typed) {
      setTyped(null);
      setLookupState("idle");
    }
  }, [typed, value]);

  useEffect(() => {
    if (typed === null || disabled) return;
    const keyword = typed.trim();
    if (!keyword) {
      setLookupState("idle");
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLookupState("loading");
      try {
        const matches: OpeningCustomer[] = [];
        let current = 1;
        while (true) {
          const result = await fetchOpeningCustomers(
            type,
            keyword,
            current,
            branchId,
            controller.signal,
          );
          if (controller.signal.aborted) return;
          matches.push(
            ...result.data.filter(
              (item) =>
                item.cust_type_cd === type &&
                item.ref_code?.trim().toLocaleLowerCase() === keyword.toLocaleLowerCase(),
            ),
          );
          if (matches.length > 1 || current >= result.meta.last_page || result.data.length === 0) {
            break;
          }
          current += 1;
        }
        if (matches.length === 1) {
          setTyped(null);
          setLookupState("idle");
          onSelectRef.current(matches[0]!);
        } else {
          setLookupState(matches.length > 1 ? "ambiguous" : "notFound");
        }
      } catch {
        if (!controller.signal.aborted) setLookupState("error");
      }
    }, 500);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [typed, type, branchId, disabled]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    setItems([]);
    fetchOpeningCustomers(type, query, page, branchId)
      .then((result) => {
        if (!cancelled) {
          setItems(result.data);
          setTotalPages(Math.max(1, result.meta.last_page));
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : t("loadError"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, type, query, page, reload, branchId, t]);

  function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    setPage(1);
    setQuery(search.trim());
  }

  return (
    <>
      <TextField
        label={label}
        value={value}
        onChange={(next) => {
          setTyped(next);
          setLookupState("idle");
          onInputChange(next);
        }}
        maxLength={150}
        required={required}
        disabled={disabled}
        trailing={
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setTyped(null);
              setLookupState("idle");
              setSearch("");
              setQuery("");
              setPage(1);
              setOpen(true);
            }}
            aria-label={t("searchAria", { label })}
            className="rounded-md p-1.5 text-muted hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-40"
          >
            <Search className="h-4 w-4" />
          </button>
        }
      />
      {lookupState !== "idle" && (
        <p role={lookupState === "error" ? "alert" : "status"} className="mt-1 text-xs text-muted">
          {lookupState === "loading"
            ? t("lookingUp")
            : lookupState === "notFound"
              ? t("notFound")
              : lookupState === "ambiguous"
                ? t("ambiguous")
                : t("lookupError")}
        </p>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={type === 1 ? t("selectGroupTitle") : t("selectCustomerTitle")}
        size="lg"
        confirmOnClose={false}
        confirmOnSave={false}
        footer={
          <Button variant="secondary" onClick={() => setOpen(false)}>
            {tAct("close")}
          </Button>
        }
      >
        <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <TextField label={t("searchByNameOrCode")} value={search} onChange={setSearch} />
          </div>
          <Button type="submit" icon={Search}>
            {tAct("search")}
          </Button>
        </form>
        {loading && (
          <div
            role="status"
            aria-label={type === 1 ? t("loadingGroups") : t("loadingCustomers")}
            className="mt-4 space-y-2"
          >
            {[0, 1, 2].map((row) => (
              <div
                key={row}
                className="flex items-center justify-between gap-3 rounded-lg border border-border p-3"
              >
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-4 w-36 max-w-full" />
                  <Skeleton className="h-3 w-48 max-w-full" />
                </div>
                <Skeleton className="h-8 w-16 shrink-0" rounded="xl" />
              </div>
            ))}
          </div>
        )}
        {error && (
          <p role="alert" className="mt-4 text-sm text-rose-600">
            {error}{" "}
            <button
              type="button"
              className="underline"
              onClick={() => setReload((current) => current + 1)}
            >
              {tAct("tryAgain")}
            </button>
          </p>
        )}
        {!loading && !error && (
          <div className="mt-4 max-h-72 space-y-2 overflow-y-auto">
            {items.length === 0 ? (
              <p className="text-sm text-muted">{t("noMatch")}</p>
            ) : (
              items.map((item) => (
                <div
                  key={`${item.cust_type_cd}-${item.customer_id}`}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border p-3"
                >
                  <div className="min-w-0">
                    <p className="break-words font-medium text-foreground">{item.customer_name}</p>
                    <p className="break-words text-xs text-muted">
                      {item.customer_code || `#${item.customer_id}`}
                      {item.ref_code?.trim()
                        ? ` · ${t("refLabel", { ref: item.ref_code.trim() })}`
                        : ""}
                      {item.branch_name?.trim()
                        ? ` · ${item.branch_name.trim()}`
                        : item.branch_id != null
                          ? ` · ${t("branchNumber", { id: item.branch_id })}`
                          : ""}
                    </p>
                    {item.cust_type_cd === 2 && item.group_id != null && (
                      <p className="mt-1 break-words text-xs text-slate-700">
                        {t("groupPrefix", {
                          group: item.group_name || item.group_code || `#${item.group_id}`,
                        })}
                        {item.group_name && item.group_code ? ` (${item.group_code})` : ""}
                        {item.member_role ? ` · ${item.member_role}` : ""}
                      </p>
                    )}
                    {item.cust_type_cd === 2 && item.group_id === null && (
                      <p className="mt-1 text-xs text-muted">{t("noActiveGroup")}</p>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      onSelect(item);
                      setOpen(false);
                    }}
                  >
                    {tAct("select")}
                  </Button>
                </div>
              ))
            )}
          </div>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={loading || page <= 1}
            onClick={() => setPage((current) => current - 1)}
          >
            {tAct("previous")}
          </Button>
          <span className="self-center text-xs text-muted">
            {t("pageIndicator", { page, totalPages })}
          </span>
          <Button
            size="sm"
            variant="secondary"
            disabled={loading || page >= totalPages}
            onClick={() => setPage((current) => current + 1)}
          >
            {tAct("next")}
          </Button>
        </div>
      </Modal>
    </>
  );
}
