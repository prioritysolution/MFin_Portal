"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

export function CollapsibleCard({ title, children }: { title: string; children: ReactNode }) {
  const t = useTranslations("ui");
  const panelId = useId();
  const [expanded, setExpanded] = useState(false);

  return (
    <Card
      title={title}
      className={expanded ? undefined : "[&>div:first-child]:!mb-0"}
      trailing={
        <Button
          type="button"
          variant="secondary"
          size="sm"
          icon={expanded ? ChevronUp : ChevronDown}
          aria-label={t(expanded ? "collapseCard" : "expandCard", { title })}
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setExpanded((current) => !current)}
        >
          {t(expanded ? "collapse" : "expand")}
        </Button>
      }
    >
      <div id={panelId} hidden={!expanded}>
        {children}
      </div>
    </Card>
  );
}
