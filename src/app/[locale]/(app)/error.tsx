"use client";

import {
  LocaleErrorFallback,
  type RouteErrorProps,
} from "@/components/shared/LocaleErrorFallback";

export default function AppSegmentError(props: RouteErrorProps) {
  return <LocaleErrorFallback {...props} fullHeight={false} logTag="[app-error]" />;
}
