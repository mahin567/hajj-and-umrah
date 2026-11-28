import { useMemo, useRef, useState } from "react";
import { ImagePlus, Pencil, Plus, Trash2, EyeOff, X } from "lucide-react";
import { API } from "@/config";
import { adminFetch, adminUpload, shrinkImage, useList } from "@/lib/adminApi";
import { Card, Chips, Empty, ErrorBox, Modal, Pill, Spinner } from "./ui";

const BLANK = { kind: "article", title: "", summary: "", body: "", cover_url: "", youtube_url: "", published: false, published_at: "", slug: "" };

function Field({ label, hint, error, children }) {
  return <label className="block text-sm"><span className="mb-1 block font-medium text-navy">{label}</span>{children}{hint && <span className="faint mt-1 block">{hint}</span>}{error && <span className="err mt-1 block">{error}</span>}</label>;
}

function PostForm({ post, onSaved, onClose }) {
  const [f, setF] = useState(post ? { ...BLANK, ...Object.fromEntries(Object.entries(post).map(([k, v]) => [k, v ?? ""])) } : BLANK);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadErr, setUploadErr] = useState("");
  const fileRef = useRef(null);
  async function pickFile(e) {
    const file = e.target.files?.[0]; e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) { setUploadErr("Please choose a picture (JPG, PNG or WebP)."); return; }
    setUploading(true); setUploadErr("");
    const r = await adminUpload("/upload-image/", await shrinkImage(file));
    setUploading(false);
    if (r.ok) setF((p) => ({ ...p, cover_url: `${API}${r.data.path}` }));
    else setUploadErr(r.status === 0 ? "Could not reach the server. Please try again." : [].concat(r.data?.file || r.data?.detail || "Could not upload this picture.").join(" "));
  }
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErrors({});
    const body = { kind: f.kind, title: f.title, summary: f.summary, body: f.body, cover_url: f.cover_url.trim(), youtube_url: f.kind === "video" ? f.youtube_url.trim() : "", published: f.published, published_at: f.published_at || null };
    if (f.slug.trim()) body.slug = f.slug.trim();
    const r = await adminFetch(post ? `/posts/${post.id}/` : "/posts/", { method: post ? "PATCH" : "POST", body });
    setBusy(false);
    if (r.ok) onSaved(r.data);
    else setErrors(r.data && typeof r.data === "object" ? Object.fromEntries(Object.entries(r.data).map(([k, v]) => [k, [].concat(v).join(" ")])) : { _: "Could not save. Please try again." });
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      {(errors._ || errors.detail) && <ErrorBox>{errors._ || errors.detail}</ErrorBox>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Type" error={errors.kind}><select className="field" value={f.kind} onChange={set("kind")}><option value="article">Written article</option><option value="video">YouTube video</option></select></Field>
        <div className="sm:col-span-2"><Field label="Title" error={errors.title}><input required className="field" maxLength={200} value={f.title} onChange={set("title")} /></Field></div>
        {f.kind === "video" && <div className="sm:col-span-3"><Field label="YouTube link" hint="e.g. https://www.youtube.com/watch?v=… or https://youtu.be/…" error={errors.youtube_url}><input type="url" className="field" value={f.youtube_url} onChange={set("youtube_url")} /></Field></div>}
        <div className="sm:col-span-3"><Field label="Short summary" hint="Shown on the list page" error={errors.summary}><input className="field" maxLength={300} value={f.summary} onChange={set("summary")} /></Field></div>
        <div className="sm:col-span-3"><Field label={f.kind === "video" ? "Text under the video (optional)" : "Article text"} hint="Plain text. Leave a blank line between paragraphs." error={errors.body}><textarea rows={10} className="field" value={f.body} onChange={set("body")} /></Field></div>
        {f.kind === "article" && (
          <div className="sm:col-span-3">
            <p className="mb-1 text-sm font-medium text-navy">Picture (optional)</p>
            <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-dashed border-mid/50 bg-white/70 p-3">
              {f.cover_url
                ? <img src={f.cover_url} alt="Chosen picture" className="h-24 w-36 rounded-xl object-cover ring-1 ring-mid/25" />
                : <div className="grid h-24 w-36 place-items-center rounded-xl bg-sky text-navy/50" aria-hidden="true"><ImagePlus size={28} /></div>}
              <div className="space-y-2">
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={pickFile} />
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className="btn btn-navy btn-sm"><ImagePlus size={16} aria-hidden="true" />{uploading ? "Uploading…" : f.cover_url ? "Change picture" : "Upload from your computer"}</button>
                  {f.cover_url && <button type="button" onClick={() => setF((p) => ({ ...p, cover_url: "" }))} className="btn btn-outline btn-sm"><X size={14} aria-hidden="true" />Remove</button>}
                </div>
                <p className="faint">JPG, PNG or WebP. Big photos are shrunk automatically.</p>
              </div>
            </div>
            {uploadErr && <span role="alert" className="err mt-1 block">{uploadErr}</span>}
            {errors.cover_url && <span className="err mt-1 block">{errors.cover_url}</span>}
            <details className="mt-2 text-sm"><summary className="cursor-pointer text-navy">Or paste a picture address</summary>
              <input className="field mt-2" aria-label="Picture address" placeholder="https://…" value={f.cover_url} onChange={set("cover_url")} /></details>
          </div>
        )}
        <Field label="Date shown" error={errors.published_at}><input type="date" className="field" value={f.published_at} onChange={set("published_at")} /></Field>
        <label className="flex items-center gap-2 self-end pb-3 text-sm font-medium text-navy"><input type="checkbox" checked={f.published} onChange={set("published")} />Publish on the website</label>
      </div>
      <div className="flex flex-wrap justify-end gap-3 border-t border-mid/20 pt-4">
        <button type="button" onClick={onClose} className="btn btn-outline btn-sm">Cancel</button>
        <button type="submit" disabled={busy || uploading} className="btn btn-navy btn-sm">{busy ? "Saving…" : post ? "Save changes" : "Add post"}</button>
      </div>
    </form>
  );
}

