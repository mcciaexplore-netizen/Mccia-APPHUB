"use client";

import { useEffect, useRef, useState, useTransition, type InputHTMLAttributes } from "react";
import { useRouter } from "next/navigation";
import { addAgentAction, mapAgent, removeAgentAction, updateAgentAction } from "@/lib/ivr/actions/admin";
import { Alert, Empty } from "@/components/ivr/ui";

export type AgentRowDTO = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  softphoneExtension: string | null;
  agentId: string | null;
  open: number;
  /** Name and email can be changed here (their hub role is Member); otherwise only in Administrator → People. */
  identityEditable: boolean;
};
export type AgentOpt = { id: string; label: string; takenBy: string | null };

type Result = { ok: boolean; error?: string; message?: string };
type Draft = { name: string; email: string; phone: string; softphoneExtension: string; smartfloAgentId: string };
const EMPTY: Draft = { name: "", email: "", phone: "", softphoneExtension: "", smartfloAgentId: "" };

/** The Smartflo agent dropdown: an agent already linked to someone else cannot be picked. */
function AgentSelect({
  value,
  onChange,
  smartflo,
  ownId,
  label,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  smartflo: AgentOpt[];
  ownId: string | null;
  label: string;
  disabled?: boolean;
}) {
  return (
    <select className="input w-auto max-w-[240px]" aria-label={label} value={value} disabled={disabled || smartflo.length === 0} onChange={(e) => onChange(e.target.value)}>
      <option value="">{smartflo.length ? "Not linked" : "No Smartflo agents synced yet"}</option>
      {smartflo.map((a) => (
        <option key={a.id} value={a.id} disabled={!!a.takenBy && a.id !== ownId}>
          {a.label}
          {a.takenBy && a.id !== ownId ? ` (used by ${a.takenBy})` : ""}
        </option>
      ))}
    </select>
  );
}

