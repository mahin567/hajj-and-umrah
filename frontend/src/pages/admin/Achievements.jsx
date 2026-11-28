import { useRef, useState } from "react";
import { ImagePlus, Pencil, Plus, Trash2, EyeOff, X } from "lucide-react";
import { API } from "@/config";
import { adminFetch, adminUpload, shrinkImage, useList } from "@/lib/adminApi";
import { Card, Empty, ErrorBox, Modal, Spinner } from "./ui";

const BLANK = { value: "", title: "", note: "", image_url: "", published: true, sort_order: "0" };

function Field({ label, hint, error, children }) {
  return <label className="block text-sm"><span className="mb-1 block font-medium text-navy">{label}</span>{children}{hint && <span className="faint mt-1 block">{hint}</span>}{error && <span className="err mt-1 block">{error}</span>}</label>;
}

function Form({ row, onSaved, onClose }) {
  const [f, setF] = useState(row ? { ...BLANK, ...Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v ?? ""])) } : BLANK);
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
    const r = await adminUpload("/upload-image/", await shrinkImage(file));
    setUploading(false);
    if (r.ok) setF((p) => ({ ...p, image_url: `${API}${r.data.path}` }));
    else setUploadErr(r.status === 0 ? "Could not reach the server. Please try again." : [].concat(r.data?.file || r.data?.detail || "Could not upload this picture.").join(" "));
  }

  async function submit(e) {
    e.preventDefault(); setBusy(true); setErrors({});
    const body = { value: f.value.trim(), title: f.title.trim(), note: f.note.trim(), image_url: f.image_url.trim(), published: f.published, sort_order: f.sort_order === "" ? 0 : Number(f.sort_order) };
    const r = await adminFetch(row ? `/achievements/${row.id}/` : "/achievements/", { method: row ? "PATCH" : "POST", body });
    setBusy(false);
    if (r.ok) onSaved(r.data);
    else setErrors(r.data && typeof r.data === "object" ? Object.fromEntries(Object.entries(r.data).map(([k, v]) => [k, [].concat(v).join(" ")])) : { _: "Could not save." });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {(errors._ || errors.detail) && <ErrorBox>{errors._ || errors.detail}</ErrorBox>}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-3"><Field label="Title" hint="A short heading, as many words as you need (up to 200 characters)." error={errors.title}><input className="field" value={f.title} onChange={set("title")} required maxLength={200} placeholder="e.g. We served 5,000 pilgrims" /></Field></div>
        <div className="sm:col-span-3"><Field label="Details (optional)" hint={`${f.note.length}/1500 · Write as much as you like. Leave a blank line between paragraphs.`} error={errors.note}><textarea className="field" rows={6} value={f.note} onChange={set("note")} maxLength={1500} /></Field></div>
        <div className="sm:col-span-3">
          <p className="mb-1 text-sm font-medium text-navy">Picture (optional)</p>
          <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-dashed border-mid/60 bg-white p-3">
            {f.image_url
              ? <img src={f.image_url} alt="Chosen picture" className="h-24 w-36 rounded-xl object-cover ring-1 ring-mid/30" />
              : <div className="grid h-24 w-36 place-items-center rounded-xl bg-sky text-navy/50" aria-hidden="true"><ImagePlus size={28} /></div>}
            <div className="space-y-2">
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={pickFile} />
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className="btn btn-navy btn-sm"><ImagePlus size={16} aria-hidden="true" />{uploading ? "Uploading…" : f.image_url ? "Change picture" : "Upload from your computer"}</button>
                {f.image_url && <button type="button" onClick={() => setF((p) => ({ ...p, image_url: "" }))} className="btn btn-outline btn-sm"><X size={14} aria-hidden="true" />Remove</button>}
              </div>
              <p className="faint">JPG, PNG or WebP. Big photos are shrunk automatically.</p>
            </div>
          </div>
          {uploadErr && <span role="alert" className="err mt-1 block">{uploadErr}</span>}
          {errors.image_url && <span className="err mt-1 block">{errors.image_url}</span>}
        </div>
        <Field label="Big number or word (optional)" hint="e.g. 5,000+ or 15 years" error={errors.value}><input className="field" value={f.value} onChange={set("value")} maxLength={30} /></Field>
        <Field label="Display order" error={errors.sort_order}><input className="field" type="number" min="0" value={f.sort_order} onChange={set("sort_order")} /></Field>
        <label className="flex items-center gap-2 self-end pb-3 text-sm font-medium text-navy"><input type="checkbox" checked={f.published} onChange={set("published")} />Show on the website</label>
      </div>
      <p className="faint">Only enter facts you can prove. They appear on the home page exactly as typed.</p>
      <div className="flex justify-end gap-3 border-t border-mid/20 pt-4">
        <button type="button" onClick={onClose} className="btn btn-outline btn-sm">Cancel</button>
        <button type="submit" disabled={busy || uploading} className="btn btn-navy btn-sm">{busy ? "Saving…" : "Save"}</button>
      </div>
    </form>
  );
}