export default function Blog() {
  const { items, setItems, error, reload } = useList("posts");
  const [view, setView] = useState("all");
  const [editing, setEditing] = useState(null);
  const [problem, setProblem] = useState("");
  const shown = useMemo(() => (items || []).filter((p) => view === "all" || p.kind === view), [items, view]);
  async function toggle(p) {
    setProblem("");
    const r = await adminFetch(`/posts/${p.id}/`, { method: "PATCH", body: { published: !p.published } });
    if (r.ok) setItems((l) => l.map((x) => (x.id === p.id ? r.data : x))); else setProblem("Could not save that change.");
  }
  async function remove(p) {
    if (!window.confirm(`Delete "${p.title}"? This cannot be undone.`)) return;
    const r = await adminFetch(`/posts/${p.id}/`, { method: "DELETE" });
    if (r.ok) setItems((l) => l.filter((x) => x.id !== p.id)); else setProblem("Could not delete. Please try again.");
  }
  const saved = (row) => { setItems((l) => (l.some((x) => x.id === row.id) ? l.map((x) => (x.id === row.id ? row : x)) : [row, ...l])); setEditing(null); };
  if (error) return <ErrorBox onRetry={reload}>{error}</ErrorBox>;
  if (!items) return <Spinner />;
  return (
    <div className="space-y-5">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <Chips value={view} onChange={setView} options={[["all", "All", items.length], ["article", "Articles", items.filter((p) => p.kind === "article").length], ["video", "Videos", items.filter((p) => p.kind === "video").length]]} />
        <button type="button" onClick={() => setEditing("new")} className="btn btn-navy btn-sm"><Plus size={16} aria-hidden="true" />Add post</button>
      </Card>
      {problem && <ErrorBox>{problem}</ErrorBox>}
      {!shown.length ? <Empty>No posts yet. Click “Add post” to write an article or add a YouTube video.</Empty> : (
        <ul className="grid gap-4 xl:grid-cols-2">
          {shown.map((p) => (
            <li key={p.id}><Card className="h-full !p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="flex min-w-0 items-center gap-1.5 break-words text-lg font-semibold text-navy-deep">{!p.published && <EyeOff size={16} className="shrink-0 text-navy-deep/50" aria-label="Not published" />}{p.title}</p>
                <Pill tone={p.kind === "video" ? "umrah" : "hajj"}>{p.kind === "video" ? "Video" : "Article"}</Pill>
              </div>
              <p className="faint mt-1">{p.published ? "Live on the website" : "Draft, hidden"}{p.published_at ? ` · ${p.published_at}` : ""}</p>
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-mid/20 pt-4">
                <button type="button" onClick={() => toggle(p)} aria-pressed={p.published} className="btn btn-outline btn-sm !py-1.5">{p.published ? "Published" : "Draft"}</button>
                <button type="button" onClick={() => setEditing(p)} className="btn btn-outline btn-sm !py-1.5"><Pencil size={14} aria-hidden="true" />Edit</button>
                <button type="button" onClick={() => remove(p)} aria-label={`Delete ${p.title}`} className="round-btn ml-auto text-red-700 hover:!bg-red-50"><Trash2 size={16} /></button>
              </div>
            </Card></li>
          ))}
        </ul>
      )}
      {editing && <Modal title={editing === "new" ? "Add post" : "Edit post"} onClose={() => setEditing(null)}><PostForm post={editing === "new" ? null : editing} onSaved={saved} onClose={() => setEditing(null)} /></Modal>}
    </div>
  );
}
