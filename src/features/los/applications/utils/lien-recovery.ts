import { z } from "zod";

const id = z.number().int().positive();
export const lienRecoverySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), application_id: id, deposit_account_id: id }).strict(),
  z.object({ action: z.literal("edit"), application_id: id, deposit_account_id: id, freeze_id: id }).strict(),
  z.object({ action: z.literal("release"), application_id: id, deposit_account_id: id, freeze_id: id }).strict(),
]);
export type LienRecovery = z.infer<typeof lienRecoverySchema>;
export function lienRecoveryKey(scope: string, applicationId: number): string {
  return `mfin.loan.lien-recovery.v1:${scope}:${applicationId}`;
}
