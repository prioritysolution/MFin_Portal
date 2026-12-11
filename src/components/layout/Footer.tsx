"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";

export function Footer({ organizationName }: { organizationName: string }) {
  const t = useTranslations("common");
  const locale = useLocale();
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    let active = true;
    const update = () => { if (active) setNow(new Date()); };
    queueMicrotask(update);
    const timer = window.setInterval(update, 1000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  return (
    <footer className="app-inset-x shrink-0 border-t border-border bg-surface py-3">
      <div className="flex flex-col gap-2 text-center text-[11px] text-muted sm:flex-row sm:items-center sm:justify-between sm:text-left sm:text-xs">
        <p className="min-w-0 break-words leading-relaxed">
          <strong className="font-bold text-foreground">{organizationName || t("appName")}</strong>
          {now && <> <span aria-hidden="true">·</span> <time className="whitespace-nowrap" dateTime={now.toISOString()}>{new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "medium" }).format(now)}</time></>}
        </p>
        <p className="leading-relaxed">
          {t.rich("footerCredit", {
            link: (chunks) => (
              <a
                href="https://prioritysolutions.in/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-brand-ink transition hover:text-brand hover:underline"
              >
                {chunks}
              </a>
            ),
          })}
        </p>
      </div>
    </footer>
  );
}
