"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isAbortError } from "@/hooks";
import { RefreshCw, Save, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Form";
import { Input } from "@/components/ui/Input";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { getStoredAuthUser } from "@/features/auth/utils/auth-user-storage";
import { fetchAcctCategoryList } from "@/features/master/acct-category/services/acct-category-client";
import type { AcctCategory } from "@/features/master/acct-category/types/acct-category.types";
import { fetchAcctHeadList } from "@/features/master/acct-head/services/acct-head-client";
import type { AcctHead } from "@/features/master/acct-head/types/acct-head.types";
import { fetchAcctLedgerList } from "@/features/master/acct-ledger/services/acct-ledger-client";
import type { AcctLedger } from "@/features/master/acct-ledger/types/acct-ledger.types";
import { fetchBranchList } from "@/features/master/branch/services/branch-client";
import type { Branch } from "@/features/master/branch/types/branch.types";
import type { FinYear } from "@/features/master/fin-year";
import {
  deleteOpeningLedgerBalances,
  fetchOpeningLedgerBalances,
  isOpeningLedgerClientError,
  saveOpeningLedgerBalances,
} from "./services/opening-ledger-client";
import type { OpeningLedgerRow } from "./services/opening-ledger.schemas";
import {
  computeTrialBalanceSummary,
  defaultBalanceType,
  isRowDirty,
  normalizeMoney,
  type BalanceNature,
  type EditableLedgerRow,
} from "./general-ledger-opening.utils";

const MONEY_INPUT = /^\d{0,10}(?:\.\d{0,2})?$/;
const MONEY_VALID = /^\d{1,10}(?:\.\d{1,2})?$/;

async function fetchAllPages<T>(
  loader: (
    page: number,
    signal?: AbortSignal,
  ) => Promise<{ items: T[]; meta: { hasMore?: boolean; lastPage?: number } | null }>,
  signal?: AbortSignal,
): Promise<T[]> {
  const all: T[] = [];
  let page = 1;
  while (true) {
    if (signal?.aborted) break;
    const res = await loader(page, signal);
    all.push(...res.items);
    const hasMore = res.meta
      ? Boolean(res.meta.hasMore || (res.meta.lastPage != null && page < res.meta.lastPage))
      : res.items.length === 200;
    if (!hasMore) break;
    if (res.items.length === 0 || page >= 25) throw new Error("Incomplete ledger directory; totals and actions are unavailable.");
    page += 1;
  }
  return all;
}

function rowFromSaved(saved: OpeningLedgerRow, master?: AcctLedger): EditableLedgerRow {
  const rawCategType = saved.categy_type ?? master?.categyType ?? null;
  const normalizedCategType: BalanceNature | null =
    rawCategType === "DR" || rawCategType === "CR" ? rawCategType : null;
  return {
    rowKey: `saved-${saved.id}`,
    savedId: saved.id,
    ledgerId: saved.ledger_id,
    ledgerCode: saved.ledger_code ?? master?.ledgerCode ?? "",
    ledgerName: saved.ledger_name || master?.ledgerName || "",
    ledgerType:
      saved.ledger_type ??
      (master?.ledgerType != null && master.ledgerType !== "" ? Number(master.ledgerType) : null),
    mainhdId: saved.mainhd_id ?? master?.mainhdId ?? null,
    mainhdCode: saved.mainhd_code ?? master?.mainhdCode ?? "",
    mainhdName: saved.mainhd_name ?? master?.mainhdName ?? "",
    categId: saved.categ_id ?? master?.categId ?? null,
    categCode: saved.categ_code ?? master?.categCode ?? "",
    categName: saved.categ_name ?? master?.categName ?? "",
    categyType: normalizedCategType,
    subledgId: saved.subledg_id ?? null,
    subledgCode: saved.subledg_code ?? "",
    subledgName: saved.subledg_name ?? "",
    openBalance: saved.open_balance,
    balanceType: saved.balance_type,
    savedSubledgId: saved.subledg_id ?? null,
    savedBalance: saved.open_balance,
    savedBalanceType: saved.balance_type,
  };
}

function rowFromMaster(ledger: AcctLedger): EditableLedgerRow {
  const rawCategType = (ledger.categyType ?? "").trim().toUpperCase();
  const categyType: BalanceNature | null =
    rawCategType === "DR" || rawCategType === "CR" ? rawCategType : null;
  const defaultNature = defaultBalanceType(categyType, ledger.categName);
  return {
    rowKey: `new-${ledger.ledgerId}`,
    savedId: null,
    ledgerId: ledger.ledgerId,
    ledgerCode: ledger.ledgerCode,
    ledgerName: ledger.ledgerName,
    ledgerType:
      ledger.ledgerType != null && ledger.ledgerType !== "" ? Number(ledger.ledgerType) : null,
    mainhdId: ledger.mainhdId ?? null,
    mainhdCode: ledger.mainhdCode ?? "",
    mainhdName: ledger.mainhdName ?? "",
    categId: ledger.categId ?? null,
    categCode: ledger.categCode ?? "",
    categName: ledger.categName ?? "",
    categyType,
    subledgId: null,
    subledgCode: "",
    subledgName: "",
    openBalance: "",
    balanceType: defaultNature,
    savedSubledgId: null,
    savedBalance: "",
    savedBalanceType: defaultNature,
  };
}

export function GeneralLedgerOpening({
  visible,
  selectedFinYear,
}: {
  visible: boolean;
  selectedFinYear?: FinYear;
}) {
  const t = useTranslations("legacyOpening.gl");
  const tAct = useTranslations("legacyOpening.actions");
  const format = useFormatter();

  const authUser = useMemo(() => getStoredAuthUser(), []);
  const canSwitchBranch = Boolean(authUser?.isHead || authUser?.isAdmin);

  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState<number | null>(() => authUser?.branchId ?? null);

  const [rows, setRows] = useState<EditableLedgerRow[]>([]);
  const [categories, setCategories] = useState<AcctCategory[]>([]);
  const [mainHeads, setMainHeads] = useState<AcctHead[]>([]);

  const [totalDebit, setTotalDebit] = useState(0);
  const [totalCredit, setTotalCredit] = useState(0);
  const [balanceDiff, setBalanceDiff] = useState(0);
  const [savedCount, setSavedCount] = useState(0);

  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedDraftScope, setLoadedDraftScope] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [categoryFilter, setCategoryFilter] = useState("");
  const [mainHeadFilter, setMainHeadFilter] = useState("");
  const [natureFilter, setNatureFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const [selected, setSelected] = useState<string[]>([]);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [busyDelete, setBusyDelete] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<number[] | null>(null);

  const [error, setError] = useToastText();
  const [notice, setNotice] = useToastText();

  const yearId = selectedFinYear?.yearId;
  const scopeReady = loadedDraftScope === `${yearId ?? ""}:${branchId ?? ""}`;
  const loadedBranchesRef = useRef(false);
  const loadedScopeRef = useRef<string | null>(null);
  const loadedDraftScopeRef = useRef<string | null>(null);
  const draftRowsRef = useRef(new Map<string, EditableLedgerRow[]>());
  const rowsRef = useRef(rows);
  useEffect(() => { rowsRef.current = rows; }, [rows]);

  useEffect(() => {
    if (!visible || !canSwitchBranch || loadedBranchesRef.current) return;
    const controller = new AbortController();
    void fetchBranchList({ page: 1, perPage: 200, isActive: 1 }, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        loadedBranchesRef.current = true;
        setBranches(res.items);
        setBranchId((current) => {
          if (current != null && res.items.some((b) => b.branchId === current)) return current;
          return res.items[0]?.branchId ?? current;
        });
      })
      .catch(() => {});
    return () => {
      controller.abort();
    };
  }, [visible, canSwitchBranch]);

  useEffect(() => {
    if (!visible) return;
    if (canSwitchBranch && branchId == null) return;
    if (savingAll || savingKey || busyDelete) return;
    const scopeKey = `${yearId ?? ""}:${branchId ?? ""}:${reloadKey}`;
    if (loadedScopeRef.current === scopeKey) return;
    const draftScope = `${yearId ?? ""}:${branchId ?? ""}`;
    if (loadedDraftScopeRef.current) {
      draftRowsRef.current.set(loadedDraftScopeRef.current, rowsRef.current.filter(isRowDirty));
    }
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);

    const loadSavedBalances = async () => {
      const saved: OpeningLedgerRow[] = [];
      let debit = 0;
      let credit = 0;
      let diff = 0;
      let savedTotal = 0;
      let current = 1;
      while (true) {
        if (controller.signal.aborted) break;
        const res = await fetchOpeningLedgerBalances(
          {
            ...(yearId != null ? { year_id: yearId } : {}),
            ...(branchId != null ? { branch_id: branchId } : {}),
            page: current,
            per_page: 200,
          },
          controller.signal,
        );
        saved.push(...res.items);
        debit = Number(res.meta.total_debit ?? 0);
        credit = Number(res.meta.total_credit ?? 0);
        diff = res.meta.difference != null ? Number(res.meta.difference) : Math.abs(debit - credit);
        savedTotal = res.meta.saved_count ?? res.meta.total;
        const hasMore = res.meta.has_more || current < res.meta.last_page;
        if (!hasMore) break;
        if (res.items.length === 0 || current >= 25) throw new Error("Incomplete opening balances; totals and actions are unavailable.");
        current += 1;
      }
      return { saved, debit, credit, diff, savedTotal };
    };

    void Promise.all([
      fetchAllPages(
        (p, signal) => fetchAcctLedgerList({ isActive: 1, page: p, perPage: 200 }, signal),
        controller.signal,
      ),
      loadSavedBalances(),
      fetchAllPages(
        (p, signal) => fetchAcctCategoryList({ page: p, perPage: 200 }, signal),
        controller.signal,
      ),
      fetchAllPages(
        (p, signal) => fetchAcctHeadList({ isActive: 1, page: p, perPage: 200 }, signal),
        controller.signal,
      ),
    ])
      .then(([ledgers, savedData, loadedCategories, loadedHeads]) => {
        if (controller.signal.aborted) return;
        const ledgerById = new Map(ledgers.map((l) => [l.ledgerId, l]));
        const categoryTypeById = new Map(
          loadedCategories
            .filter((c) => c.categoryType === "DR" || c.categoryType === "CR")
            .map((c) => [c.categId, c.categoryType as BalanceNature]),
        );
        const savedByLedger = new Map<number, OpeningLedgerRow[]>();
        for (const item of savedData.saved) {
          const list = savedByLedger.get(item.ledger_id) ?? [];
          list.push(item);
          savedByLedger.set(item.ledger_id, list);
        }

        const built: EditableLedgerRow[] = [];
        for (const ledger of ledgers) {
          const enrichedLedger =
            !ledger.categyType && ledger.categId != null && categoryTypeById.has(ledger.categId)
              ? { ...ledger, categyType: categoryTypeById.get(ledger.categId)! }
              : ledger;
          const matches = savedByLedger.get(ledger.ledgerId);
          if (matches && matches.length > 0) {
            for (const item of matches) {
              built.push(rowFromSaved(item, enrichedLedger));
            }
          } else {
            built.push(rowFromMaster(enrichedLedger));
          }
        }
        // Preserve any saved row whose ledger was not returned in active ledgers.
        for (const item of savedData.saved) {
          if (!ledgerById.has(item.ledger_id)) {
            built.push(rowFromSaved(item));
          }
        }

        loadedScopeRef.current = scopeKey;
        const drafts = draftRowsRef.current.get(draftScope) ?? [];
        const draftByKey = new Map(drafts.map((row) => [row.rowKey, row]));
        const restored = built.map((row) => {
          const draft = draftByKey.get(row.rowKey);
          if (!draft) return row;
          draftByKey.delete(row.rowKey);
          return { ...row, openBalance: draft.openBalance, balanceType: draft.balanceType, subledgId: draft.subledgId, subledgCode: draft.subledgCode, subledgName: draft.subledgName };
        });
        if (draftByKey.size) throw new Error("A saved ledger changed while edits were pending. Drafts are retained; reconcile before continuing.");
        loadedDraftScopeRef.current = draftScope;
        setLoadedDraftScope(draftScope);
        rowsRef.current = restored;
        setRows(restored);
        setCategories(loadedCategories);
        setMainHeads(loadedHeads);
        setTotalDebit(savedData.debit);
        setTotalCredit(savedData.credit);
        setBalanceDiff(savedData.diff);
        setSavedCount(savedData.savedTotal);
        setRowErrors({});
        setSelected([]);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || isAbortError(err)) return;
        setLoadError(
          isOpeningLedgerClientError(err) || err instanceof Error
            ? err.message
            : t("loadError"),
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [visible, branchId, yearId, canSwitchBranch, reloadKey, t, savingAll, savingKey, busyDelete]);

  const syncTotalsFromApi = useCallback(async () => {
    try {
      const res = await fetchOpeningLedgerBalances({
        ...(yearId != null ? { year_id: yearId } : {}),
        ...(branchId != null ? { branch_id: branchId } : {}),
        page: 1,
        per_page: 1,
      });
      const debit = Number(res.meta.total_debit ?? 0);
      const credit = Number(res.meta.total_credit ?? 0);
      setTotalDebit(debit);
      setTotalCredit(credit);
      setBalanceDiff(
        res.meta.difference != null ? Number(res.meta.difference) : Math.abs(debit - credit),
      );
      setSavedCount(res.meta.saved_count ?? res.meta.total);
    } catch {
      /* Ignore background total refresh failures. */
    }
  }, [branchId, yearId]);

  const money = useCallback(
    (value: number) =>
      format.number(value, {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
    [format],
  );

  const categoryOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const cat of categories) {
      if (cat.categName) seen.set(cat.categName, cat.categName);
    }
    for (const row of rows) {
      if (row.categName) seen.set(row.categName, row.categName);
    }
    return [
      { value: "", label: t("allCategories") },
      ...[...seen.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([value, label]) => ({ value, label })),
    ];
  }, [categories, rows, t]);

  const mainHeadOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const head of mainHeads) {
      if (categoryFilter && head.categName !== categoryFilter) continue;
      if (head.mainhdName) seen.set(head.mainhdName, head.mainhdName);
    }
    for (const row of rows) {
      if (categoryFilter && row.categName !== categoryFilter) continue;
      if (row.mainhdName) seen.set(row.mainhdName, row.mainhdName);
    }
    return [
      { value: "", label: t("allMainHeads") },
      ...[...seen.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([value, label]) => ({ value, label })),
    ];
  }, [mainHeads, rows, categoryFilter, t]);

  const filteredRows = useMemo(() => {
    const kw = search.trim().toLocaleLowerCase();
    return rows.filter((row) => {
      if (categoryFilter && row.categName !== categoryFilter) return false;
      if (mainHeadFilter && row.mainhdName !== mainHeadFilter) return false;
      if (natureFilter && row.balanceType !== natureFilter) return false;
      if (!kw) return true;
      return [
        row.categCode,
        row.categName,
        row.mainhdCode,
        row.mainhdName,
        row.ledgerCode,
        row.ledgerName,
        row.subledgCode,
        row.subledgName,
      ].some((val) => val.toLocaleLowerCase().includes(kw));
    });
  }, [rows, categoryFilter, mainHeadFilter, natureFilter, search]);

  const dirtyRows = useMemo(() => rows.filter(isRowDirty), [rows]);

  const liveSummary = useMemo(() => computeTrialBalanceSummary(rows), [rows]);

  const currentPage = Math.min(page, Math.max(1, Math.ceil(filteredRows.length / pageSize)));
  const pagedRows = useMemo(
    () => filteredRows.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [filteredRows, currentPage, pageSize],
  );

  const selectedSavedIds = useMemo(
    () =>
      selected
        .map((key) => rows.find((r) => r.rowKey === key)?.savedId ?? null)
        .filter((id): id is number => id != null),
    [rows, selected],
  );

  function updateRow(rowKey: string, partial: Partial<EditableLedgerRow>) {
    setRows((current) =>
      current.map((row) => (row.rowKey === rowKey ? { ...row, ...partial } : row)),
    );
    setRowErrors((current) => {
      if (!current[rowKey]) return current;
      const next = { ...current };
      delete next[rowKey];
      return next;
    });
  }

  function validateRow(row: EditableLedgerRow): string | null {
    const trimmed = row.openBalance.trim();
    if (!MONEY_VALID.test(trimmed)) {
      return t("validationBalance");
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0 || num > 9999999999.99) {
      return t("validationBalance");
    }
    const duplicate = rows.some(
      (other) =>
        other.rowKey !== row.rowKey &&
        (other.savedId != null || other.openBalance.trim() !== "") &&
        other.ledgerId === row.ledgerId &&
        (other.subledgId ?? null) === (row.subledgId ?? null),
    );
    if (duplicate) {
      return t("duplicateSubledger");
    }
    return null;
  }

  function applySavedRows(pairs: Array<{ rowKey: string; saved: OpeningLedgerRow }>) {
    const byKey = new Map(pairs.map((p) => [p.rowKey, p.saved]));
    setRows((current) =>
      current.map((item) => {
        const saved = byKey.get(item.rowKey);
        if (!saved) return item;
        return {
          ...item,
          rowKey: `saved-${saved.id}`,
          savedId: saved.id,
          subledgId: saved.subledg_id ?? null,
          subledgCode: saved.subledg_code ?? "",
          subledgName: saved.subledg_name ?? "",
          openBalance: saved.open_balance,
          balanceType: saved.balance_type,
          savedSubledgId: saved.subledg_id ?? null,
          savedBalance: saved.open_balance,
          savedBalanceType: saved.balance_type,
        };
      }),
    );
  }

  async function handleSaveRow(row: EditableLedgerRow) {
    if (!scopeReady || loading || loadError || savingKey || savingAll) return;
    const issue = validateRow(row);
    if (issue) {
      setRowErrors((current) => ({ ...current, [row.rowKey]: issue }));
      setError(issue);
      return;
    }

    setSavingKey(row.rowKey);
    setError("");
    setNotice("");
    const wasNew = row.savedId == null;
    const amountStr = normalizeMoney(row.openBalance.trim());
    const subledgId = row.ledgerType === 1 ? null : (row.subledgId ?? null);

    try {
      const res = await saveOpeningLedgerBalances({
        ...(row.savedId != null ? { id: row.savedId } : {}),
        ...(yearId != null ? { year_id: yearId } : {}),
        ...(branchId != null ? { branch_id: branchId } : {}),
        ledger_id: row.ledgerId,
        subledg_id: subledgId,
        open_balance: amountStr,
        balance_type: row.balanceType,
      });
      const saved = res.items[0];
      if (saved) applySavedRows([{ rowKey: row.rowKey, saved }]);
      setNotice(wasNew ? t("savedAdded") : t("savedUpdated"));
      await syncTotalsFromApi();
    } catch (err) {
      const msg = isOpeningLedgerClientError(err) ? err.message : t("saveError");
      setRowErrors((current) => ({ ...current, [row.rowKey]: msg }));
      setError(msg);
    } finally {
      setSavingKey(null);
    }
  }

  async function handleSaveAllDirty() {
    if (!scopeReady || loading || loadError || savingAll || savingKey || dirtyRows.length === 0) return;

    const validationFailures: Record<string, string> = {};
    for (const row of dirtyRows) {
      const issue = validateRow(row);
      if (issue) validationFailures[row.rowKey] = issue;
    }
    if (Object.keys(validationFailures).length > 0) {
      setRowErrors((current) => ({ ...current, ...validationFailures }));
      setError(Object.values(validationFailures)[0]!);
      return;
    }

    setSavingAll(true);
    setError("");
    setNotice("");
    let totalSaved = 0;

    try {
      for (let offset = 0; offset < dirtyRows.length; offset += 200) {
        const chunk = dirtyRows.slice(offset, offset + 200);
        const res = await saveOpeningLedgerBalances({
          ...(yearId != null ? { year_id: yearId } : {}),
          ...(branchId != null ? { branch_id: branchId } : {}),
          items: chunk.map((row) => ({
            ...(row.savedId != null ? { id: row.savedId } : {}),
            ledger_id: row.ledgerId,
            subledg_id: row.ledgerType === 1 ? null : (row.subledgId ?? null),
            open_balance: normalizeMoney(row.openBalance.trim()),
            balance_type: row.balanceType,
          })),
        });
        const pairs: Array<{ rowKey: string; saved: OpeningLedgerRow }> = [];
        for (const saved of res.items) {
          const match = chunk.find(
            (r) =>
              (r.savedId != null && r.savedId === saved.id) ||
              (r.ledgerId === saved.ledger_id &&
                (r.ledgerType === 1 ? null : (r.subledgId ?? null)) ===
                  (saved.subledg_id ?? null)),
          );
          if (match) pairs.push({ rowKey: match.rowKey, saved });
        }
        applySavedRows(pairs);
        totalSaved += res.count;
      }
      setNotice(t("savedBulk", { count: totalSaved }));
      await syncTotalsFromApi();
    } catch (err) {
      setError(isOpeningLedgerClientError(err) ? err.message : t("saveError"));
    } finally {
      setSavingAll(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete || busyDelete) return;
    setBusyDelete(true);
    setError("");
    setNotice("");
    try {
      const res = await deleteOpeningLedgerBalances(pendingDelete);
      const deletedSet = new Set(res.ids);
      setRows((current) => {
        const next: EditableLedgerRow[] = [];
        for (const item of current) {
          if (item.savedId == null || !deletedSet.has(item.savedId)) {
            next.push(item);
            continue;
          }
          // Keep one clean editable ledger row if no other row exists for this ledger.
          const hasSibling = current.some(
            (other) =>
              other.rowKey !== item.rowKey &&
              other.ledgerId === item.ledgerId &&
              (other.savedId == null || !deletedSet.has(other.savedId)),
          );
          if (!hasSibling && !next.some((other) => other.ledgerId === item.ledgerId)) {
            next.push({
              ...item,
              rowKey: `new-${item.ledgerId}`,
              savedId: null,
              subledgId: null,
              subledgCode: "",
              subledgName: "",
              openBalance: "",
              balanceType: defaultBalanceType(item.categyType, item.categName),
              savedSubledgId: null,
              savedBalance: "",
              savedBalanceType: defaultBalanceType(item.categyType, item.categName),
            });
          }
        }
        return next;
      });
      setSelected([]);
      setPendingDelete(null);
      setNotice(t("deletedNotice", { count: res.deleted_count }));
      await syncTotalsFromApi();
    } catch (err) {
      setError(isOpeningLedgerClientError(err) ? err.message : t("deleteError"));
      setPendingDelete(null);
    } finally {
      setBusyDelete(false);
    }
  }

  const columns: DataTableColumn<EditableLedgerRow>[] = [
    {
      id: "category",
      header: t("columns.category"),
      cell: (row) => (
        <div className="min-w-32">
          <p className="font-medium text-foreground">{row.categName || "—"}</p>
          {row.categCode ? <p className="text-xs text-muted">{row.categCode}</p> : null}
        </div>
      ),
    },
    {
      id: "mainHead",
      header: t("columns.mainHead"),
      cell: (row) => (
        <div className="min-w-36">
          <p className="font-medium text-foreground">{row.mainhdName || "—"}</p>
          {row.mainhdCode ? <p className="text-xs text-muted">{row.mainhdCode}</p> : null}
        </div>
      ),
    },
    {
      id: "ledger",
      header: t("columns.ledger"),
      cell: (row) => (
        <div className="min-w-44">
          <p className="font-medium text-foreground">{row.ledgerName}</p>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
            <span>{row.ledgerCode || `#${row.ledgerId}`}</span>
            {row.ledgerType === 1 ? (
              <Badge tone="neutral" caps={false}>
                {t("cashTag")}
              </Badge>
            ) : null}
          </div>
        </div>
      ),
    },
    {
      id: "balance",
      header: t("columns.openingBalance"),
      align: "end",
      cell: (row) => {
        const err = rowErrors[row.rowKey];
        return (
          <div className="min-w-36">
            <Input
              type="text"
              inputMode="decimal"
              aria-label={`${row.ledgerName} ${t("columns.openingBalance")}`}
              aria-invalid={Boolean(err)}
              placeholder="0.00"
              value={row.openBalance}
              disabled={savingKey === row.rowKey || savingAll}
              className="py-1.5 text-right font-mono tabular-nums"
              onChange={(event) => {
                const next = event.target.value;
                if (next === "" || MONEY_INPUT.test(next)) {
                  updateRow(row.rowKey, { openBalance: next });
                }
              }}
            />
            {err ? <p className="mt-1 text-left text-xs text-rose-600">{err}</p> : null}
          </div>
        );
      },
    },
    {
      id: "nature",
      header: t("columns.balanceType"),
      cell: (row) => (
        <Badge tone={row.balanceType === "CR" ? "violet" : "info"}>
          {row.balanceType === "CR" ? t("creditShort") : t("debitShort")}
        </Badge>
      ),
    },
    {
      id: "status",
      header: t("columns.status"),
      cell: (row) => {
        const dirty = isRowDirty(row);
        if (dirty) {
          return (
            <Badge tone="warning" caps={false}>
              {t("statusModified")}
            </Badge>
          );
        }
        if (row.savedId != null) {
          return (
            <Badge tone="success" caps={false}>
              {t("statusSaved")}
            </Badge>
          );
        }
        return (
          <Badge tone="neutral" caps={false}>
            {t("statusNotSet")}
          </Badge>
        );
      },
    },
  ];

  const selectedBranchLabel =
    branches.find((b) => b.branchId === branchId)?.branchName ||
    authUser?.branchName ||
    (branchId != null ? `#${branchId}` : "—");

  return (
    <div hidden={!visible} className="space-y-4">
      <PageToast message={error} tone="error" />
      <PageToast message={notice} />

      <FilterPanel
        onReset={() => {
          setCategoryFilter("");
          setMainHeadFilter("");
          setNatureFilter("");
          setSearch("");
          setPage(1);
        }}
      >
        {canSwitchBranch ? (
          <SelectField
            label={t("branch")}
            value={branchId != null ? String(branchId) : ""}
            clearable={false}
            options={branches.map((b) => ({
              value: String(b.branchId),
              label: `${b.branchCode} · ${b.branchName}`,
            }))}
            onChange={(val) => {
              setBranchId(val ? Number(val) : null);
              setPage(1);
            }}
          />
        ) : (
          <TextField label={t("branch")} value={selectedBranchLabel} readOnly />
        )}
        <SelectField
          label={t("columns.category")}
          value={categoryFilter}
          options={categoryOptions}
          onChange={(val) => {
            setCategoryFilter(val);
            setMainHeadFilter("");
            setPage(1);
          }}
        />
        <SelectField
          label={t("columns.mainHead")}
          value={mainHeadFilter}
          options={mainHeadOptions}
          onChange={(val) => {
            setMainHeadFilter(val);
            setPage(1);
          }}
        />
        <SelectField
          label={t("columns.balanceType")}
          value={natureFilter}
          searchable={false}
          options={[
            { value: "", label: t("allTypes") },
            { value: "DR", label: t("debitOption") },
            { value: "CR", label: t("creditOption") },
          ]}
          onChange={(val) => {
            setNatureFilter(val);
            setPage(1);
          }}
        />
        <TextField
          label={t("search")}
          value={search}
          maxLength={150}
          placeholder={t("searchPlaceholder")}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
        />
      </FilterPanel>

      <DataTable
        title={t("tableTitle")}
        description={loadError || loading || !scopeReady ? "" : t("tableDescription", {
          saved: savedCount,
          debit: money(totalDebit),
          credit: money(totalCredit),
          diff: money(balanceDiff),
        })}
        data={loadError || loading || !scopeReady ? [] : pagedRows}
        columns={columns}
        getRowKey={(row) => row.rowKey}
        loading={loading}
        error={Boolean(loadError)}
        errorMessage={loadError ?? undefined}
        onRetry={() => setReloadKey((v) => v + 1)}
        emptyTitle={t("emptyTitle")}
        emptyMessage={t("emptyMessage")}
        minWidth="880px"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={RefreshCw}
              disabled={loading || savingAll}
              onClick={() => setReloadKey((v) => v + 1)}
            >
              {t("refresh")}
            </Button>
            <Button
              type="button"
              size="sm"
              icon={Save}
              loading={savingAll}
              disabled={loading || !scopeReady || Boolean(loadError) || savingAll || dirtyRows.length === 0}
              onClick={() => void handleSaveAllDirty()}
            >
              {t("saveAll", { count: dirtyRows.length })}
            </Button>
          </div>
        }
        selection={{
          getRowKey: (row) => row.rowKey,
          selectedKeys: selected,
          onSelectionChange: setSelected,
        }}
        rowActions={{
          render: (row) => {
            const dirty = isRowDirty(row);
            return (
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant={dirty ? "primary" : "secondary"}
                  icon={Save}
                  loading={savingKey === row.rowKey}
                  disabled={!dirty || savingAll || (savingKey !== null && savingKey !== row.rowKey)}
                  aria-label={t("saveRowAria", { ledger: row.ledgerName })}
                  onClick={() => void handleSaveRow(row)}
                >
                  {t("save")}
                </Button>
                {row.savedId != null ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    icon={Trash2}
                    disabled={busyDelete || savingAll}
                    aria-label={t("deleteAria", { ledger: row.ledgerName })}
                    onClick={() => setPendingDelete([row.savedId!])}
                  />
                ) : null}
              </div>
            );
          },
        }}
        pagination={{
          page: currentPage,
          pageSize,
          total: filteredRows.length,
          pageSizeOptions: [20, 50, 100, 200],
          onPageChange: (value) => {
            setPage(value);
            setSelected([]);
          },
          onPageSizeChange: (value) => {
            setPageSize(value);
            setPage(1);
            setSelected([]);
          },
        }}
      />

      {!loading && !loadError && scopeReady && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <Button
          type="button"
          variant="danger"
          icon={Trash2}
          disabled={selectedSavedIds.length === 0 || selectedSavedIds.length > 200 || busyDelete}
          onClick={() => setPendingDelete(selectedSavedIds)}
        >
          {tAct("deleteSelected", { count: selectedSavedIds.length })}
        </Button>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <span className="text-xs text-muted">{t("liveSummaryHint")}</span>
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-muted">{t("liveEnteredLabel")}</span>
            <span className="font-semibold tabular-nums text-foreground">
              {liveSummary.entered}/{liveSummary.total}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-muted">{t("liveDebitLabel")}</span>
            <span className="font-mono font-semibold tabular-nums text-blue-700">
              {money(liveSummary.debit)}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-muted">{t("liveCreditLabel")}</span>
            <span className="font-mono font-semibold tabular-nums text-violet-700">
              {money(liveSummary.credit)}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-muted">{t("liveDiffLabel")}</span>
            <span className="font-mono font-semibold tabular-nums text-foreground">
              {money(liveSummary.diff)}
            </span>
            {liveSummary.diff === 0 && (liveSummary.debit > 0 || liveSummary.credit > 0) ? (
              <Badge tone="success" caps={false}>
                {t("liveBalanced")}
              </Badge>
            ) : liveSummary.higherSide ? (
              <Badge tone="warning" caps={false}>
                {liveSummary.higherSide === "DR" ? t("debitShort") : t("creditShort")}
              </Badge>
            ) : null}
          </div>
        </div>
      </div>}

      <ConfirmDialog
        open={pendingDelete !== null}
        onClose={() => {
          if (!busyDelete) setPendingDelete(null);
        }}
        onConfirm={() => void confirmDelete()}
        actionType="delete"
        title={t("deleteTitle")}
        description={t("deleteDesc", { count: pendingDelete?.length ?? 0 })}
        confirmLabel={tAct("delete")}
        loading={busyDelete}
      />
    </div>
  );
}
