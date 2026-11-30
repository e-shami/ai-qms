"use client";

import Link from "next/link";
import { useState } from "react";
import toast from "react-hot-toast";
import { Upload } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePublicInstitutions, uploadPublicProof } from "@/hooks/use-public";

const MAX_PROOF_BYTES = 5 * 1024 * 1024;

export function ProofUploadForm({
  initialToken,
  initialInstitution,
}: {
  initialToken: string;
  initialInstitution: number | null;
}) {
  const { institutions, loading, error: institutionsError } = usePublicInstitutions();
  const [token, setToken] = useState(initialToken);
  const [institutionId, setInstitutionId] = useState<number | null>(initialInstitution);
  const [cnic, setCnic] = useState("");
  const [phone, setPhone] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (!token.trim()) return setFormError("Enter the token number.");
    if (!institutionId) return setFormError("Select the institution.");
    if (!cnic.trim() && !phone.trim()) {
      return setFormError("Enter the CNIC or the phone number used for this token.");
    }
    if (!file) return setFormError("Choose a proof file.");
    if (file.size > MAX_PROOF_BYTES) {
      return setFormError("Proof file is larger than 5 MB.");
    }
    if (!/\.(pdf|jpe?g|png)$/i.test(file.name)) {
      return setFormError("Only PDF, JPG, JPEG or PNG files are accepted.");
    }
    setBusy(true);
    try {
      const result = await uploadPublicProof({
        tokenNumber: token.trim(),
        institutionId,
        cnic: cnic.trim() || undefined,
        phone: phone.trim() || undefined,
        file,
      });
      setDone(result.message);
      toast.success("Proof uploaded");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not upload proof");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Card className="mx-auto w-full max-w-md">
        <CardHeader>
          <CardTitle>Proof received</CardTitle>
          <CardDescription>{done}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Keep your ticket link. Staff will review the proof before approving
            accessibility priority; until then your token keeps normal queue order.
          </p>
          <div className="flex gap-2">
            <Button className="flex-1" render={<Link href={`/token/${encodeURIComponent(token.trim())}?institution=${institutionId}`} />}>
              View my ticket
            </Button>
            <Button
              variant="ghost"
              className="flex-1"
              onClick={() => {
                setDone(null);
                setFile(null);
              }}
            >
              Upload another
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle>Upload accessibility proof</CardTitle>
        <CardDescription>
          For elderly or disability priority requests. One PDF, JPG or PNG file,
          up to 5 MB. Staff must review it before approving priority.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {institutionsError && <Alert variant="destructive">{institutionsError}</Alert>}
          {formError && <Alert variant="destructive">{formError}</Alert>}
          <div className="space-y-2">
            <Label htmlFor="proof-token">Token number</Label>
            <Input
              id="proof-token"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder="e.g. DES-0001"
              autoComplete="off"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="proof-institution">Institution</Label>
            <select
              id="proof-institution"
              className="w-full rounded-md border bg-background p-2 text-sm"
              value={institutionId ?? ""}
              onChange={(event) =>
                setInstitutionId(event.target.value ? Number(event.target.value) : null)
              }
            >
              <option value="">{loading ? "Loading…" : "Select institution"}</option>
              {(institutions ?? []).map((institution) => (
                <option key={institution.id} value={institution.id}>
                  {institution.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="proof-cnic">CNIC used for this token (optional)</Label>
            <Input
              id="proof-cnic"
              inputMode="numeric"
              autoComplete="off"
              value={cnic}
              onChange={(event) => setCnic(event.target.value)}
              placeholder="13 digits"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="proof-phone">Phone number used for this token (optional)</Label>
            <Input
              id="proof-phone"
              type="tel"
              autoComplete="off"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="+923111234567"
            />
            <p className="text-xs text-muted-foreground">
              Enter at least one: the CNIC or the phone number from the token.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="proof-file">Proof file</Label>
            <Input
              id="proof-file"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
            <p className="text-xs text-muted-foreground">
              Do not upload unrelated medical records. The proof is stored privately
              and only accessible to authorized staff.
            </p>
          </div>
          <Button type="submit" className="w-full" disabled={busy}>
            <Upload />
            {busy ? "Uploading…" : "Upload proof"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
