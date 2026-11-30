"use client";

import { useEffect, useState } from "react";
import {
  Accessibility,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import toast from "react-hot-toast";

import { IssueTokenForm } from "@/components/tokens/issue-token-form";
import { TokenActions } from "@/components/tokens/token-actions";
import { TokenDetailsDialog } from "@/components/tokens/token-details-dialog";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDateTime, TokenStatusBadge } from "@/components/ui/status";
import { useCounters, useInstitution, useTokens } from "@/hooks/use-resources";
import { dateRangeSchema } from "@/lib/validators";
import { cn } from "@/lib/utils";
import type { Token, TokenStatus } from "@/types";

const STATUS_TABS: Array<{ value: TokenStatus | "all"; label: string }> = [
  { value: "all", label: "All" },
  { value: "waiting", label: "Waiting" },
  { value: "called", label: "Called" },
  { value: "in_service", label: "In service" },
  { value: "served", label: "Served" },
  { value: "no_show", label: "No-show" },
  { value: "declined", label: "Declined" },
];

const PAGE_SIZE = 25;

/** Local-day ISO boundary for a yyyy-mm-dd input (timezone-correct). */
function dayBoundary(value: string, endOfDay: boolean = false): string | undefined {
  if (!value) return undefined;
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return undefined;
  const target = endOfDay ? new Date(date.getTime() + 86400000) : date;
  return target.toISOString();
}

/** Compact accessibility state; opens the detail panel for the actual review. */
function PriorityCell({
  token,
  hospital,
  onOpen,
}: {
  token: Token;
  hospital: boolean;
  onOpen: () => void;
}) {
  if (!hospital || token.requested_priority !== "accessibility") {
    return <span className="text-xs text-muted-foreground">—</span>;
  }
  const chip =
    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors";
  if (token.priority_review === "pending") {
    return (
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          chip,
          "border-amber-500/40 bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 dark:text-amber-400",
        )}
        title={
          token.priority_proof_id
            ? "Proof received. Open to review before approval."
            : "Waiting for the customer's proof upload."
        }
      >
        <Accessibility className="size-3" aria-hidden="true" />
        {token.priority_proof_id ? "Needs review" : "Awaiting proof"}
      </button>
    );
  }
  if (token.priority_review === "approved") {
    return (
      <span
        className={cn(
          chip,
          "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
        )}
      >
        <Accessibility className="size-3" aria-hidden="true" />
        Approved
      </span>
    );
  }
  if (token.priority_review === "rejected") {
    return (
      <span className={cn(chip, "border-destructive/40 bg-destructive/10 text-destructive")}>
        Rejected
      </span>
    );
  }
  return (
    <span className={cn(chip, "border-border text-muted-foreground")}>
      Returned to normal
    </span>
  );
}

