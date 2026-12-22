"use client";
import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { SearchPickerModal } from "@/components/shared/search";
import { searchDepositAccountsPage } from "@/features/lookups";
import { SAVINGS_DEPOSIT_TYPE } from "@/features/deposits/savings/deposit-account.constants";
import type { DepositAccount } from "@/features/deposits/savings/types/deposit-account.types";

export function AccountPicker({ open, onClose, onSelect, initialKeyword, selectedId }: { open: boolean; onClose: () => void; onSelect: (account: DepositAccount) => void; initialKeyword: string; selectedId: number | null }) {
  const t = useTranslations("savingsClosurePreview");
  const fetchPage = useCallback((params: { keyword: string; page: number; perPage: number }, signal: AbortSignal) =>
    searchDepositAccountsPage({ ...params, depositTypeCd: SAVINGS_DEPOSIT_TYPE }, signal), []);
  return <SearchPickerModal<DepositAccount> open={open} onClose={onClose} title={t("selectAccount")} initialKeyword={initialKeyword} selectedIds={selectedId == null ? [] : [selectedId]} fetchPage={fetchPage} autoLoadOnOpen perPage={50} onSelectSingle={(item) => onSelect(item.raw)} />;
}
