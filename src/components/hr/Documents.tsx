"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Eye, Trash2, Upload } from "lucide-react";
import { useToast } from "@/components/Toast";
import { DOC_CATEGORIES, type DocSlot } from "@/lib/hr/fields";
import { Panel, api, send } from "./forms";

export type Doc = { id: string; name: string; fileName: string; category: string; categoryLabel: string; section: string; period: string | null; sizeBytes: number; createdAt: string; uploadedBy: string | null };

const ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx";
const size = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const when = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });

/** Uploads one file: a one-time link from the server, the file straight to storage, then the record. Returns an error or null. */
async function upload(employeeId: string, file: File, meta: { name: string; category: string; section: string; period: string | null }): Promise<string | null> {
  try {
    const res = await fetch(api(employeeId, "documents"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fileName: file.name, size: file.size, section: meta.section }) });
    const j = (await res.json().catch(() => null)) as { key?: string; uploadUrl?: string; contentType?: string; error?: string } | null;
    if (!res.ok || !j?.key || !j.uploadUrl) return j?.error ?? "The upload could not start.";
    const put = await fetch(j.uploadUrl, { method: "PUT", headers: { "content-type": j.contentType ?? (file.type || "application/octet-stream") }, body: file });
    if (!put.ok) return "The file could not be uploaded. Please try again.";
    return await send(api(employeeId, "documents"), "PATCH", { op: "add", key: j.key, ...meta });
  } catch {
    return "The file could not be uploaded. Please try again.";
  }
}

function DocList({ employeeId, docs, canEdit }: { employeeId: string; docs: Doc[]; canEdit: boolean }) {
  const router = useRouter();
  const toast = useToast();
  if (!docs.length) return <p className="text-sm text-subtle">No files yet.</p>;
  const file = (d: Doc, inline: boolean) => `${api(employeeId, "documents")}/${d.id}${inline ? "?inline=1" : ""}`;
  return (
    <ul className="divide-y divide-line">
      {docs.map((d) => (
        <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-ink">{d.name}{d.period && <span className="ml-1.5 font-normal text-muted">· {monthName(d.period)}</span>}</p>
            <p className="text-xs text-subtle">{d.categoryLabel} · {d.fileName.split(".").pop()?.toUpperCase()} · {size(d.sizeBytes)} · {when(d.createdAt)}{d.uploadedBy ? ` · ${d.uploadedBy}` : ""}</p>
          </div>
          <a className="btn btn-ghost btn-sm" href={file(d, true)} target="_blank" rel="noopener"><Eye size={14} aria-hidden /> View</a>
          <a className="btn btn-ghost btn-sm" href={file(d, false)}><Download size={14} aria-hidden /> Download</a>
          {canEdit && (
            <button aria-label={`Delete ${d.name}`} className="p-1.5 text-muted hover:text-brand-red" onClick={async () => {
              if (!confirm(`Delete "${d.name}"? The file is removed from storage.`)) return;
              const err = await send(api(employeeId, "documents"), "PATCH", { op: "delete", docId: d.id });
              if (err) return toast.error(err);
              toast.success("Document deleted.");
              router.refresh();
            }}><Trash2 size={14} /></button>
          )}
        </li>
      ))}
    </ul>
  );
}

function UploadButton({ label, onFile, busy }: { label: string; onFile: (f: File) => void; busy: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={ref} type="file" accept={ACCEPT} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} />
      <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => ref.current?.click()}><Upload size={14} aria-hidden /> {busy ? "Uploading…" : label}</button>
    </>
  );
}

/** A tab's fixed upload slots (educational documents, address proof, payslips by month, ...), each with its files. */
export function DocSlots({ employeeId, slots, docs, canEdit }: { employeeId: string; slots: DocSlot[]; docs: Doc[]; canEdit: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  return (
    <div className="mt-6 space-y-5 border-t border-line pt-5">
      {slots.map((s) => (
        <div key={s.section}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-ink">{s.label}</h3>
            {canEdit && (
              <div className="flex flex-wrap items-center gap-2">
                {s.monthly && <input type="month" aria-label="Payslip month" className="input !w-auto !py-1.5 text-sm" value={month} onChange={(e) => setMonth(e.target.value)} />}
                <UploadButton label={s.monthly ? "Upload payslip" : "Upload"} busy={busy === s.section} onFile={async (f) => {
                  if (s.monthly && !/^\d{4}-\d{2}$/.test(month)) return toast.error("Choose the payslip's month first.");
                  setBusy(s.section);
                  const err = await upload(employeeId, f, { name: s.monthly ? `Payslip ${monthName(month)}` : `${s.label}: ${f.name}`, category: s.category, section: s.section, period: s.monthly ? month : null });
                  setBusy(null);
                  if (err) return toast.error(err);
                  toast.success("Uploaded.");
                  router.refresh();
                }} />
              </div>
            )}
          </div>
          <DocList employeeId={employeeId} canEdit={canEdit} docs={docs.filter((d) => d.section === s.section).sort((a, b) => (b.period ?? "").localeCompare(a.period ?? ""))} />
        </div>
      ))}
    </div>
  );
}

/** The Documents tab: every file kept for the person, by category, and HR's upload with a name and a category. */
export function DocumentStore({ employeeId, docs, canEdit }: { employeeId: string; docs: Doc[]; canEdit: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState("");
  const [category, setCategory] = useState("other");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("all");
  const cats = DOC_CATEGORIES.filter((c) => docs.some((d) => d.category === c.value));
  return (
    <div className="space-y-5">
      {canEdit && (
        <Panel title="Upload a document">
          <div className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
            <label><span className="label-xs mb-1.5 block">Document name</span><input className="input" maxLength={200} placeholder="e.g. Offer letter" value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label><span className="label-xs mb-1.5 block">Category</span>
              <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>{DOC_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
            </label>
            <UploadButton label="Choose file" busy={busy} onFile={async (f) => {
              setBusy(true);
              const err = await upload(employeeId, f, { name: name.trim() || f.name, category, section: "documents", period: null });
              setBusy(false);
              if (err) return toast.error(err);
              setName("");
              toast.success("Uploaded.");
              router.refresh();
            }} />
          </div>
          <p className="mt-2 text-xs text-subtle">PDF, pictures, Word or Excel, up to 15 MB. Files are kept privately; links to them last 60 seconds.</p>
        </Panel>
      )}
      <Panel
        title={`All documents (${docs.length})`}
        action={cats.length > 1 && (
          <select aria-label="Category" className="input !w-auto !py-1.5 text-sm" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All categories</option>
            {cats.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        )}
      >
        {DOC_CATEGORIES.filter((c) => (filter === "all" || filter === c.value) && docs.some((d) => d.category === c.value)).map((c) => (
          <div key={c.value} className="mb-4 last:mb-0">
            <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-subtle">{c.label}</h3>
            <DocList employeeId={employeeId} canEdit={canEdit} docs={docs.filter((d) => d.category === c.value)} />
          </div>
        ))}
        {docs.length === 0 && <p className="text-sm text-subtle">No documents yet.</p>}
      </Panel>
    </div>
  );
}
