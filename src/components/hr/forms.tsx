"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Pencil } from "lucide-react";
import { useToast } from "@/components/Toast";
import { SECTIONS, rupees, type Field, type SectionKey, type Values } from "@/lib/hr/fields";

/** HR profile forms: one field's input, a section shown and edited in place, and the call that saves. */

export type Lookups = { departments: { id: string; name: string }[]; branches: { id: string; name: string }[]; people: { id: string; name: string }[] };

export const api = (employeeId: string, section: string) => `/api/hr-admin/employees/${employeeId}/${section}`;

/** Sends a change; returns the error message, or null when it worked. */
export async function send(url: string, method: "PATCH" | "POST" | "DELETE", body?: unknown): Promise<string | null> {
  try {
    const res = await fetch(url, { method, headers: body === undefined ? undefined : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (res.ok) return null;
    const j = (await res.json().catch(() => null)) as { error?: string } | null;
    return j?.error ?? `The server answered ${res.status}.`;
  } catch {
    return "The App Hub could not be reached. Check the connection and try again.";
  }
}

const label = (f: Field) => (
  <span className="label-xs mb-1.5 block">
    {f.label}
    {f.required && <span className="text-brand-red"> *</span>}
  </span>
);

/** What a value looks like on screen. */
export function shown(f: Field, v: unknown, l: Lookups): string {
  if (v == null || v === "") return "—";
  switch (f.type) {
    case "checkbox":
      return v ? "Yes" : "No";
    case "money":
      return rupees(Number(v));
    case "select":
      return f.options?.find((o) => o.value === String(v))?.label ?? String(v);
    case "person":
      return l.people.find((p) => p.id === v)?.name ?? "Former member";
    case "department":
      return l.departments.find((p) => p.id === v)?.name ?? "—";
    case "branch":
      return l.branches.find((p) => p.id === v)?.name ?? "—";
    case "date":
      return new Date(`${String(v)}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    default:
      return String(v);
  }
}

export function FieldInput({ f, value, onChange, l }: { f: Field; value: unknown; onChange: (v: string | boolean) => void; l: Lookups }) {
  const v = value == null ? "" : String(value);
  const common = { className: "input", "aria-label": f.label, disabled: f.readOnly };
  let control: React.ReactNode;
  switch (f.type) {
    case "textarea":
      control = <textarea {...common} rows={4} maxLength={5000} value={v} onChange={(e) => onChange(e.target.value)} />;
      break;
    case "checkbox":
      return (
        <label className="flex items-center gap-2 self-end py-2 text-sm font-semibold text-ink">
          <input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} /> {f.label}
        </label>
      );
    case "select":
    case "person":
    case "department":
    case "branch": {
      const options = f.type === "select" ? f.options ?? [] : (f.type === "person" ? l.people : f.type === "department" ? l.departments : l.branches).map((o) => ({ value: o.id, label: o.name }));
      control = (
        <select {...common} value={v} onChange={(e) => onChange(e.target.value)}>
          <option value="">{f.required ? "Choose…" : "—"}</option>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );
      break;
    }
    default: {
      const type = f.type === "money" || f.type === "number" ? "number" : f.type === "tel" ? "tel" : f.type === "email" ? "email" : f.type === "date" ? "date" : f.type === "month" ? "month" : "text";
      control = <input {...common} type={type} step={f.type === "money" ? "0.01" : undefined} min={f.type === "money" ? 0 : undefined} maxLength={300} value={v} onChange={(e) => onChange(e.target.value)} />;
    }
  }
  return (
    <label className={f.wide ? "sm:col-span-2" : undefined}>
      {label(f)}
      {control}
      {f.help && <span className="mt-1 block text-xs text-subtle">{f.help}</span>}
    </label>
  );
}

/** A form for a set of fields; calls onSave with the values, shows the server's error. */
export function FieldsForm({ fields, initial, l, onSave, onCancel, saveLabel = "Save" }: {
  fields: Field[]; initial: Values; l: Lookups; onSave: (v: Values) => Promise<string | null>; onCancel: () => void; saveLabel?: string;
}) {
  const [values, setValues] = useState<Values>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const err = await onSave(values);
        setBusy(false);
        if (err) setError(err);
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((f) => <FieldInput key={f.key} f={f} l={l} value={values[f.key]} onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))} />)}
      </div>
      {error && <p role="alert" className="alert alert-red text-sm">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? "Saving…" : saveLabel}</button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

/**
 * A section of the profile: its fields as a list, and for HR Admin an Edit button that turns it into a form in place. Masked fields (identity,
 * bank) show "•••• 1234"; HR Admin can press Show to see one in full, and editing loads the full values first (each view is logged).
 */
export function SectionCard({ employeeId, section, values, l, canEdit, canReveal, title, children, viewKeys, editKeys, startEditing = false }: {
  employeeId: string; section: SectionKey; values: Values; l: Lookups; canEdit: boolean; canReveal: boolean; title?: string; children?: React.ReactNode;
  /** Only these fields are shown (a person's own Employment). */ viewKeys?: readonly string[];
  /** Only these fields are in the form (a person editing their own Personal details). */ editKeys?: readonly string[];
  /** Opens straight in the form ("Fill now"). */ startEditing?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const def = SECTIONS[section];
  const shownFields = viewKeys ? def.fields.filter((f) => viewKeys.includes(f.key)) : def.fields;
  const formFields = editKeys ? def.fields.filter((f) => editKeys.includes(f.key)) : def.fields;
  const [editing, setEditing] = useState<Values | null>(canEdit && startEditing ? values : null);
  const [full, setFull] = useState<Values | null>(null);
  const [shownKeys, setShownKeys] = useState<Set<string>>(new Set());
  const masked = def.fields.some((f) => f.mask);

  const loadFull = async (): Promise<Values | null> => {
    if (full) return full;
    const res = await fetch(`${api(employeeId, section)}?reveal=1`, { cache: "no-store" });
    const j = (await res.json().catch(() => null)) as { values?: Values; error?: string } | null;
    if (!res.ok || !j?.values) {
      toast.error(j?.error ?? "The details could not be loaded.");
      return null;
    }
    setFull(j.values);
    return j.values;
  };

  if (editing) {
    return (
      <Panel title={title ?? def.title}>
        <FieldsForm
          fields={formFields}
          initial={editing}
          l={l}
          onCancel={() => setEditing(null)}
          onSave={async (v) => {
            const err = await send(api(employeeId, section), "PATCH", { values: v });
            if (err) return err;
            toast.success(`${def.title} saved.`);
            setEditing(null);
            setFull(null);
            setShownKeys(new Set());
            router.refresh();
            return null;
          }}
        />
      </Panel>
    );
  }

  return (
    <Panel
      title={title ?? def.title}
      action={canEdit && (
        <button className="btn btn-ghost btn-sm" onClick={async () => {
          const v = masked ? await loadFull() : values;
          if (v) setEditing(v);
        }}>
          <Pencil size={14} aria-hidden /> Edit
        </button>
      )}
    >
      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        {shownFields.map((f) => {
          const isShown = f.mask && shownKeys.has(f.key) && full;
          const v = isShown ? full![f.key] : values[f.key];
          return (
            <div key={f.key} className={f.wide ? "sm:col-span-2" : undefined}>
              <dt className="label-xs mb-1">{f.label}</dt>
              <dd className={`flex items-start gap-2 text-sm text-ink ${f.type === "textarea" ? "whitespace-pre-wrap" : ""}`}>
                <span className={f.mask ? "font-mono" : undefined}>{f.mask ? (v == null || v === "" ? "—" : String(v)) : shown(f, v, l)}</span>
                {f.mask && canReveal && values[f.key] != null && (
                  <button
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary"
                    onClick={async () => {
                      if (shownKeys.has(f.key)) return setShownKeys((s) => new Set([...s].filter((k) => k !== f.key)));
                      if (await loadFull()) setShownKeys((s) => new Set(s).add(f.key));
                    }}
                  >
                    {shownKeys.has(f.key) ? <><EyeOff size={12} aria-hidden /> Hide</> : <><Eye size={12} aria-hidden /> Show</>}
                  </button>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      {children}
    </Panel>
  );
}

export function Panel({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-[12px] border border-line bg-white p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
