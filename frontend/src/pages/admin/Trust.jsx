import { useEffect, useRef, useState } from "react";
import { BadgeCheck, EyeOff, ImagePlus, Pencil, Plus, Trash2, X } from "lucide-react";
import { API } from "@/config";
import { adminFetch, adminUpload, shrinkImage, useList } from "@/lib/adminApi";
import { Card, Chips, Empty, ErrorBox, Modal, Spinner } from "./ui";

const errorMap = (d) => (d && typeof d === "object" ? Object.fromEntries(Object.entries(d).map(([k, v]) => [k, [].concat(v).join(" ")])) : { _: "Could not save. Please try again." });

function Field({ label, hint, error, children }) {
  return <label className="block text-sm"><span className="mb-1 block font-medium text-navy">{label}</span>{children}{hint && <span className="faint mt-1 block">{hint}</span>}{error && <span className="err mt-1 block">{error}</span>}</label>;
}
const Buttons = ({ busy, onClose }) => (
  <div className="flex justify-end gap-3 border-t border-mid/20 pt-4">
    <button type="button" onClick={onClose} className="btn btn-outline btn-sm">Cancel</button>
    <button type="submit" disabled={busy} className="btn btn-navy btn-sm">{busy ? "Saving…" : "Save"}</button>
  </div>
);

/* ---------------- Licence ---------------- */
function Licence() {
  const [f, setF] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => { adminFetch("/trust-licence/").then((r) => (r.ok ? setF(r.data) : setErrors({ _: "Could not load the licence." }))); }, []);
  const set = (k) => (e) => { setDone(false); setF((p) => ({ ...p, [k]: e.target.value })); };
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErrors({}); setDone(false);
    const r = await adminFetch("/trust-licence/", { method: "PUT", body: { number: f.number, authority: f.authority, valid_until: f.valid_until, verify_url: f.verify_url } });
    setBusy(false);
    if (r.ok) { setF(r.data); setDone(true); } else setErrors(errorMap(r.data));
  }
  if (!f) return errors._ ? <ErrorBox>{errors._}</ErrorBox> : <Spinner />;
  return (
    <Card>
      <form onSubmit={submit} className="space-y-4">
        <p className="muted text-sm">Shown in the Trust Centre, under the home page and on every Umrah quotation PDF. Leave a box empty and it is simply not shown.</p>
        {errors._ && <ErrorBox>{errors._}</ErrorBox>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Licence number" error={errors.number}><input className="field" value={f.number} onChange={set("number")} maxLength={80} placeholder="e.g. HAB-1234" /></Field>
          <Field label="Issued by" error={errors.authority}><input className="field" value={f.authority} onChange={set("authority")} maxLength={160} placeholder="e.g. Ministry of Religious Affairs" /></Field>
          <Field label="Valid until" error={errors.valid_until}><input className="field" value={f.valid_until} onChange={set("valid_until")} maxLength={60} placeholder="e.g. 31 Dec 2027" /></Field>
          <Field label="Verify link" hint="The official directory page for your licence. Must start with https://" error={errors.verify_url}><input className="field" type="url" value={f.verify_url} onChange={set("verify_url")} maxLength={500} placeholder="https://…" /></Field>
        </div>
        <div className="flex items-center justify-end gap-3 border-t border-mid/20 pt-4">
          {done && <span role="status" className="mr-auto text-sm font-medium text-emerald-700">Saved. It is live on the website.</span>}
          <button type="submit" disabled={busy} className="btn btn-navy btn-sm"><BadgeCheck size={16} aria-hidden="true" />{busy ? "Saving…" : "Save licence"}</button>
        </div>
      </form>
    </Card>
  );
}