export default function Achievements() {
  const { items, setItems, error, reload } = useList("achievements");
  const [editing, setEditing] = useState(null);
  const [problem, setProblem] = useState("");
  async function remove(a) {
    if (!window.confirm(`Delete "${a.value} ${a.title}"?`.replace('" ', '"'))) return;
    const r = await adminFetch(`/achievements/${a.id}/`, { method: "DELETE" });
    if (r.ok) setItems((l) => l.filter((x) => x.id !== a.id)); else setProblem("Could not delete.");
  }
  const saved = (row) => { setItems((l) => (l.some((x) => x.id === row.id) ? l.map((x) => (x.id === row.id ? row : x)) : [...l, row]).sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)); setEditing(null); };
  if (error) return <ErrorBox onRetry={reload}>{error}</ErrorBox>;
  if (!items) return <Spinner />;
  return (
    <div className="space-y-5">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p className="muted text-sm">These appear in the “Our achievements” section of the home page. The section is hidden until you add one.</p>
        <button type="button" onClick={() => setEditing("new")} className="btn btn-navy btn-sm"><Plus size={16} aria-hidden="true" />Add achievement</button>
      </Card>
      {problem && <ErrorBox>{problem}</ErrorBox>}
      {!items.length ? <Empty>No achievements yet.</Empty> : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((a) => (
            <li key={a.id}><Card className="flex h-full flex-col overflow-hidden !p-0">
              {a.image_url && <img src={a.image_url} alt="" className="h-40 w-full object-cover" />}
              <div className="flex flex-1 flex-col p-5">
                {a.value && <p className="flex items-center gap-1.5 font-display text-3xl font-semibold text-navy">{!a.published && <EyeOff size={16} className="text-navy-deep/50" aria-label="Hidden" />}{a.value}</p>}
                <p className="flex items-start gap-1.5 text-navy-deep">{!a.value && !a.published && <EyeOff size={16} className="mt-1 shrink-0 text-navy-deep/50" aria-label="Hidden" />}<span className="font-medium">{a.title}</span></p>
                {a.note && <p className="faint mt-1 line-clamp-4 whitespace-pre-line">{a.note}</p>}
                <div className="mt-auto flex items-center gap-2 border-t border-mid/20 pt-4">
                  <button type="button" onClick={() => setEditing(a)} className="btn btn-outline btn-sm !py-1.5"><Pencil size={14} aria-hidden="true" />Edit</button>
                  <button type="button" onClick={() => remove(a)} aria-label={`Delete ${a.title}`} className="round-btn ml-auto text-red-700 hover:!bg-red-50"><Trash2 size={16} /></button>
                </div>
              </div>
            </Card></li>))}
        </ul>)}
      {editing && <Modal title={editing === "new" ? "Add achievement" : "Edit achievement"} onClose={() => setEditing(null)}><Form row={editing === "new" ? null : editing} onSaved={saved} onClose={() => setEditing(null)} /></Modal>}
    </div>
  );
}
