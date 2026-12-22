import { resolveDepositAccountRef } from "@/features/deposits/savings/services/deposit-account.service";
import { getSessionUser } from "@/lib/auth/session";
import { financialCapabilitiesForPage, usesDirectSavingsWrites } from "@/lib/api/verified-financial-writes";
import { resolveRecordPage } from "@/lib/navigation/record-page";
import { SAVINGS_DEPOSITS_PATH } from "@/lib/navigation/savings-deposits-path";
import type { GroupCollectionType } from "../types/savings-group-collection.types";
import { SavingsTransactionView } from "./SavingsTransactionView";

export type SavingsTransactionPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function SavingsTransactionPage({
  searchParams,
  transactionType,
}: SavingsTransactionPageProps & { transactionType: GroupCollectionType }) {
  const { account, account_id: legacyAccount, ...rest } = await searchParams;
  const code = account ?? legacyAccount;
  const path = transactionType === 1 ? SAVINGS_DEPOSITS_PATH : "/deposits/savings-withdrawal";
  const id = code
    ? await resolveRecordPage({
        code,
        resolve: resolveDepositAccountRef,
        href: (value) => `${path}?${new URLSearchParams({ account: value })}`,
        keep: rest,
      })
    : null;
  const user = await getSessionUser();
  const directSavings = Boolean(user && usesDirectSavingsWrites(user.orgSchema));
  const capabilities = user && !directSavings ? await financialCapabilitiesForPage() : null;
  return (
    <SavingsTransactionView
      key={`${transactionType}:${id ?? "all"}`}
      transactionType={transactionType}
      writesEnabled={directSavings || capabilities?.savings_transaction_writes === true}
      recoveryScope={user ? `${user.orgId}:${user.userId}` : null}
      initialAccountId={id}
      reportContext={{
        orgName: user?.legalName || user?.orgDisplayName || "",
        branchName: user?.branchName ?? "",
        branchCode: user?.branchCode ?? "",
        printedBy: user?.userName ?? "",
      }}
    />
  );
}
