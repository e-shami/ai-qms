import { ProofUploadForm } from "@/components/tokens/proof-upload-form";

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

export default async function ProofUploadPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const rawInstitution = first(params.institution);
  const institutionId = /^\d+$/.test(rawInstitution) ? Number(rawInstitution) : null;

  return (
    <>
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Accessibility proof</h1>
        <p className="text-sm text-muted-foreground">
          Upload proof for an elderly or disability priority request. Staff will
          review it before approving accessibility priority.
        </p>
      </div>
      <ProofUploadForm
        initialToken={first(params.token)}
        initialInstitution={institutionId}
      />
    </>
  );
}
