/** Global Settings; writable IDs are 1–9, 13–19 and 21–24, subject to tenant rules. */

export const GLOBAL_SETTING_MAX_INT32 = 2_147_483_647;
export const GLOBAL_SETTING_GROUP_LIMIT_MAX = 127;

export type GlobalSettingDto = {
  id: number;
  purpose: string;
  value: number;
};

export type GlobalSetting = {
  id: number;
  purpose: string;
  value: number;
};

export type GlobalSettingUpdateInput = {
  id: number;
  value: number;
  default_entry_tab?: number;
};

export type GlobalSettingUpdateDto = {
  id: number;
  value: number;
  default_entry_tab?: number;
};

export type GlobalSettingLanguageDto = {
  value: number;
  code: string;
  name: string;
};

export type GlobalSettingLanguage = {
  value: number;
  code: string;
  name: string;
};
