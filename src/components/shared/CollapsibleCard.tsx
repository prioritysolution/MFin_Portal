"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

export function CollapsibleCard({ title, actions, children, defaultExpanded = false, expanded: controlledExpanded, onExpandedChange }: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  defaultExpanded?: boolean;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
}) {
  const t = useTranslations("ui");
  const panelId = useId();
  const [localExpanded, setExpanded] = useState(defaultExpanded);
  const expanded = controlledExpanded ?? localExpanded;

  return (
    <Card
      title={title}
      className={expanded ? undefined : "[&>div:first-child]:!mb-0"}
      trailing={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {expanded ? actions : null}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={expanded ? ChevronUp : ChevronDown}
            aria-label={t(expanded ? "collapseCard" : "expandCard", { title })}
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={() => {
              if (controlledExpanded == null) setExpanded(!expanded);
              onExpandedChange?.(!expanded);
            }}
          >
            {t(expanded ? "collapse" : "expand")}
          </Button>
        </div>
      }
    >
      <div id={panelId} hidden={!expanded}>
        {children}
      </div>
    </Card>
  );
}
