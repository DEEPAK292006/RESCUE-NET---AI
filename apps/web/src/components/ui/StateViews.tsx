import React from "react";
import { AlertCircle, Inbox, Loader2 } from "lucide-react";
import { Button } from "./Primitives";

export function LoadingState({ message = "Loading data..." }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-[#D2D2D7] bg-[#FFFFFF] py-12 text-center">
      <Loader2 className="h-5 w-5 animate-spin text-[#0071E3]" />
      <p className="mt-3 text-sm text-[#6E6E73]">{message}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-[#D2D2D7] bg-[#FFFFFF] px-6 py-12 text-center">
      <Inbox className="h-6 w-6 text-[#6E6E73]" />
      <h3 className="mt-3 text-sm font-semibold text-[#1D1D1F]">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-[#6E6E73]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-4 rounded-xl border border-[#FECDCA] bg-[#FEF3F2] p-4"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#D92D20]" />
        <div>
          <p className="text-sm font-medium text-[#1D1D1F]">Unable to complete request</p>
          <p className="mt-0.5 text-sm text-[#6E6E73]">{message}</p>
        </div>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}