/** "Add agent": a green button at the top of the page that opens the form. */
export function AddAgentButton({ smartflo }: { smartflo: AgentOpt[] }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ message: string; tempPassword: string | null } | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const close = () => {
    if (pending) return;
    setOpen(false);
    setDraft(EMPTY);
    setError(null);
    setDone(null);
  };

  const submit = () => {
    setError(null);
    start(async () => {
      const r = await addAgentAction({ ...draft, phone: draft.phone || undefined, smartfloAgentId: draft.smartfloAgentId || undefined });
      if (!r.ok) {
        setError(r.error ?? "Something went wrong");
        return;
      }
      setDone({ message: r.message ?? "Agent added.", tempPassword: r.tempPassword ?? null });
      router.refresh();
    });
  };

  const field = (key: keyof Draft, label: string, props: InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="grid gap-1 ivr-label">
      {label}
      <input className="input font-normal text-ink" value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} {...props} />
    </label>
  );

  return (
    <>
      <button type="button" className="btn btn-primary" style={{ background: "var(--c-green)", borderColor: "var(--c-green)", color: "#fff" }} onClick={() => setOpen(true)}>
        Add agent
      </button>
      <dialog
        ref={ref}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        onClick={(e) => {
          if (e.target === ref.current) close();
        }}
        aria-labelledby="add-agent-title"
        className="ivr-modal m-auto w-[min(520px,calc(100vw-2rem))]"
      >
        <div className="grid gap-5 p-6 sm:p-8">
          <div className="flex items-start justify-between gap-3">
            <h2 id="add-agent-title" className="text-2xl">
              {done ? "Agent added" : "Add agent"}
            </h2>
            <button className="btn btn-ghost btn-sm px-2.5" onClick={close} disabled={pending} aria-label="Close">
              ✕
            </button>
          </div>
          {done ? (
            <div className="grid gap-4">
              <Alert kind="success" role="status">
                {done.message}
              </Alert>
              {done.tempPassword && (
                <p className="text-[13px]">
                  Temporary password: <span className="font-mono text-[15px] font-semibold select-all">{done.tempPassword}</span>
                </p>
              )}
              <div className="flex justify-end">
                <button className="btn btn-primary" onClick={close} autoFocus>
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <p className="text-[13px] text-muted">
                A new hub account is made with the Member role and Membership CRM, and the sign-in details are emailed. If the email already has an
                account, that account is given Membership CRM instead.
              </p>
              {field("name", "Name", { required: true, autoFocus: true })}
              {field("email", "Email", { type: "email", required: true })}
              {field("phone", "Phone Smartflo rings", { placeholder: "+91 98765 43210" })}
              {field("softphoneExtension", "Softphone extension", { inputMode: "numeric", placeholder: "060123456", className: "input font-mono font-normal text-ink" })}
              <label className="grid gap-1 ivr-label">
                Smartflo agent
                <AgentSelect label="Smartflo agent" value={draft.smartfloAgentId} onChange={(v) => setDraft({ ...draft, smartfloAgentId: v })} smartflo={smartflo} ownId={null} />
              </label>
              {error && (
                <Alert kind="error" role="alert">
                  {error}
                </Alert>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" className="btn btn-ghost" onClick={close} disabled={pending}>
                  Cancel
                </button>
                <button className="btn btn-primary" disabled={pending || draft.name.trim().length < 2 || !draft.email.trim()}>
                  {pending ? "Adding…" : "Add agent"}
                </button>
              </div>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}

/**
 * The agents (everyone given the Membership CRM application in the hub) with what the CRM keeps about them: the phone Smartflo rings,
 * their browser softphone extension and their Smartflo agent. Edit changes those (and the name and email of a Member's account);
 * Delete takes Membership CRM away and keeps everything else.
 */
export function AgentsManager({ agents, smartflo }: { agents: AgentRowDTO[]; smartflo: AgentOpt[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);

  const run = (fn: () => Promise<Result>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "Saved") : (r.error ?? "Something went wrong") });
      if (r.ok) {
        after?.();
        router.refresh();
      }
    });

  const remove = (u: AgentRowDTO) => {
    const owned = u.open ? `\n\nThey still own ${u.open} open member${u.open === 1 ? "" : "s"}: reassign them in Members and assignment.` : "";
    const ok = window.confirm(`Remove ${u.name} from Membership CRM?\n\nTheir calls and notes will be kept.\nThis only removes their CRM access.${owned}`);
    if (ok) run(() => removeAgentAction(u.id), () => setEdit(null));
  };

  if (!agents.length) {
    return (
      <div className="ivr-card">
        <Empty title="No agents yet">Press Add agent, or give the Membership CRM application to the team in Administrator → Applications.</Empty>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      {msg && (
        <Alert kind={msg.ok ? "success" : "error"} role={msg.ok ? "status" : "alert"}>
          {msg.text}
        </Alert>
      )}
      <div className="ivr-card overflow-x-auto">
        <table className="w-full min-w-[900px] border-collapse text-[13px]">
          <thead>
            <tr>
              <th className="ivr-th">Agent</th>
              <th className="ivr-th">Phone Smartflo rings</th>
              <th className="ivr-th">Softphone extension</th>
              <th className="ivr-th">Smartflo agent</th>
              <th className="ivr-th text-right">Open members</th>
              <th className="ivr-th" />
            </tr>
          </thead>
          <tbody>
            {agents.map((u) => {
              const editing = edit === u.id;
              return (
                <tr key={u.id} className="align-top" data-agent-row={u.id}>
                  <td className="ivr-td">
                    {editing && u.identityEditable ? (
                      <span className="grid gap-1.5">
                        <input className="input" aria-label={`Name of ${u.name}`} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                        <input className="input" type="email" aria-label={`Email of ${u.name}`} value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
                      </span>
                    ) : (
                      <>
                        <span className="font-semibold">{u.name}</span>
                        <span className="block text-[12px] text-muted">{u.email}</span>
                        {editing && <span className="block text-[11.5px] text-muted">Name and email: change in Administrator → People.</span>}
                      </>
                    )}
                  </td>
                  <td className="ivr-td">
                    {editing ? (
                      <input className="input" aria-label={`Phone for ${u.name}`} placeholder="+91 98765 43210" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
                    ) : (
                      <span className="font-mono">{u.phone ?? "–"}</span>
                    )}
                  </td>
                  <td className="ivr-td">
                    {editing ? (
                      <input
                        className="input font-mono"
                        inputMode="numeric"
                        aria-label={`Softphone extension for ${u.name}`}
                        placeholder="060123456"
                        value={draft.softphoneExtension}
                        onChange={(e) => setDraft({ ...draft, softphoneExtension: e.target.value })}
                      />
                    ) : (
                      <span className="font-mono">{u.softphoneExtension ?? "–"}</span>
                    )}
                  </td>
                  <td className="ivr-td">
                    {editing ? (
                      <AgentSelect
                        label={`Smartflo agent for ${u.name}`}
                        value={draft.smartfloAgentId}
                        onChange={(v) => setDraft({ ...draft, smartfloAgentId: v })}
                        smartflo={smartflo}
                        ownId={u.agentId}
                      />
                    ) : (
                      <AgentSelect
                        label={`Smartflo agent for ${u.name}`}
                        value={u.agentId ?? ""}
                        disabled={pending}
                        smartflo={smartflo}
                        ownId={u.agentId}
                        onChange={(id) => {
                          if (id) run(() => mapAgent(id, u.id));
                          else if (u.agentId) run(() => mapAgent(u.agentId!, null));
                        }}
                      />
                    )}
                  </td>
                  <td className="ivr-td text-right tabular-nums">{u.open}</td>
                  <td className="ivr-td whitespace-nowrap text-right">
                    {editing ? (
                      <span className="flex justify-end gap-2">
                        <button
                          className="btn btn-primary btn-sm"
                          disabled={pending}
                          onClick={() =>
                            run(
                              () =>
                                updateAgentAction(u.id, {
                                  name: draft.name,
                                  email: draft.email,
                                  phone: draft.phone || undefined,
                                  softphoneExtension: draft.softphoneExtension,
                                  // Only when changed, so a plain save does not re-link (and re-audit) the same agent.
                                  smartfloAgentId: draft.smartfloAgentId !== (u.agentId ?? "") ? draft.smartfloAgentId : undefined,
                                }),
                              () => setEdit(null),
                            )
                          }
                        >
                          Save
                        </button>
                        <button className="btn btn-ghost btn-sm" onClick={() => setEdit(null)}>
                          Cancel
                        </button>
                      </span>
                    ) : (
                      <span className="flex justify-end gap-2">
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            setEdit(u.id);
                            setDraft({ name: u.name, email: u.email, phone: u.phone ?? "", softphoneExtension: u.softphoneExtension ?? "", smartfloAgentId: u.agentId ?? "" });
                          }}
                        >
                          Edit
                        </button>
                        <button className="btn btn-danger btn-sm" disabled={pending} onClick={() => remove(u)}>
                          Delete
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
