"use client";

import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TokenActions } from "@/components/tokens/token-actions";
import { PriorityReview } from "@/components/tokens/priority-review";
import { formatDateTime, TokenStatusBadge } from "@/components/ui/status";
import type { Token } from "@/types";

function Field({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className={mono ? "truncate font-mono text-xs" : "truncate text-xs font-medium"}>
        {value ?? "—"}
      </dd>
    </div>
  );
}

export function TokenDetailsDialog({
  token,
  counterName,
  hospital,
  onOpenChange,
  onChanged,
}: {
  token: Token | null;
  counterName: string;
  hospital: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void | Promise<void>;
}) {
  const [actionError, setActionError] = useState<string | null>(null);

  return (
    <Dialog open={!!token} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
        {token && (
          <>
            <DialogHeader>
              <div className="flex flex-wrap items-center gap-2 pr-8">
                <DialogTitle className="font-mono text-lg tracking-tight">
                  {token.token_number}
                </DialogTitle>
                <TokenStatusBadge status={token.status} />
                {token.requested_priority === "accessibility" && (
                  <Badge variant="outline" className="gap-1">
                    Accessibility
                  </Badge>
                )}
              </div>
              <DialogDescription>
                {counterName} · issued {formatDateTime(token.issued_at)}
              </DialogDescription>
            </DialogHeader>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border bg-muted/20 p-3.5 sm:grid-cols-3">
              <Field label="Customer" value={token.customer_name ?? "Walk-in"} />
              <Field label="Phone" value={token.customer_phone ?? "—"} mono />
              <Field label="Counter" value={counterName} />
              <Field label="Issued" value={formatDateTime(token.issued_at)} />
              <Field label="Called" value={formatDateTime(token.called_at)} />
              <Field label="Completed" value={formatDateTime(token.completed_at)} />
              {token.served_by_name && (
                <Field label="Served by" value={token.served_by_name} />
              )}
              {token.status === "waiting" && token.position !== null && (
                <Field label="Queue position" value={`#${token.position}`} />
              )}
              {token.decline_reason && (
                <Field label="Decline reason" value={token.decline_reason} />
              )}
            </dl>

            <PriorityReview
              token={token}
              hospital={hospital}
              onDone={onChanged}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
              <span className="text-xs text-muted-foreground">Queue actions</span>
              <div className="flex flex-wrap items-center gap-1.5">
                <TokenActions
                  token={token}
                  onDone={onChanged}
                  onError={setActionError}
                />
              </div>
            </div>

            {actionError && <Alert variant="destructive">{actionError}</Alert>}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
