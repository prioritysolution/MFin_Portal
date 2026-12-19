"use client";

import {
  LocaleErrorFallback,
  type RouteErrorProps,
} from "@/components/shared/LocaleErrorFallback";

export default function LocaleError(props: RouteErrorProps) {
  return <LocaleErrorFallback {...props} fullHeight logTag="[locale-error]" />;
}