/* ---------------- Policies ---------------- */
function PolicyForm({ row, onSaved, onClose }) {
  const [f, setF] = useState(row ? { title: row.title, body: row.body, published: row.published, sort_order: row.sort_order } : { title: "", body: "", published: true, sort_order: "0" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErrors({});
    const r = await adminFetch(row ? `/trust-policies/${row.id}/` : "/trust-policies/", { method: row ? "PATCH" : "POST", body: { ...f, title: f.title.trim(), sort_order: f.sort_order === "" ? 0 : Number(f.sort_order) } });
    setBusy(false);
    if (r.ok) onSaved(r.data); else setErrors(errorMap(r.data));
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      {(errors._ || errors.detail) && <ErrorBox>{errors._ || errors.detail}</ErrorBox>}
      <Field label="Policy title" error={errors.title}><input className="field" value={f.title} onChange={set("title")} required maxLength={120} placeholder="e.g. Cancellation policy" /></Field>
      <Field label="Policy text" hint={`${f.body.length}/6000 · Write as much as you need. Leave a blank line between paragraphs. If empty, visitors see “being published”.`} error={errors.body}><textarea className="field" rows={10} value={f.body} onChange={set("body")} maxLength={6000} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Display order" error={errors.sort_order}><input className="field" type="number" min="0" value={f.sort_order} onChange={set("sort_order")} /></Field>
        <label className="flex items-center gap-2 self-end pb-3 text-sm font-medium text-navy"><input type="checkbox" checked={f.published} onChange={set("published")} />Show on the website</label>
      </div>
      <Buttons busy={busy} onClose={onClose} />
    </form>
  );
}

function Policies() {
  const { items, setItems, error, reload } = useList("trust-policies");
  const [editing, setEditing] = useState(null);
  const [problem, setProblem] = useState("");
  const saved = (row) => { setItems((l) => (l.some((x) => x.id === row.id) ? l.map((x) => (x.id === row.id ? row : x)) : [...l, row]).sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)); setEditing(null); };
  async function remove(p) {
    if (!window.confirm(`Delete “${p.title}”? This cannot be undone.`)) return;
    const r = await adminFetch(`/trust-policies/${p.id}/`, { method: "DELETE" });
    if (r.ok) setItems((l) => l.filter((x) => x.id !== p.id)); else setProblem("Could not delete.");
  }
  if (error) return <ErrorBox onRetry={reload}>{error}</ErrorBox>;
  if (!items) return <Spinner />;
  return (
    <div className="space-y-5">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p className="muted text-sm">Booking, cancellation, refund, privacy and any other written policy shown under “Our policies”.</p>
        <button type="button" onClick={() => setEditing("new")} className="btn btn-navy btn-sm"><Plus size={16} aria-hidden="true" />Add policy</button>
      </Card>
      {problem && <ErrorBox>{problem}</ErrorBox>}
      {!items.length ? <Empty>No policies yet.</Empty> : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {items.map((p) => (
            <li key={p.id}><Card className="flex h-full flex-col !p-5">
              <p className="flex items-center gap-1.5 text-lg font-semibold text-navy-deep">{!p.published && <EyeOff size={16} className="text-navy-deep/50" aria-label="Hidden" />}{p.title}</p>
              <p className={`faint mt-1 line-clamp-3 whitespace-pre-line ${p.body ? "" : "italic"}`}>{p.body || "No text yet. Visitors see “being published”."}</p>
              <div className="mt-auto flex items-center gap-2 border-t border-mid/20 pt-4">
                <button type="button" onClick={() => setEditing(p)} className="btn btn-outline btn-sm !py-1.5"><Pencil size={14} aria-hidden="true" />Edit</button>
                <button type="button" onClick={() => remove(p)} aria-label={`Delete ${p.title}`} className="round-btn ml-auto text-red-700 hover:!bg-red-50"><Trash2 size={16} /></button>
              </div>
            </Card></li>))}
        </ul>)}
      {editing && <Modal title={editing === "new" ? "Add policy" : "Edit policy"} onClose={() => setEditing(null)}><PolicyForm row={editing === "new" ? null : editing} onSaved={saved} onClose={() => setEditing(null)} /></Modal>}
    </div>
  );
}

