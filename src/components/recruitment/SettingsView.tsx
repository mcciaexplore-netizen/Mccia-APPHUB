"use client";

import { useState } from "react";
import { useConfirm } from "@/components/ConfirmDialog";
import { addRecruiterAction, removeRecruiterAction, saveDepartmentAction, saveEmailTemplatesAction, saveRoundNamesAction, setDepartmentActiveAction } from "@/lib/recruitment/actions/admin";
import { PersonPicker } from "./Dialogs";
import { Badge } from "./ui";
import { useAct } from "./use-act";

type Dept = { id: string; name: string; description: string | null; headUserId: string | null; headName: string | null; isActive: boolean };
type Recruiter = { id: string; userId: string; name: string; email: string; departmentId: string | null; departmentName: string | null };
type Person = { id: string; name: string; email: string };
type Email = { key: string; label: string; subject: string; body: string };

const label = (t: string) => <span className="label-xs mb-1 block">{t}</span>;

function DepartmentRow({ d }: { d: Dept }) {
  const { pending, act } = useAct();
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(d.name);
  const [description, setDescription] = useState(d.description ?? "");
  const [head, setHead] = useState<Person | null>(d.headUserId ? { id: d.headUserId, name: d.headName ?? "Head", email: "" } : null);
  if (!edit) {
    return (
      <tr>
        <td className="font-semibold">{d.name}<span className="block text-xs font-normal text-subtle">{d.description}</span></td>
        <td>{d.headName ?? <span className="text-subtle">–</span>}</td>
        <td>{d.isActive ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>}</td>
        <td><div className="flex justify-end gap-1.5">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEdit(true)}>Edit</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => act(() => setDepartmentActiveAction(d.id, !d.isActive))}>{d.isActive ? "Deactivate" : "Reactivate"}</button>
        </div></td>
      </tr>
    );
  }
  return (
    <tr>
      <td colSpan={4}>
        <form className="grid gap-2 sm:grid-cols-[1fr_1.4fr_1.2fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); act(() => saveDepartmentAction(d.id, { name, description, headUserId: head?.id ?? "" }), { after: () => setEdit(false) }); }}>
          <label>{label("Name")}<input className="input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label>{label("Description")}<input className="input" maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
          <div>{label("Head of department")}<PersonPicker label="Head of department" value={head} onPick={setHead} /></div>
          <div className="flex gap-1.5"><button className="btn btn-primary btn-sm" disabled={pending || !name.trim()}>Save</button><button type="button" className="btn btn-ghost btn-sm" onClick={() => setEdit(false)}>Cancel</button></div>
        </form>
      </td>
    </tr>
  );
}

function Departments({ departments }: { departments: Dept[] }) {
  const { pending, act } = useAct();
  const [name, setName] = useState("");
  return (
    <section className="space-y-3">
      <div className="table-wrap"><table>
        <thead><tr><th>Department</th><th>Head</th><th>Status</th><th className="text-right">Actions</th></tr></thead>
        <tbody>{departments.map((d) => <DepartmentRow key={d.id} d={d} />)}</tbody>
      </table></div>
      <form className="glass flex flex-wrap items-end gap-2 p-4" onSubmit={(e) => { e.preventDefault(); act(() => saveDepartmentAction(null, { name }), { after: () => setName("") }); }}>
        <label className="min-w-56 flex-1">{label("Add a department")}<input className="input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Events" /></label>
        <button className="btn btn-primary btn-sm" disabled={pending || !name.trim()}>Add department</button>
      </form>
    </section>
  );
}

