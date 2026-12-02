export { GlobalSettingsView } from "./components/GlobalSettingsView";
export {
  fetchGlobalSettings,
  fetchGlobalSettingLanguages,
  updateGlobalSetting,
  isGlobalSettingsClientError,
  type GlobalSettingsClientError,
} from "./services/global-settings-client";
export type {
  GlobalSetting,
  GlobalSettingLanguage,
  GlobalSettingUpdateInput,
} from "./types/global-settings.types";
