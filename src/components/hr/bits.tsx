"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera } from "lucide-react";
import { useToast } from "@/components/Toast";
import { AVATAR_ACCEPT } from "@/lib/avatar-rules";
import { api, send } from "./forms";

/** HR Admin: change or remove the person's profile photo (the same photo the hub shows everywhere). */
export function PhotoButton({ employeeId, hasPhoto }: { employeeId: string; hasPhoto: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-wrap gap-2">
      <input ref={ref} type="file" accept={AVATAR_ACCEPT} className="hidden" onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (!f) return;
        setBusy(true);
        const form = new FormData();
        form.set("photo", f);
        try {
          const res = await fetch(api(employeeId, "personal/photo"), { method: "POST", body: form });
          const j = (await res.json().catch(() => null)) as { error?: string } | null;
          if (!res.ok) toast.error(j?.error ?? "The photo could not be saved.");
          else { toast.success("Photo saved."); router.refresh(); }
        } catch {
          toast.error("The photo could not be saved.");
        }
        setBusy(false);
      }} />
      <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => ref.current?.click()}><Camera size={14} aria-hidden /> {busy ? "Saving…" : hasPhoto ? "Change photo" : "Add photo"}</button>
      {hasPhoto && (
        <button className="btn btn-ghost btn-sm" disabled={busy} onClick={async () => {
          if (!confirm("Remove the profile photo?")) return;
          const err = await send(api(employeeId, "personal/photo"), "DELETE");
          if (err) return toast.error(err);
          toast.success("Photo removed.");
          router.refresh();
        }}>Remove</button>
      )}
    </div>
  );
}

/** HR Admin: a note in the person's HR log (a transfer agreed, a contract renewed, a probation extended...). */
export function AdminNote({ employeeId }: { employeeId: string }) {
  const router = useRouter();
  const toast = useToast();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className="flex flex-col gap-2 sm:flex-row" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      const err = await send(api(employeeId, "admin-log"), "PATCH", { note });
      setBusy(false);
      if (err) return toast.error(err);
      setNote("");
      toast.success("Note added to the log.");
      router.refresh();
    }}>
      <input className="input flex-1" maxLength={300} placeholder="Add a note to the log (e.g. probation extended by 3 months)" value={note} onChange={(e) => setNote(e.target.value)} />
      <button className="btn btn-primary btn-sm" disabled={busy || !note.trim()}>{busy ? "Adding…" : "Add note"}</button>
    </form>
  );
}
