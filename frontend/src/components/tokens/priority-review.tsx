"use client";

import { useRef, useState } from "react";
import {
  Accessibility,
  Check,
  ChevronRight,
  Clock3,
  MinusCircle,
  ShieldCheck,
  X,
} from "lucide-react";
import toast from "react-hot-toast";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ProofChip } from "@/components/tokens/proof-chip";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth";
import type { Token } from "@/types";

const REVIEW_LABELS: Record<Token["priority_review"], string> = {
  not_requested: "Not requested",
  pending: "Pending verification",
  approved: "Approved",
  rejected: "Rejected",
  normal: "Returned to normal",
};

function Requirement({ met, children }: { met: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-1.5">
      {met ? (
        <Check className="size-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
      ) : (
        <MinusCircle className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      )}
      <span className={met ? "text-foreground" : "text-muted-foreground"}>{children}</span>
    </li>
  );
}

/**
 * Hospital accessibility review. Approval is only offered after the proof is
 * present AND this user has opened it, matching the server-side gate.
 */
export function PriorityReview({
  token,
  hospital,
  disabled = false,
  onDone,
}: {
  token: Token;
  hospital: boolean;
  disabled?: boolean;
  onDone: () => void | Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const currentUserId = useAuthStore((state) => state.user?.id);

  if (!hospital || token.requested_priority !== "accessibility") return null;

  const canReview = token.status === "waiting" && !disabled;
  const hasProof = !!token.priority_proof_id;
  const proofViewed = !!currentUserId && token.priority_proof_viewed_by === currentUserId;

  async function review(decision: "approve" | "reject" | "normal") {
    if (pending.current || disabled || !canReview) return;
    pending.current = true;
    setBusy(true);
    try {
      await api.post(`/tokens/${token.id}/priority`, { decision });
      toast.success("Priority review saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Review failed");
    } finally {
      // A conflict (or a failed broadcast after commit) also needs fresh state.
      try {
        await onDone();
      } finally {
        pending.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <section className="space-y-3 rounded-xl border p-3.5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-medium">
          <Accessibility className="size-4 text-muted-foreground" aria-hidden="true" />
          Accessibility review
        </h3>
        <Badge
          variant={
            token.priority_review === "approved"
              ? "default"
              : token.priority_review === "pending"
                ? "secondary"
                : "outline"
          }
        >
          {REVIEW_LABELS[token.priority_review]}
        </Badge>
      </header>

      <dl className="grid grid-cols-3 gap-2 text-xs">
        <div className="rounded-lg bg-muted/40 px-2.5 py-2">
          <dt className="text-[11px] text-muted-foreground">Requested</dt>
          <dd className="mt-0.5 font-medium">
            {token.priority_reason === "elderly"
              ? "Elderly"
              : token.priority_reason === "disability"
                ? "Disability"
                : "Accessibility"}
          </dd>
        </div>
        <div className="rounded-lg bg-muted/40 px-2.5 py-2">
          <dt className="text-[11px] text-muted-foreground">Effective priority</dt>
          <dd className="mt-0.5 font-medium capitalize">{token.effective_priority}</dd>
        </div>
        <div className="rounded-lg bg-muted/40 px-2.5 py-2">
          <dt className="text-[11px] text-muted-foreground">Queue position</dt>
          <dd className="mt-0.5 flex items-center gap-1 font-medium">
            <Clock3 className="size-3 text-muted-foreground" aria-hidden="true" />
            {token.position ?? "—"}
          </dd>
        </div>
      </dl>

      <p className="text-xs text-muted-foreground">
        Pending requests keep normal queue order. Approval is not clinical triage or
        emergency ranking.
      </p>

      <ProofChip token={token} onChanged={onDone} canEdit={canReview} />

      {canReview && (
        <div className="space-y-2.5 border-t pt-3">
          <ul className="space-y-1 text-xs">
            <Requirement met={hasProof}>
              {hasProof ? "Proof uploaded" : "Proof required before approval"}
            </Requirement>
            <Requirement met={proofViewed}>
              {proofViewed
                ? "You have viewed this proof"
                : "Open the proof first — approval needs your own review"}
            </Requirement>
          </ul>
          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              size="sm"
              disabled={busy || !hasProof || !proofViewed || token.priority_review === "approved"}
              onClick={() => void review("approve")}
            >
              <ShieldCheck />
              Approve accessibility
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || token.priority_review === "rejected"}
              onClick={() => void review("reject")}
            >
              <X />
              Reject request
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy || token.priority_review === "normal"}
              onClick={() => void review("normal")}
            >
              Return to normal
            </Button>
          </div>
          {!hasProof && (
            <p className="text-[11px] text-muted-foreground">
              You can still reject the request or return the token to normal without proof.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * Compact list-row entry point. Queue lists stay scannable; the full review
 * (with the proof) opens in a dialog only when a staff member needs it.
 */
export function PriorityReviewTrigger({
  token,
  hospital,
  disabled = false,
  onDone,
}: {
  token: Token;
  hospital: boolean;
  disabled?: boolean;
  onDone: () => void | Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  if (!hospital || token.requested_priority !== "accessibility") return null;

  const pending = token.priority_review === "pending";
  const needsProof = pending && !token.priority_proof_id;
  const label =
    token.priority_review === "approved"
      ? "Accessibility approved"
      : token.priority_review === "rejected"
        ? "Request rejected"
        : token.priority_review === "normal"
          ? "Returned to normal"
          : needsProof
            ? "Awaiting proof"
            : "Review proof";

  return (
    <>
      <Button
        type="button"
        size="xs"
        variant="outline"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={cn(
          pending &&
            "border-amber-500/40 bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 dark:text-amber-400",
          token.priority_review === "approved" &&
            "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-400",
          token.priority_review === "rejected" && "text-destructive",
        )}
      >
        <Accessibility />
        {label}
        {pending && <ChevronRight className="opacity-60" />}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="font-mono tracking-tight">
              {token.token_number}
            </DialogTitle>
            <DialogDescription>
              Review the proof, then approve or reject the accessibility request.
            </DialogDescription>
          </DialogHeader>
          <PriorityReview
            token={token}
            hospital={hospital}
            disabled={disabled}
            onDone={onDone}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
