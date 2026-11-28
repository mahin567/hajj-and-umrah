import { useState } from "react";
import { KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import { adminFetch, useList } from "@/lib/adminApi";
import { Card, Empty, ErrorBox, Modal, Pill, Spinner, fmtDate } from "./ui";

const BLANK = { username: "", email: "", password: "", is_superuser: false, is_active: true };

function Field({ label, hint, error, children }) {
  return <label className="block text-sm"><span className="mb-1 block font-medium text-navy">{label}</span>{children}{hint && <span className="faint mt-1 block">{hint}</span>}{error && <span className="err mt-1 block">{error}</span>}</label>;
}

function Form({ row, onSaved, onClose }) {
  const [f, setF] = useState(row ? { ...BLANK, username: row.username, email: row.email || "", is_superuser: row.is_superuser, is_active: row.is_active } : BLANK);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErrors({});
    const body = { username: f.username.trim(), email: f.email.trim(), is_superuser: f.is_superuser, is_active: f.is_active, ...(f.password ? { password: f.password } : {}) };
    const r = await adminFetch(row ? `/users/${row.id}/` : "/users/", { method: row ? "PATCH" : "POST", body });
    setBusy(false);
    if (r.ok) onSaved(r.data);
    else setErrors(r.data && typeof r.data === "object" ? Object.fromEntries(Object.entries(r.data).map(([k, v]) => [k, [].concat(v).join(" ")])) : { _: r.status === 0 ? "Cannot reach the server." : "Could not save." });
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      {(errors._ || errors.detail) && <ErrorBox>{errors._ || errors.detail}</ErrorBox>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Username" hint="Used to sign in. Letters and numbers, no spaces." error={errors.username}><input className="field" value={f.username} onChange={set("username")} required minLength={3} maxLength={150} autoComplete="off" autoFocus={!row} /></Field>
        <Field label="Email (optional)" hint="Only a contact address for your own records." error={errors.email}><input className="field" type="email" value={f.email} onChange={set("email")} maxLength={254} autoComplete="off" /></Field>
        <div className="sm:col-span-2"><Field label={row ? "New password (leave empty to keep the old one)" : "Password"} hint="At least 10 characters. A full admin can set a new password here at any time." error={errors.password}>
          <input className="field" type="password" value={f.password} onChange={set("password")} required={!row} autoComplete="new-password" maxLength={128} /></Field></div>
        <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" className="mt-1" checked={f.is_superuser} onChange={set("is_superuser")} /><span><b className="text-navy">Full admin</b><span className="faint block">Can also create and manage users. Leave off for normal staff: they can use everything else in the panel.</span></span></label>
        {row && <label className="flex items-center gap-2 text-sm font-medium text-navy sm:col-span-2"><input type="checkbox" checked={f.is_active} onChange={set("is_active")} />Active (untick to block this person from signing in)</label>}
      </div>
      <div className="flex justify-end gap-3 border-t border-mid/20 pt-4">
        <button type="button" onClick={onClose} className="btn btn-outline btn-sm">Cancel</button>
        <button type="submit" disabled={busy} className="btn btn-navy btn-sm">{busy ? "Saving…" : row ? "Save" : "Create user"}</button>
      </div>
    </form>
  );
}

export default function Users({ me }) {
  const { items, setItems, error, reload } = useList("users");
  const [editing, setEditing] = useState(null);
  const [problem, setProblem] = useState("");
  async function remove(u) {
    if (!window.confirm(`Delete the user "${u.username}"? They will no longer be able to sign in.`)) return;
    setProblem("");
    const r = await adminFetch(`/users/${u.id}/`, { method: "DELETE" });
    if (r.ok) setItems((l) => l.filter((x) => x.id !== u.id)); else setProblem(r.data?.detail || "Could not delete.");
  }
  const saved = (row) => { setItems((l) => (l.some((x) => x.id === row.id) ? l.map((x) => (x.id === row.id ? row : x)) : [...l, row]).sort((a, b) => a.username.localeCompare(b.username))); setEditing(null); };
  if (error) return <ErrorBox onRetry={reload}>{error}</ErrorBox>;
  if (!items) return <Spinner />;
  return (
    <div className="space-y-5">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p className="muted max-w-2xl text-sm">People who can sign in to this admin panel. <b>Staff</b> can use everything except this page. A <b>Full admin</b> can also add and remove people. Only full admins see this page.</p>
        <button type="button" onClick={() => setEditing("new")} className="btn btn-navy btn-sm"><Plus size={16} aria-hidden="true" />Add user</button>
      </Card>
      {problem && <ErrorBox>{problem}</ErrorBox>}
      {!items.length ? <Empty>No users yet.</Empty> : (
        <ul className="grid gap-3">
          {items.map((u) => (
            <li key={u.id}><Card className="flex flex-wrap items-center gap-x-5 gap-y-2 !p-4">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium text-navy-deep">{u.username}{u.username === me && <span className="faint">(you)</span>}
                  <Pill tone={u.is_superuser ? "hajj" : "umrah"}>{u.is_superuser ? "Full admin" : "Staff"}</Pill>
                  {!u.is_active && <Pill tone="cancelled">Disabled</Pill>}</p>
                <p className="faint mt-0.5 truncate">{u.email || "No email"} · Last sign-in: {fmtDate(u.last_login)}</p>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setEditing(u)} className="btn btn-outline btn-sm !py-1.5"><Pencil size={14} aria-hidden="true" />Edit</button>
                <button type="button" onClick={() => setEditing(u)} aria-label={`Set a new password for ${u.username}`} className="round-btn" title="Set a new password"><KeyRound size={16} /></button>
                {u.username !== me && <button type="button" onClick={() => remove(u)} aria-label={`Delete ${u.username}`} className="round-btn text-red-700 hover:!bg-red-50"><Trash2 size={16} /></button>}
              </div>
            </Card></li>))}
        </ul>)}
      {editing && <Modal title={editing === "new" ? "Add user" : `Edit ${editing.username}`} onClose={() => setEditing(null)}><Form row={editing === "new" ? null : editing} onSaved={saved} onClose={() => setEditing(null)} /></Modal>}
    </div>
  );
}
