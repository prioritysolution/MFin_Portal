import type { QueuedDepositFreeze } from "../../schemas/loan-deposit-freeze.schema";
import type { LoanApplicationDepositFreeze, LoanApplicationDetail } from "../../types/los.types";

export function isActiveDepositLien(lien: Pick<LoanApplicationDepositFreeze, "release_date" | "freeze_status" | "freeze_status_cd">): boolean {
  if (lien.release_date) return false;
  const status = lien.freeze_status?.trim().toLowerCase();
  if (status === "released") return false;
  return status === "active" || status === "applied" || Number(lien.freeze_status_cd) === 1;
}

export function atomicDepositLiensMatch(detail: Pick<LoanApplicationDetail, "application_id" | "deposit_freezes">, liens?: QueuedDepositFreeze[]): boolean {
  if (!liens?.length) return true;
  const saved = detail.deposit_freezes;
  if (!Array.isArray(saved)) return false;
  return liens.every((item) => saved.some((row) =>
    row.loan_application_id === detail.application_id
    && row.deposit_account_id === item.deposit_account_id
    && Number(row.freeze_type_cd) === item.freeze_type_cd
    && isActiveDepositLien(row)
    && (item.freeze_type_cd === 1 || Number(row.freeze_amount) === Number(item.freeze_amount)),
  ));
}
