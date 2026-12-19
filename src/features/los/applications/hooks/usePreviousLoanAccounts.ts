"use client";
import { useEffect, useState } from "react";
import { fetchLoanAccounts } from "@/features/lms/loan-accounts/services/loan-account-client";
import type { LoanAccount } from "@/features/lms/loan-accounts/types/loan-account.types";

export async function loadPreviousLoanAccounts(memberId: number, signal?: AbortSignal): Promise<LoanAccount[]> {
 const items: LoanAccount[] = []; let page = 1;
 while (true) {
  const result = await fetchLoanAccounts({ memberId, page, perPage:50 }, signal);
  items.push(...result.items);
  if (!result.meta) { if (result.items.length >= 50) throw new Error("Incomplete account list"); break; }
  if (page >= result.meta.lastPage) break;
  page++;
 }
 return items.filter((account) => account.custTypeCd === 2 && account.custIdPrimary === memberId && account.loanAccountId > 0 && account.statusCd === 1 && account.reportedPrincipalOutstanding != null && account.reportedPrincipalOutstanding >= 0);
}

export function usePreviousLoanAccounts(memberId: number | null) {
 const [state, setState] = useState<{id:number; items:LoanAccount[]; error:boolean} | null>(null);
 useEffect(() => {
  if (!memberId) return;
  const controller = new AbortController();
  loadPreviousLoanAccounts(memberId, controller.signal).then((items) => { if (!controller.signal.aborted) setState({id:memberId, items, error:false}); }).catch(() => { if (!controller.signal.aborted) setState({id:memberId, items:[], error:true}); });
  return () => controller.abort();
 }, [memberId]);
 return { items:state?.id === memberId ? state.items : [], loading:Boolean(memberId && state?.id !== memberId), error:Boolean(memberId && state?.id === memberId && state.error) };
}
