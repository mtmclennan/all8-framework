import { env } from "@/lib/site";

export function DraftNotice({ status, verification }: { status: string; verification?: { status: string; source: string; note?: string } }) {
  if (env() === "production" || (status === "published" && verification?.status === "confirmed")) return null;
  return (
    <aside className="container-site mt-4 rounded border-2 border-dashed border-amber-500 bg-amber-50 p-4 text-sm text-black" aria-label="Review status">
      <p className="font-bold">Review: status “{status}”, claims “{verification?.status ?? "n/a"}”.</p>
      {verification && <p>Source: {verification.source}{verification.note ? ` — ${verification.note}` : ""}</p>}
      <p>Not shown on the live site until confirmed by the business and published.</p>
    </aside>
  );
}
