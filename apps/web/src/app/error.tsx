"use client";

import { Failed } from "@/components/status-card";

export default function ErrorBoundary({ error, reset }: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <Failed error={error} retry={reset} boundary />;
}
