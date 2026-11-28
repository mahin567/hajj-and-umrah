import { useMemo, useState } from "react";
import { EyeOff, Eye, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { adminFetch, useList } from "@/lib/adminApi";
import { Card, Chips, Empty, ErrorBox, Modal, Pill, Spinner, fmtDate } from "./ui";

const BLANK = { name: "", rating: 5, text: "", approved: true };

const Stars = ({ value }) => (
  <span className="flex items-center gap-0.5 text-gold" aria-label={`${value} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={16} aria-hidden="true" className={n <= value ? "fill-current" : "text-mid/40"} />)}
  </span>
);

/** Only admin writes reviews. Use the customer's real words and publish with their consent. */
function Form({ row, onSaved, onClose }) {
  const [f, setF] = useState(row ? { name: row.name, rating: row.rating, text: row.text, approved: row.approved } : BLANK);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  async function submit(e) {
    e.preventDefault(); setBusy(true); setErrors({});
    const r = await adminFetch(row ? `/reviews/${row.id}/` : "/reviews/", { method: row ? "PATCH" : "POST", body: { ...f, name: f.name.trim(), text: f.text.trim(), rating: Number(f.rating) } });
    setBusy(false);
    if (r.ok) onSaved(r.data);
    else setErrors(r.data && typeof r.data === "object" ? Object.fromEntries(Object.entries(r.data).map(([k, v]) => [k, [].concat(v).join(" ")])) : { _: "Could not save. Please try again." });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {(errors._ || errors.detail) && <ErrorBox>{errors._ || errors.detail}</ErrorBox>}
      <label className="block text-sm">
        <span className="mb-1 block font-medium text-navy">Customer name</span>
        <input className="field" value={f.name} onChange={set("name")} required maxLength={80} placeholder="e.g. Rahim U." aria-invalid={!!errors.name} />
        {errors.name && <span className="err mt-1 block">{errors.name}</span>}
      </label>
      <div className="text-sm">
        <span className="mb-1 block font-medium text-navy">Rating</span>
        <div role="radiogroup" aria-label="Rating" className="flex flex-wrap gap-2">
          {[5, 4, 3, 2, 1].map((n) => (
            <button type="button" key={n} role="radio" aria-checked={Number(f.rating) === n} onClick={() => setF((p) => ({ ...p, rating: n }))} className="chip inline-flex items-center gap-1.5">
              {n}<Star size={14} aria-hidden="true" className="fill-current text-gold" />
            </button>
          ))}
        </div>
        {errors.rating && <span className="err mt-1 block">{errors.rating}</span>}
      </div>
      <label className="block text-sm">
        <span className="mb-1 block font-medium text-navy">Review</span>
        <textarea className="field" rows={5} value={f.text} onChange={set("text")} required minLength={10} maxLength={1500} placeholder="The customer's own words" aria-invalid={!!errors.text} />
        <span className="faint mt-1 block">{f.text.length}/1500 · Only publish words a real customer gave you.</span>
        {errors.text && <span className="err mt-1 block">{errors.text}</span>}
      </label>
      <label className="flex items-center gap-2 text-sm font-medium text-navy"><input type="checkbox" checked={f.approved} onChange={set("approved")} />Show on the website</label>
      <div className="flex justify-end gap-3 border-t border-mid/20 pt-4">
        <button type="button" onClick={onClose} className="btn btn-outline btn-sm">Cancel</button>
        <button type="submit" disabled={busy} className="btn btn-navy btn-sm">{busy ? "Saving…" : "Save"}</button>
      </div>
    </form>
  );
}

export default function Reviews() {
  const { items, setItems, error, reload } = useList("reviews");
  const [view, setView] = useState("all");
  const [editing, setEditing] = useState(null);
  const [problem, setProblem] = useState("");
  const live = (items || []).filter((r) => r.approved).length;
  const shown = useMemo(() => (items || []).filter((r) => (view === "all" ? true : view === "live" ? r.approved : !r.approved)), [items, view]);

  const saved = (row) => {
    setItems((l) => (l.some((x) => x.id === row.id) ? l.map((x) => (x.id === row.id ? row : x)) : [row, ...l]));
    setEditing(null);
  };
  async function toggle(r) {
    setProblem("");
    const res = await adminFetch(`/reviews/${r.id}/`, { method: "PATCH", body: { approved: !r.approved } });
    if (res.ok) setItems((l) => l.map((x) => (x.id === r.id ? { ...x, approved: !r.approved } : x))); else setProblem("Could not save. Please try again.");
  }
  async function remove(r) {
    if (!window.confirm(`Delete the review from ${r.name}? This cannot be undone.`)) return;
    const res = await adminFetch(`/reviews/${r.id}/`, { method: "DELETE" });
    if (res.ok) setItems((l) => l.filter((x) => x.id !== r.id)); else setProblem("Could not delete. Please try again.");
  }

  if (error) return <ErrorBox onRetry={reload}>{error}</ErrorBox>;
  if (!items) return <Spinner />;
  return (
    <div className="space-y-5">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <Chips value={view} onChange={setView} options={[["all", "All", items.length], ["live", "Live on website", live], ["hidden", "Hidden", items.length - live]]} />
        <button type="button" onClick={() => setEditing("new")} className="btn btn-navy btn-sm"><Plus size={16} aria-hidden="true" />Write a review</button>
      </Card>
      {problem && <ErrorBox>{problem}</ErrorBox>}
      {shown.length === 0 ? <Empty>{items.length ? "No reviews here." : "No reviews yet. Press “Write a review” to add the first one."}</Empty> : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {shown.map((r) => (
            <li key={r.id}>
              <Card className="flex h-full flex-col !p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-lg font-semibold text-navy-deep">{r.name}</p>
                  <Pill tone={r.approved ? "approved" : "draft"}>{r.approved ? "Live" : "Hidden"}</Pill>
                </div>
                <p className="mt-1 flex items-center gap-2"><Stars value={r.rating} /><span className="faint">{fmtDate(r.created_at, false)}</span></p>
                <p className="mt-3 flex-1 whitespace-pre-wrap break-words text-sm text-navy-deep/85">{r.text}</p>
                <div className="mt-4 flex items-center gap-2 border-t border-mid/20 pt-4">
                  <button type="button" onClick={() => setEditing(r)} className="btn btn-outline btn-sm !py-1.5"><Pencil size={14} aria-hidden="true" />Edit</button>
                  <button type="button" onClick={() => toggle(r)} className="btn btn-outline btn-sm !py-1.5">
                    {r.approved ? <><EyeOff size={15} aria-hidden="true" />Hide</> : <><Eye size={15} aria-hidden="true" />Publish</>}
                  </button>
                  <button type="button" onClick={() => remove(r)} aria-label={`Delete review from ${r.name}`} className="round-btn ml-auto text-red-700 hover:!bg-red-50"><Trash2 size={16} /></button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {editing && <Modal title={editing === "new" ? "Write a review" : "Edit review"} onClose={() => setEditing(null)}><Form row={editing === "new" ? null : editing} onSaved={saved} onClose={() => setEditing(null)} /></Modal>}
    </div>
  );
}
