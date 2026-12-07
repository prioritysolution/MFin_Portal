"use client";

import type { ReactNode, RefObject } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

export function CollapsibleOpeningCard({
  title,
  panelId,
  expanded,
  onToggle,
  containerRef,
  children,
}: {
  title: string;
  panelId: string;
  expanded: boolean;
  onToggle: () => void;
  containerRef?: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  const tAct = useTranslations("legacyOpening.actions");
  return (
    <div ref={containerRef}>
      <Card
        title={title}
        className={!expanded ? "[&>div:first-child]:!mb-0" : undefined}
        trailing={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={expanded ? ChevronUp : ChevronDown}
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={onToggle}
          >
            {expanded ? tAct("collapse") : tAct("expand")}
          </Button>
        }
      >
        <div
          id={panelId}
          hidden={!expanded}
          className={!expanded ? "hidden" : undefined}
        >
          {children}
        </div>
      </Card>
    </div>
  );
}
