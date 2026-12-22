"use client";

import { useTranslations } from "next-intl";
import { MemberSearch } from "@/features/lookups";
import type { Member } from "@/features/onboarding/member-registration/types/member.types";

const MIN_CHARS = 2;
const RESULT_LIMIT = 50;

type Member360SearchProps = {
  onSelect: (member: Member) => void;
};

export function Member360Search({ onSelect }: Member360SearchProps) {
  const t = useTranslations("onboarding.member360");
  const tPicker = useTranslations("onboarding.shareSubscription");

  return (
    <MemberSearch
      label={t("search.label")}
      hideLabel
      placeholder={t("search.placeholder")}
      size="lg"
      clearOnSelect
      minChars={MIN_CHARS}
      showMinCharsHint
      resultLimit={RESULT_LIMIT}
      includeInactiveMembers
      showBranchFilterInModal
      showStatusFilterInModal
      modalTitle={tPicker("picker.titleMember")}
      modalSubtitle={t("description")}
      pickerButtonLabel={tPicker("picker.titleMember")}
      minCharsMessage={t("search.hint", { count: MIN_CHARS })}
      errorMessage={t("search.failed")}
      onSelect={onSelect}
    />
  );
}
