/** Default Accounting Settings (`mst_acct_default`). */

export type AcctDefaultDto = {
  id: number;
  purpose?: string | null;
  ledger_id?: number | null;
  ledger_code?: string | null;
  ledger_name?: string | null;
  ledger_is_active?: boolean | number | string | null;
  is_active?: boolean | number | string | null;
};

export type AcctDefaultSetting = {
  id: number;
  purpose: string;
  ledgerId: number | null;
  ledgerCode: string | null;
  ledgerName: string | null;
  ledgerIsActive: boolean | null;
  isActive: boolean | null;
};

export type AcctDefaultUpdateInput = {
  id: number;
  /** Omit to keep unchanged; `null` to clear mapping; positive integer for active ledger. */
  ledgerId?: number | null;
  /** Omit to keep unchanged; `true` or `false` to change active status. */
  isActive?: boolean;
};

export type AcctDefaultUpdateDto = {
  id: number;
  ledger_id?: number | null;
  is_active?: boolean;
};
