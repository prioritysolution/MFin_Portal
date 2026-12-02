import type { z } from "zod";
import type { acctDefaultDtoSchema } from "@/features/master/acct-default/schemas/acct-default.schema";
import type {
  AcctDefaultSetting,
  AcctDefaultUpdateDto,
  AcctDefaultUpdateInput,
} from "@/features/master/acct-default/types/acct-default.types";

type ParsedDto = z.infer<typeof acctDefaultDtoSchema>;

export function mapAcctDefaultDto(dto: ParsedDto): AcctDefaultSetting {
  return {
    id: dto.id,
    purpose: dto.purpose,
    ledgerId: dto.ledger_id,
    ledgerCode: dto.ledger_code,
    ledgerName: dto.ledger_name,
    ledgerIsActive: dto.ledger_is_active,
    isActive: dto.is_active,
  };
}

export function mapAcctDefaultUpdateToDto(
  input: AcctDefaultUpdateInput,
): AcctDefaultUpdateDto {
  const dto: AcctDefaultUpdateDto = { id: input.id };
  if (input.ledgerId !== undefined) {
    dto.ledger_id = input.ledgerId;
  }
  if (input.isActive !== undefined) {
    dto.is_active = input.isActive;
  }
  return dto;
}
