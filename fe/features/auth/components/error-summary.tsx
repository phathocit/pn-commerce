"use client";

import { AlertCircle } from "lucide-react";

type ErrorSummaryProps = {
  errors: Record<string, string>;
  title?: string;
};

export function ErrorSummary({
  errors,
  title = "Vui lòng kiểm tra lại thông tin sau:",
}: ErrorSummaryProps) {
  const errorList = Object.entries(errors).filter(([, msg]) => Boolean(msg));

  if (errorList.length === 0) return null;

  return (
    <div
      className="rounded-sm border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
      role="alert"
      aria-live="polite"
      tabIndex={-1}
    >
      <div className="flex items-center gap-2 font-semibold text-red-900">
        <AlertCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
        <span>{title}</span>
      </div>
      <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-red-700">
        {errorList.map(([key, msg]) => (
          <li key={key}>{msg}</li>
        ))}
      </ul>
    </div>
  );
}
