"use client";

import type { ChangeEvent, Dispatch, ReactNode, SetStateAction } from "react";

export type Upload = { key: string; name: string; status: "uploading" | "done" | "error"; id?: string; message?: string };

const ACCEPT_IMAGES = "image/jpeg,image/png,image/webp";
const ACCEPT_DOCS = `${ACCEPT_IMAGES},application/pdf`;

/** Photo/document picker. Loaded on demand only by forms that enable uploads. */
export function UploadField(p: {
  inputId: string;
  required: boolean;
  maxUploadMb: number;
  documents?: boolean;
  uploads: Upload[];
  setUploads: Dispatch<SetStateAction<Upload[]>>;
  submissionId: () => string;
  error: ReactNode;
}) {
  const { setUploads } = p;
  async function onFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    for (const file of files) {
      const key = crypto.randomUUID();
      if (file.size > p.maxUploadMb * 1048576) {
        setUploads((u) => [...u, { key, name: file.name, status: "error", message: `Larger than ${p.maxUploadMb} MB` }]);
        continue;
      }
      setUploads((u) => [...u, { key, name: file.name, status: "uploading" }]);
      const fd = new FormData();
      fd.set("submissionId", p.submissionId());
      fd.set("file", file);
      let next: Partial<Upload> = { status: "error", message: "Upload failed" };
      try {
        const res = await fetch("/api/uploads", { method: "POST", body: fd });
        const body = (await res.json().catch(() => ({}))) as { uploadId?: string; message?: string };
        next = res.ok && body.uploadId ? { status: "done", id: body.uploadId } : { status: "error", message: body.message ?? "Upload failed" };
      } catch {
        /* keep error */
      }
      setUploads((u) => u.map((x) => (x.key === key ? { ...x, ...next } : x)));
    }
  }
  const helpId = `${p.inputId}-help`;
  return (
    <div>
      <label className="label" htmlFor={p.inputId}>
        Photos{p.documents ? " or documents" : ""}
        {!p.required && <span className="help font-normal"> (optional)</span>}
      </label>
      <p id={helpId} className="help mb-2">
        {p.documents ? "JPEG, PNG, WebP or PDF" : "JPEG, PNG or WebP"}, up to {p.maxUploadMb} MB each. Files stay private to the business.
      </p>
      <input type="file" multiple accept={p.documents ? ACCEPT_DOCS : ACCEPT_IMAGES} className="block min-h-11 w-full text-sm" id={p.inputId} aria-describedby={helpId} onChange={onFiles} />
      {p.uploads.length > 0 && (
        <ul className="mt-3 grid gap-1 text-sm" aria-live="polite">
          {p.uploads.map((u) => (
            <li key={u.key} className="flex items-center justify-between gap-3">
              <span className="truncate">
                {u.name} — {u.status === "uploading" ? "uploading…" : u.status === "done" ? "attached" : <span className="font-semibold text-[#B3261E]">{u.message}</span>}
              </span>
              {u.status !== "uploading" && (
                <button type="button" className="min-h-11 px-2 underline" onClick={() => setUploads((x) => x.filter((y) => y.key !== u.key))}>
                  Remove<span className="sr-only"> {u.name}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {p.error}
    </div>
  );
}
