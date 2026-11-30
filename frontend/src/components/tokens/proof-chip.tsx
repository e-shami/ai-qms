"use client";

import { useRef, useState } from "react";
import toast from "react-hot-toast";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileText,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Upload,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth";
import type { Token } from "@/types";

const MAX_PROOF_BYTES = 5 * 1024 * 1024;
const PROOF_ACCEPT = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";

type ProofFormat = "PDF" | "JPG" | "PNG";

function proofFormat(proofId: string | null): ProofFormat | null {
  if (!proofId) return null;
  const lower = proofId.toLowerCase();
  if (lower.endsWith(".pdf")) return "PDF";
  if (lower.endsWith(".png")) return "PNG";
  return "JPG";
}

/**
 * Compact accessibility-proof state: format, review state and the two
 * actions staff need (view the private signed URL, replace the file).
 * The parent token list refreshes over the queue socket, so a proof uploaded
 * from another device appears here without a manual reload.
 */
export function ProofChip({
  token,
  onChanged,
  canEdit = true,
}: {
  token: Token;
  onChanged: () => void | Promise<void>;
  canEdit?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"view" | "upload" | null>(null);
  const currentUserId = useAuthStore((state) => state.user?.id);

  const format = proofFormat(token.priority_proof_id);
  const hasProof = !!token.priority_proof_id;
  const viewedByMe =
    !!currentUserId && token.priority_proof_viewed_by === currentUserId;
  const viewedByOther =
    !!token.priority_proof_viewed_by && token.priority_proof_viewed_by !== currentUserId;

  async function viewProof() {
    if (busy) return;
    // Open the tab synchronously so the popup is not blocked while the
    // short-lived signed URL is requested.
    const tab = window.open("about:blank", "_blank");
    setBusy("view");
    try {
      const { url } = await api.post<{ url: string; expires_in: number }>(
        `/tokens/${token.id}/priority-proof/view`,
      );
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      } else {
        window.open(url, "_blank", "noopener,noreferrer");
      }
      await onChanged();
    } catch (error) {
      tab?.close();
      toast.error(error instanceof Error ? error.message : "Could not open proof");
    } finally {
      setBusy(null);
    }
  }

  async function uploadProof(file: File) {
    if (file.size > MAX_PROOF_BYTES) {
      toast.error("Proof file is larger than 5 MB");
      return;
    }
    if (!/\.(pdf|jpe?g|png)$/i.test(file.name)) {
      toast.error("Only PDF, JPG, JPEG or PNG files are accepted");
      return;
    }
    setBusy("upload");
    try {
      const form = new FormData();
      form.append("file", file);
      await api.upload<Token>(`/tokens/${token.id}/priority-proof/upload`, form);
      toast.success("Proof uploaded");
      await onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Proof upload failed");
    } finally {
      setBusy(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const fileInput = (
    <input
      ref={inputRef}
      type="file"
      accept={PROOF_ACCEPT}
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      onChange={(event) => {
        const file = event.target.files?.[0];
        if (file) void uploadProof(file);
      }}
    />
  );

  if (!hasProof) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed px-2.5 py-2">
        <AlertTriangle className="size-4 shrink-0 text-amber-500" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-xs font-medium">No proof attached</p>
          <p className="text-[11px] text-muted-foreground">
            Approval is blocked until a PDF, JPG or PNG is uploaded.
          </p>
        </div>
        {canEdit && (
          <Button
            type="button"
            size="xs"
            variant="outline"
            className="ml-auto"
            disabled={busy !== null}
            onClick={() => inputRef.current?.click()}
          >
            {busy === "upload" ? <Loader2 className="animate-spin" /> : <Upload />}
            Upload
          </Button>
        )}
        {fileInput}
      </div>
    );
  }

  const FormatIcon = format === "PDF" ? FileText : ImageIcon;

  return (
    <div className="flex flex-wrap items-center gap-2.5 rounded-lg border bg-muted/30 px-2.5 py-2">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-background ring-1 ring-border">
        <FormatIcon className="size-4 text-muted-foreground" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-medium">
          {format} proof
          <span className="ml-1 font-normal text-muted-foreground">{"· private"}</span>
        </p>
        <p
          className={cn(
            "flex items-center gap-1 text-[11px]",
            viewedByMe ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400",
          )}
        >
          {viewedByMe ? (
            <>
              <CheckCircle2 className="size-3" aria-hidden="true" />
              Reviewed by you
            </>
          ) : (
            <>
              <AlertTriangle className="size-3" aria-hidden="true" />
              {viewedByOther ? "Reviewed by another user, verify yourself" : "Needs your review"}
            </>
          )}
        </p>
      </div>
      <div className="ml-auto flex items-center gap-1.5">
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={busy !== null}
          onClick={() => void viewProof()}
        >
          {busy === "view" ? <Loader2 className="animate-spin" /> : <Eye />}
          {viewedByMe ? "View again" : "View proof"}
        </Button>
        {canEdit && (
          <Button
            type="button"
            size="xs"
            variant="ghost"
            disabled={busy !== null}
            onClick={() => inputRef.current?.click()}
            title="Replace this proof"
          >
            {busy === "upload" ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            Replace
          </Button>
        )}
      </div>
      {fileInput}
    </div>
  );
}