/* ---------------- Shariah board and team ---------------- */
function PersonForm({ row, group, onSaved, onClose }) {
  const [f, setF] = useState(row ? { name: row.name, role: row.role, bio: row.bio, photo_url: row.photo_url, published: row.published, sort_order: row.sort_order } : { name: "", role: "", bio: "", photo_url: "", published: true, sort_order: "0" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadErr, setUploadErr] = useState("");
  const fileRef = useRef(null);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  async function pickFile(e) {
    const file = e.target.files?.[0]; e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) { setUploadErr("Please choose a picture (JPG, PNG or WebP)."); return; }
    setUploading(true); setUploadErr("");
    const r = await adminUpload("/upload-image/", await shrinkImage(file, 800));
    setUploading(false);
    if (r.ok) setF((p) => ({ ...p, photo_url: `${API}${r.data.path}` }));
    else setUploadErr(r.status === 0 ? "Could not reach the server. Please try again." : [].concat(r.data?.file || r.data?.detail || "Could not upload this picture.").join(" "));
  }
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErrors({});
    const r = await adminFetch(row ? `/trust-people/${row.id}/` : "/trust-people/", { method: row ? "PATCH" : "POST", body: { ...f, group, name: f.name.trim(), photo_url: f.photo_url.trim(), sort_order: f.sort_order === "" ? 0 : Number(f.sort_order) } });
    setBusy(false);
    if (r.ok) onSaved(r.data); else setErrors(errorMap(r.data));
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      {(errors._ || errors.detail) && <ErrorBox>{errors._ || errors.detail}</ErrorBox>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" error={errors.name}><input className="field" value={f.name} onChange={set("name")} required maxLength={120} /></Field>
        <Field label="Role or title (optional)" error={errors.role}><input className="field" value={f.role} onChange={set("role")} maxLength={120} placeholder={group === "board" ? "e.g. Chief Mufti" : "e.g. Operations manager"} /></Field>
      </div>
      <Field label="About (optional)" hint={`${f.bio.length}/1000 · Write as much as you like.`} error={errors.bio}><textarea className="field" rows={5} value={f.bio} onChange={set("bio")} maxLength={1000} /></Field>
      <div>
        <p className="mb-1 text-sm font-medium text-navy">Photo (optional)</p>
        <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-dashed border-mid/60 bg-white p-3">
          {f.photo_url ? <img src={f.photo_url} alt="Chosen photo" className="h-20 w-20 rounded-full object-cover ring-1 ring-mid/30" />
            : <div className="grid h-20 w-20 place-items-center rounded-full bg-sky text-navy/50" aria-hidden="true"><ImagePlus size={26} /></div>}
          <div className="space-y-2">
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={pickFile} />
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className="btn btn-navy btn-sm"><ImagePlus size={16} aria-hidden="true" />{uploading ? "Uploading…" : f.photo_url ? "Change photo" : "Upload from your computer"}</button>
              {f.photo_url && <button type="button" onClick={() => setF((p) => ({ ...p, photo_url: "" }))} className="btn btn-outline btn-sm"><X size={14} aria-hidden="true" />Remove</button>}
            </div>
            <p className="faint">JPG, PNG or WebP. Only publish a photo with the person's consent.</p>
          </div>
        </div>
        {uploadErr && <span role="alert" className="err mt-1 block">{uploadErr}</span>}
        {errors.photo_url && <span className="err mt-1 block">{errors.photo_url}</span>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Display order" error={errors.sort_order}><input className="field" type="number" min="0" value={f.sort_order} onChange={set("sort_order")} /></Field>
        <label className="flex items-center gap-2 self-end pb-3 text-sm font-medium text-navy"><input type="checkbox" checked={f.published} onChange={set("published")} />Show on the website</label>
      </div>
      <Buttons busy={busy || uploading} onClose={onClose} />
    </form>
  );
}

function People({ group }) {
  const board = group === "board";
  const { items: all, setItems, error, reload } = useList("trust-people");
  const [editing, setEditing] = useState(null);
  const [problem, setProblem] = useState("");
  const items = all && all.filter((p) => p.group === group);
  const saved = (row) => { setItems((l) => (l.some((x) => x.id === row.id) ? l.map((x) => (x.id === row.id ? row : x)) : [...l, row])); setEditing(null); };
  async function remove(p) {
    if (!window.confirm(`Delete ${p.name}? This cannot be undone.`)) return;
    const r = await adminFetch(`/trust-people/${p.id}/`, { method: "DELETE" });
    if (r.ok) setItems((l) => l.filter((x) => x.id !== p.id)); else setProblem("Could not delete.");
  }
  if (error) return <ErrorBox onRetry={reload}>{error}</ErrorBox>;
  if (!items) return <Spinner />;
  const sorted = [...items].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  return (
    <div className="space-y-5">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p className="muted text-sm">{board ? "The scholars who guide your programmes, shown under “Shariah board”." : "Your staff, shown under “Our team”."} Only add real people, with their consent.</p>
        <button type="button" onClick={() => setEditing("new")} className="btn btn-navy btn-sm"><Plus size={16} aria-hidden="true" />{board ? "Add board member" : "Add team member"}</button>
      </Card>
      {problem && <ErrorBox>{problem}</ErrorBox>}
      {!sorted.length ? <Empty>No one added yet.</Empty> : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {sorted.map((p) => (
            <li key={p.id}><Card className="flex h-full flex-col !p-5">
              <div className="flex items-center gap-3">
                {p.photo_url ? <img src={p.photo_url} alt="" className="h-14 w-14 rounded-full object-cover" />
                  : <span aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-full bg-sky font-display text-lg text-navy">{p.name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</span>}
                <div className="min-w-0"><p className="flex items-center gap-1.5 font-semibold text-navy-deep">{!p.published && <EyeOff size={15} className="text-navy-deep/50" aria-label="Hidden" />}<span className="truncate">{p.name}</span></p>{p.role && <p className="faint">{p.role}</p>}</div>
              </div>
              {p.bio && <p className="faint mt-3 line-clamp-3 whitespace-pre-line">{p.bio}</p>}
              <div className="mt-auto flex items-center gap-2 border-t border-mid/20 pt-4">
                <button type="button" onClick={() => setEditing(p)} className="btn btn-outline btn-sm !py-1.5"><Pencil size={14} aria-hidden="true" />Edit</button>
                <button type="button" onClick={() => remove(p)} aria-label={`Delete ${p.name}`} className="round-btn ml-auto text-red-700 hover:!bg-red-50"><Trash2 size={16} /></button>
              </div>
            </Card></li>))}
        </ul>)}
      {editing && <Modal title={editing === "new" ? (board ? "Add board member" : "Add team member") : "Edit details"} onClose={() => setEditing(null)}><PersonForm row={editing === "new" ? null : editing} group={group} onSaved={saved} onClose={() => setEditing(null)} /></Modal>}
    </div>
  );
}

/** Everything on the public Trust Centre page, written here. Success stories are the Reviews section; the office address and phone are on the site's contact settings. */
export default function Trust() {
  const [tab, setTab] = useState("licence");
  return (
    <div className="space-y-5">
      <Card><Chips value={tab} onChange={setTab} options={[["licence", "Licence"], ["policies", "Policies"], ["board", "Shariah board"], ["team", "Team"]]} /></Card>
      {tab === "licence" && <Licence />}
      {tab === "policies" && <Policies />}
      {tab === "board" && <People key="board" group="board" />}
      {tab === "team" && <People key="team" group="team" />}
    </div>
  );
}
