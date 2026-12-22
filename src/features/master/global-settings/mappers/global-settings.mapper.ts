import type { z } from "zod";
import type { globalSettingDtoSchema } from "@/features/master/global-settings/schemas/global-settings.schema";
import type {
  GlobalSetting,
  GlobalSettingUpdateDto,
  GlobalSettingUpdateInput,
} from "@/features/master/global-settings/types/global-settings.types";

type ParsedDto = z.infer<typeof globalSettingDtoSchema>;

export function mapGlobalSettingDto(dto: ParsedDto): GlobalSetting {
  return {
    id: dto.id,
    purpose: dto.purpose,
    value: dto.value,
  };
}

export function mapGlobalSettingUpdateToDto(
  input: GlobalSettingUpdateInput,
): GlobalSettingUpdateDto {
  return {
    id: input.id,
    value: input.value,
    ...(input.default_entry_tab != null ? { default_entry_tab: input.default_entry_tab } : {}),
  };
}