function Recruiters({ recruiters, departments }: { recruiters: Recruiter[]; departments: Dept[] }) {
  const { pending, act } = useAct();
  const confirm = useConfirm();
  const [who, setWho] = useState<Person | null>(null);
  const [scope, setScope] = useState("global");
  return (
    <section className="space-y-3">
      <p className="text-sm text-muted">A <b>global admin</b> recruits for every department and can change these settings. A <b>department admin</b> sees only that department&apos;s jobs, candidates, interviews and offers. The hub&apos;s Support Admin, Super Admin and HR Admin are global without being listed.</p>
      <div className="table-wrap"><table>
        <thead><tr><th>Person</th><th>Access</th><th className="text-right" /></tr></thead>
        <tbody>
          {recruiters.map((r) => (
            <tr key={r.id}>
              <td className="font-semibold">{r.name}<span className="block text-xs font-normal text-subtle">{r.email}</span></td>
              <td>{r.departmentId ? <Badge tone="blue">Department admin: {r.departmentName}</Badge> : <Badge tone="purple">Global admin</Badge>}</td>
              <td className="text-right"><button type="button" className="btn btn-ghost btn-sm text-brand-red" disabled={pending}
                onClick={async () => { if (await confirm({ title: `Remove ${r.name}'s access?`, message: r.departmentId ? `They will no longer recruit for ${r.departmentName}.` : "They will no longer be a global admin.", confirmLabel: "Remove", danger: true })) act(() => removeRecruiterAction(r.id)); }}>Remove access</button></td>
            </tr>
          ))}
          {recruiters.length === 0 && <tr><td colSpan={3} className="text-subtle">Nobody yet.</td></tr>}
        </tbody>
      </table></div>
      <form className="glass grid gap-3 p-4 sm:grid-cols-[1.4fr_1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); if (who) act(() => addRecruiterAction(who.id, scope === "global" ? null : scope), { after: () => setWho(null) }); }}>
        <div>{label("Person")}<PersonPicker label="Person" value={who} onPick={setWho} /></div>
        <label>{label("Access")}
          <select className="input" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="global">Global admin (all departments)</option>
            {departments.filter((d) => d.isActive).map((d) => <option key={d.id} value={d.id}>Department admin: {d.name}</option>)}
          </select></label>
        <button className="btn btn-primary btn-sm" disabled={pending || !who}>Add</button>
      </form>
    </section>
  );
}

function Rounds({ initial }: { initial: string[] }) {
  const { pending, act } = useAct();
  const [text, setText] = useState(initial.join("\n"));
  return (
    <form className="glass space-y-3 p-4" onSubmit={(e) => { e.preventDefault(); act(() => saveRoundNamesAction(text.split("\n"))); }}>
      <label className="block">{label("Round names, one per line (offered when creating a job and scheduling)")}<textarea className="input min-h-40" value={text} onChange={(e) => setText(e.target.value)} /></label>
      <button className="btn btn-primary btn-sm" disabled={pending}>Save</button>
    </form>
  );
}

function Emails({ initial }: { initial: Email[] }) {
  const { pending, act } = useAct();
  const [list, setList] = useState(initial);
  const set = (k: string, p: Partial<Email>) => setList((l) => l.map((x) => (x.key === k ? { ...x, ...p } : x)));
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); act(() => saveEmailTemplatesAction(Object.fromEntries(list.map((x) => [x.key, { subject: x.subject, body: x.body }])))); }}>
      <p className="text-sm text-muted">The emails candidates get. Placeholders: {"{candidate} {job} {department} {date} {time} {round} {location} {link} {salary} {joining} {expires}"}. A line that is only a placeholder with nothing to fill is left out.</p>
      {list.map((x) => (
        <fieldset key={x.key} className="glass space-y-2 p-4">
          <legend className="px-1 text-sm font-bold text-ink">{x.label}</legend>
          <label className="block">{label("Subject")}<input className="input" maxLength={200} value={x.subject} onChange={(e) => set(x.key, { subject: e.target.value })} /></label>
          <label className="block">{label("Body")}<textarea className="input min-h-36" maxLength={5000} value={x.body} onChange={(e) => set(x.key, { body: e.target.value })} /></label>
        </fieldset>
      ))}
      <button className="btn btn-primary btn-sm" disabled={pending}>Save email templates</button>
    </form>
  );
}

const TABS = [
  { key: "departments", label: "Departments" },
  { key: "admins", label: "Department admins" },
  { key: "rounds", label: "Interview templates" },
  { key: "emails", label: "Email templates" },
] as const;

/** Recruitment → Settings (global admins): departments, who recruits, round names, candidate emails. */
export function SettingsView({ departments, recruiters, rounds, emails }: { departments: Dept[]; recruiters: Recruiter[]; rounds: string[]; emails: Email[] }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("departments");
  return (
    <div className="space-y-4">
      <div role="tablist" className="flex flex-wrap gap-1 border-b border-line">
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${tab === t.key ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink"}`}>{t.label}</button>
        ))}
      </div>
      {tab === "departments" && <Departments departments={departments} />}
      {tab === "admins" && <Recruiters recruiters={recruiters} departments={departments} />}
      {tab === "rounds" && <Rounds initial={rounds} />}
      {tab === "emails" && <Emails initial={emails} />}
    </div>
  );
}