export default function TokensPage() {
  const { counters } = useCounters();
  const { institution } = useInstitution();
  const hospital = institution?.type?.trim().toLowerCase() === "hospital";

  const [counterFilter, setCounterFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<TokenStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(0);
  const [issueOpen, setIssueOpen] = useState(false);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [rangeError, setRangeError] = useState<string | null>(null);

  const { tokens, total, loading, error, reload } = useTokens({
    counterId: counterFilter === "all" ? undefined : Number(counterFilter),
    status: statusFilter === "all" ? undefined : statusFilter,
    q: query || undefined,
    issuedFrom: dayBoundary(fromDate),
    issuedTo: dayBoundary(toDate, true),
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  });

  // Debounce the search so typing does not fire a request per keystroke.
  useEffect(() => {
    const next = search.trim();
    const timer = setTimeout(() => {
      if (next === query) return;
      setQuery(next);
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, query]);

  const counterName = (counterId: number) =>
    counters?.find((c) => c.id === counterId)?.name ?? `Counter #${counterId}`;

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const detailToken = tokens?.find((token) => token.id === detailId) ?? null;
  const filtersActive =
    counterFilter !== "all" || statusFilter !== "all" || !!query || !!fromDate || !!toDate;

  function applyDate(kind: "from" | "to", value: string) {
    const candidate = {
      from: kind === "from" ? value : fromDate,
      to: kind === "to" ? value : toDate,
    };
    const parsed = dateRangeSchema.safeParse(candidate);
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "Invalid date range";
      setRangeError(message);
      toast.error(message);
      return;
    }
    setRangeError(null);
    setPage(0);
    if (kind === "from") setFromDate(value);
    else setToDate(value);
  }

  function clearFilters() {
    setCounterFilter("all");
    setStatusFilter("all");
    setSearch("");
    setQuery("");
    setFromDate("");
    setToDate("");
    setPage(0);
  }

  const firstRow = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const lastRow = Math.min(total, (page + 1) * PAGE_SIZE);

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Tokens</h1>
          <p className="text-sm text-muted-foreground">
            Issue tokens and track queue history for your institution.
          </p>
        </div>
        <Button onClick={() => setIssueOpen(true)}>
          <Plus />
          Issue token
        </Button>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="space-y-3 border-b p-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search token, customer or phone"
                aria-label="Search tokens"
                className="pl-8"
              />
            </div>
            <Select
              value={counterFilter}
              onValueChange={(value) => {
                setCounterFilter(value ?? "all");
                setPage(0);
              }}
            >
              <SelectTrigger size="sm" className="min-w-[130px]">
                <SelectValue placeholder="All counters" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" label="All counters">
                  All counters
                </SelectItem>
                {(counters ?? []).map((counter) => (
                  <SelectItem
                    key={counter.id}
                    value={String(counter.id)}
                    label={counter.name}
                  >
                    {counter.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex items-center gap-1.5">
              <Label htmlFor="tokens-from" className="sr-only">
                From
              </Label>
              <Input
                id="tokens-from"
                type="date"
                value={fromDate}
                aria-invalid={!!rangeError}
                onChange={(e) => applyDate("from", e.target.value)}
                className="w-[150px]"
              />
              <span className="text-xs text-muted-foreground">to</span>
              <Label htmlFor="tokens-to" className="sr-only">
                To
              </Label>
              <Input
                id="tokens-to"
                type="date"
                value={toDate}
                aria-invalid={!!rangeError}
                onChange={(e) => applyDate("to", e.target.value)}
                className="w-[150px]"
              />
            </div>
            {filtersActive && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <X />
                Clear
              </Button>
            )}
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            <SlidersHorizontal
              className="mr-1 size-3.5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                aria-pressed={statusFilter === tab.value}
                onClick={() => {
                  setStatusFilter(tab.value);
                  setPage(0);
                }}
                className={cn(
                  "shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                  statusFilter === tab.value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
          {rangeError && <p className="text-xs text-destructive">{rangeError}</p>}
        </div>

        {error && (
          <div className="p-3">
            <Alert variant="destructive">{error}</Alert>
          </div>
        )}

        {loading && !tokens ? (
          <div className="space-y-3 p-4">
            <Skeleton className="h-8" />
            <Skeleton className="h-8" />
            <Skeleton className="h-8" />
            <Skeleton className="h-8" />
          </div>
        ) : !tokens || tokens.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-14 text-center">
            <span className="flex size-10 items-center justify-center rounded-full bg-muted">
              <Inbox className="size-5 text-muted-foreground" aria-hidden="true" />
            </span>
            <p className="text-sm font-medium">
              {filtersActive ? "No tokens match these filters" : "No tokens yet"}
            </p>
            <p className="max-w-sm text-xs text-muted-foreground">
              {filtersActive
                ? "Try a different status, date range or search term."
                : "Issue the first token for a counter to start the queue."}
            </p>
            {filtersActive ? (
              <Button size="sm" variant="outline" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setIssueOpen(true)}>
                <Plus />
                Issue token
              </Button>
            )}
          </div>
        ) : (
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead className="pl-3">Token</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead className="hidden md:table-cell">Counter</TableHead>
                <TableHead className="hidden lg:table-cell">Priority</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden sm:table-cell">Issued</TableHead>
                <TableHead className="pr-3 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tokens.map((token) => (
                <TableRow key={token.id}>
                  <TableCell className="pl-3">
                    <button
                      type="button"
                      onClick={() => setDetailId(token.id)}
                      className="font-mono text-sm font-semibold underline-offset-4 hover:underline"
                      title="Open token details"
                    >
                      {token.token_number}
                    </button>
                  </TableCell>
                  <TableCell>
                    <p className="text-sm">{token.customer_name ?? "Walk-in"}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {token.customer_phone ?? "No phone"}
                    </p>
                  </TableCell>
                  <TableCell className="hidden text-xs text-muted-foreground md:table-cell">
                    {counterName(token.counter_id)}
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    <PriorityCell
                      token={token}
                      hospital={hospital}
                      onOpen={() => setDetailId(token.id)}
                    />
                  </TableCell>
                  <TableCell>
                    <div className="space-y-1">
                      <TokenStatusBadge status={token.status} />
                      {token.status === "waiting" && token.position !== null && (
                        <p className="text-[11px] text-muted-foreground">
                          Position {token.position}
                        </p>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="hidden text-xs text-muted-foreground sm:table-cell">
                    <p>{formatDateTime(token.issued_at)}</p>
                  </TableCell>
                  <TableCell className="pr-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <TokenActions
                        token={token}
                        onDone={reload}
                        onError={setFormError}
                      />
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Details for ${token.token_number}`}
                        onClick={() => setDetailId(token.id)}
                      >
                        <ChevronRight />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2.5">
          <span className="text-xs text-muted-foreground tabular-nums">
            {total === 0 ? "0 tokens" : `Showing ${firstRow}–${lastRow} of ${total}`}
          </span>
          {totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                disabled={page === 0 || loading}
                onClick={() => setPage((current) => Math.max(0, current - 1))}
              >
                <ChevronLeft />
                Previous
              </Button>
              <span className="px-1 text-xs text-muted-foreground tabular-nums">
                {page + 1} / {totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= totalPages - 1 || loading}
                onClick={() => setPage((current) => current + 1)}
              >
                Next
                <ChevronRight />
              </Button>
            </div>
          )}
        </div>
      </div>

      <Dialog
        open={issueOpen}
        onOpenChange={(open) => {
          setIssueOpen(open);
          if (!open) setFormError(null);
        }}
      >
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Issue token</DialogTitle>
            <DialogDescription>
              Add a customer to the queue at a counter.
            </DialogDescription>
          </DialogHeader>
          <IssueTokenForm
            bare
            counters={counters ?? []}
            onIssued={() => void reload()}
            onError={setFormError}
          />
          {formError && <Alert variant="destructive">{formError}</Alert>}
        </DialogContent>
      </Dialog>

      <TokenDetailsDialog
        key={detailToken?.id ?? "none"}
        token={detailToken}
        counterName={detailToken ? counterName(detailToken.counter_id) : ""}
        hospital={hospital}
        onOpenChange={(open) => {
          if (!open) setDetailId(null);
        }}
        onChanged={reload}
      />
    </>
  );
}
