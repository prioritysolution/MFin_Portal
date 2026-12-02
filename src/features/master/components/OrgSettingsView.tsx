"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  AlertTriangle,
  BookOpen,
  SlidersHorizontal,
  ToggleRight,
} from "lucide-react";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { ModulePageShell } from "@/components/shared/ModulePageShell";
import { SectionTabs } from "@/components/shared/SectionTabs";
import { GlobalSettingsView } from "@/features/master/global-settings";
import { GeneralSettingsView } from "@/features/master/general-settings";
import { DefaultGlSettingsView } from "@/features/master/acct-default";
import { masterModulePages } from "@/lib/modules/module.types";

export type OrgSettingsTabId = "global" | "general" | "default-gl";

const TAB_IDS: readonly OrgSettingsTabId[] = [
  "global",
  "general",
  "default-gl",
];

function normalizeTab(
  value: string | null | undefined,
): OrgSettingsTabId | null {
  if (!value) return null;
  if (TAB_IDS.includes(value as OrgSettingsTabId)) {
    return value as OrgSettingsTabId;
  }
  return null;
}

export type OrgSettingsViewProps = {
  initialTab?: string;
  canEdit: boolean;
};

export function OrgSettingsView({
  initialTab = "global",
  canEdit,
}: OrgSettingsViewProps) {
  const t = useTranslations("master.orgSettings");
  const pageMeta = useMemo(() => masterModulePages.orgSettings.toJSON(), []);

  const tabs = useMemo(
    () => [
      {
        id: "global" as const,
        title: t("tabs.global"),
        description: t("tabs.globalDescription"),
        icon: SlidersHorizontal,
      },
      {
        id: "general" as const,
        title: t("tabs.general"),
        description: t("tabs.generalDescription"),
        icon: ToggleRight,
      },
      {
        id: "default-gl" as const,
        title: t("tabs.defaultGl"),
        description: t("tabs.defaultGlDescription"),
        icon: BookOpen,
      },
    ],
    [t],
  );

  const initialPanel = normalizeTab(initialTab) ?? "global";
  const [activeTab, setActiveTab] = useState<OrgSettingsTabId>(initialPanel);
  const [mountedTabs, setMountedTabs] = useState<OrgSettingsTabId[]>(() => [
    initialPanel,
  ]);
  const [dirtyTabs, setDirtyTabs] = useState<Record<OrgSettingsTabId, boolean>>({
    global: false,
    general: false,
    "default-gl": false,
  });
  const [discardTokens, setDiscardTokens] = useState<
    Record<OrgSettingsTabId, number>
  >({
    global: 0,
    general: 0,
    "default-gl": 0,
  });
  const [pendingTab, setPendingTab] = useState<OrgSettingsTabId | null>(null);

  const hasAnyUnsaved =
    dirtyTabs.global || dirtyTabs.general || dirtyTabs["default-gl"];

  const setTabDirty = useCallback((id: OrgSettingsTabId, dirty: boolean) => {
    setDirtyTabs((prev) =>
      prev[id] === dirty ? prev : { ...prev, [id]: dirty },
    );
  }, []);

  const handleGlobalDirtyChange = useCallback(
    (dirty: boolean) => setTabDirty("global", dirty),
    [setTabDirty],
  );
  const handleGeneralDirtyChange = useCallback(
    (dirty: boolean) => setTabDirty("general", dirty),
    [setTabDirty],
  );
  const handleDefaultGlDirtyChange = useCallback(
    (dirty: boolean) => setTabDirty("default-gl", dirty),
    [setTabDirty],
  );

  function rememberTab(id: OrgSettingsTabId) {
    setMountedTabs((current) =>
      current.includes(id) ? current : [...current, id],
    );
  }

  function switchTab(id: OrgSettingsTabId) {
    setActiveTab(id);
    rememberTab(id);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", id);
    window.history.replaceState(null, "", url.toString());
  }

  useEffect(() => {
    const fromUrl = normalizeTab(
      new URLSearchParams(window.location.search).get("tab"),
    );
    if (fromUrl && fromUrl !== activeTab) {
      setActiveTab(fromUrl);
      rememberTab(fromUrl);
    }

    function onPopState() {
      const tabParam = new URLSearchParams(window.location.search).get("tab");
      const next = normalizeTab(tabParam);
      if (next) {
        setActiveTab(next);
        rememberTab(next);
      }
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only URL hydration
  }, []);

  useEffect(() => {
    if (!hasAnyUnsaved) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasAnyUnsaved]);

  function handleSelectTab(id: OrgSettingsTabId) {
    if (id === activeTab) return;
    if (dirtyTabs[activeTab]) {
      setPendingTab(id);
      return;
    }
    switchTab(id);
  }

  function confirmDiscardAndSwitch() {
    if (!pendingTab) return;
    const leavingTab = activeTab;
    const nextTab = pendingTab;
    setDiscardTokens((prev) => ({
      ...prev,
      [leavingTab]: prev[leavingTab] + 1,
    }));
    setDirtyTabs((prev) => ({ ...prev, [leavingTab]: false }));
    setPendingTab(null);
    switchTab(nextTab);
  }

  const activeTabTitle =
    tabs.find((tab) => tab.id === activeTab)?.title ?? "";

  return (
    <ModulePageShell page={pageMeta}>
      <SectionTabs
        tabs={tabs}
        activeId={activeTab}
        onChange={handleSelectTab}
        label={t("title")}
      />

      {mountedTabs.map((id) => (
        <div
          key={id}
          hidden={id !== activeTab}
          className={id === activeTab ? "content-settle" : undefined}
        >
          {id === "global" ? (
            <GlobalSettingsView
              canEdit={canEdit}
              discardToken={discardTokens.global}
              onDirtyChange={handleGlobalDirtyChange}
            />
          ) : null}
          {id === "general" ? (
            <GeneralSettingsView
              canEdit={canEdit}
              discardToken={discardTokens.general}
              onDirtyChange={handleGeneralDirtyChange}
            />
          ) : null}
          {id === "default-gl" ? (
            <DefaultGlSettingsView
              canEdit={canEdit}
              discardToken={discardTokens["default-gl"]}
              onDirtyChange={handleDefaultGlDirtyChange}
            />
          ) : null}
        </div>
      ))}

      <ConfirmDialog
        open={pendingTab !== null}
        onClose={() => setPendingTab(null)}
        onConfirm={confirmDiscardAndSwitch}
        actionType="custom"
        variant="warning"
        icon={AlertTriangle}
        title={t("unsavedDialog.title")}
        description={t("unsavedDialog.description", { tab: activeTabTitle })}
        confirmLabel={t("unsavedDialog.confirm")}
        cancelLabel={t("unsavedDialog.cancel")}
      />
    </ModulePageShell>
  );
}
