"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Modal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import { ROWS, type RowKind, type Values } from "@/lib/hr/fields";
import { FieldsForm, Panel, api, send, shown, type Lookups } from "./forms";

type Row = { id: string; values: Values };

/** A list on a profile tab (salary changes, reviews, assets, training): a table, and for HR Admin Add / Edit / Delete in a dialog. */
export function RowsTable({ employeeId, section, kind, rows, canEdit, l, quickReturn = false, title, preset }: {
  employeeId: string; section: string; kind: RowKind; rows: Row[]; canEdit: boolean; l: Lookups; /** Assets: a one-press "Mark returned". */ quickReturn?: boolean;
  /** Another heading than the kind's own. */ title?: string; /** Values a new row starts with (and fields given here are not asked for). */ preset?: Values;
}) {
  const router = useRouter();
  const toast = useToast();
  const def = ROWS[kind];
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const fields = def.fields.filter((f) => !preset || !(f.key in preset));
  const columns = fields.filter((f) => !f.wide);
  const notes = fields.filter((f) => f.wide);

  const change = async (body: Record<string, unknown>, done: string): Promise<string | null> => {
    const err = await send(api(employeeId, section), "PATCH", { kind, ...body });
    if (err) return err;
    toast.success(done);
    router.refresh();
    return null;
  };

  return (
    <Panel
      title={title ?? def.title}
      action={canEdit && <button className="btn btn-ghost btn-sm" onClick={() => setEditing("new")}><Plus size={14} aria-hidden /> Add {def.noun}</button>}
    >
      {rows.length === 0 ? (
        <p className="text-sm text-subtle">Nothing recorded yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase tracking-wider text-subtle">
                {columns.map((f) => <th key={f.key} className="px-2 py-2 font-semibold">{f.label}</th>)}
                {canEdit && <th className="px-2 py-2" />}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-line align-top last:border-0">
                  {columns.map((f) => <td key={f.key} className="px-2 py-2 text-ink">{shown(f, r.values[f.key], l)}</td>)}
                  {canEdit && (
                    <td className="whitespace-nowrap px-2 py-2 text-right">
                      {quickReturn && r.values.status === "allocated" && (
                        <button className="btn btn-ghost btn-sm mr-1" onClick={async () => {
                          const err = await change({ op: "update", rowId: r.id, values: { ...r.values, status: "returned", returnedOn: new Date().toISOString().slice(0, 10) } }, "Marked returned.");
                          if (err) toast.error(err);
                        }}>Mark returned</button>
                      )}
                      <button aria-label="Edit" className="p-1.5 text-muted hover:text-primary" onClick={() => setEditing(r)}><Pencil size={14} /></button>
                      <button aria-label="Delete" className="p-1.5 text-muted hover:text-brand-red" onClick={async () => {
                        if (!confirm(`Delete this ${def.noun}?`)) return;
                        const err = await change({ op: "delete", rowId: r.id }, `${def.noun.charAt(0).toUpperCase()}${def.noun.slice(1)} deleted.`);
                        if (err) toast.error(err);
                      }}><Trash2 size={14} /></button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {notes.length > 0 && rows.some((r) => notes.some((f) => r.values[f.key])) && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer font-semibold text-primary">Show {notes.map((f) => f.label.toLowerCase()).join(" and ")}</summary>
              <ul className="mt-2 space-y-2">
                {rows.filter((r) => notes.some((f) => r.values[f.key])).map((r) => (
                  <li key={r.id} className="rounded-[10px] bg-alt p-3">
                    <p className="text-xs font-semibold text-subtle">{shown(columns[0], r.values[columns[0].key], l)}{columns[1] ? ` · ${shown(columns[1], r.values[columns[1].key], l)}` : ""}</p>
                    {notes.map((f) => r.values[f.key] ? <p key={f.key} className="mt-1 whitespace-pre-wrap text-ink">{String(r.values[f.key])}</p> : null)}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      {editing && (
        <Modal title={editing === "new" ? `Add ${def.noun}` : `Edit ${def.noun}`} onClose={() => setEditing(null)}>
          <FieldsForm
            fields={fields}
            l={l}
            initial={editing === "new" ? { ...Object.fromEntries(fields.filter((f) => f.type === "select" && f.required).map((f) => [f.key, f.options?.[0]?.value ?? null])), ...preset } : editing.values}
            onCancel={() => setEditing(null)}
            onSave={async (values) => {
              const err = await change({ op: editing === "new" ? "add" : "update", rowId: editing === "new" ? undefined : editing.id, values: { ...values, ...preset } }, editing === "new" ? "Added." : "Saved.");
              if (!err) setEditing(null);
              return err;
            }}
          />
        </Modal>
      )}
    </Panel>
  );
}
