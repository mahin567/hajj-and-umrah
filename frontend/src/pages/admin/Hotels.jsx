import { useMemo, useState } from "react";
import { ExternalLink, EyeOff, Pencil, Plus, Trash2 } from "lucide-react";
import { adminFetch, useList } from "@/lib/adminApi";
import { Card, Chips, Empty, ErrorBox, Modal, Pill, Spinner } from "./ui";
import { zoneFor, zoneRange } from "@/lib/zones";

const METHOD = [["walking", "Walking route"], ["straight", "Straight line"], ["unverified", "Approximate, not verified"]];
const BLANK = { name: "", city: "Makkah", stars: "", distance_m: "", distance_method: "unverified", lat: "", lng: "", website: "", photos: "", match_text: "", published: true, sort_order: "0", slug: "", address: "", last_verified: "" };

function Field({ label, hint, error, children }) {
  return <label className="block text-sm"><span className="mb-1 block font-medium text-navy">{label}</span>{children}{hint && <span className="faint mt-1 block">{hint}</span>}{error && <span className="err mt-1 block">{error}</span>}</label>;
}

function HotelForm({ hotel, onSaved, onClose }) {
  const [f, setF] = useState(hotel ? { ...BLANK, ...Object.fromEntries(Object.entries(hotel).map(([k, v]) => [k, v ?? ""])), photos: (hotel.photos || []).join("\n") } : BLANK);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErrors({});
    const body = {
      name: f.name, city: f.city, distance_method: f.distance_method, address: f.address.trim(), last_verified: f.last_verified || null, website: f.website.trim(), match_text: f.match_text.trim(), published: f.published,
      stars: f.stars === "" ? null : Number(f.stars), distance_m: f.distance_m === "" ? null : Number(f.distance_m),
      lat: f.lat === "" ? null : String(f.lat).trim(), lng: f.lng === "" ? null : String(f.lng).trim(),
      sort_order: f.sort_order === "" ? 0 : Number(f.sort_order), photos: f.photos.split("\n").map((x) => x.trim()).filter(Boolean),
    };
    if (f.slug.trim()) body.slug = f.slug.trim();
    const r = await adminFetch(hotel ? `/hotels/${hotel.id}/` : "/hotels/", { method: hotel ? "PATCH" : "POST", body });
    setBusy(false);
    if (r.ok) onSaved(r.data);
    else setErrors(r.data && typeof r.data === "object" ? Object.fromEntries(Object.entries(r.data).map(([k, v]) => [k, [].concat(v).join(" ")])) : { _: "Could not save. Please try again." });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {(errors._ || errors.detail) && <ErrorBox>{errors._ || errors.detail}</ErrorBox>}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-2"><Field label="Hotel name" error={errors.name}><input required autoFocus className="field" value={f.name} onChange={set("name")} /></Field></div>
        <Field label="City" error={errors.city}><select className="field" value={f.city} onChange={set("city")}><option>Makkah</option><option>Madinah</option></select></Field>
        <Field label="Distance to the Haram / Masjid an-Nabawi (m)" hint={(() => { const z = f.distance_m === "" ? null : zoneFor(Number(f.distance_m)); return z ? `Classified as: ${z.name} (${zoneRange(z)}). Worked out from the distance, never typed in.` : "Leave empty until measured"; })()} error={errors.distance_m}><input type="number" min="0" className="field" value={f.distance_m} onChange={set("distance_m")} /></Field>
        <div className="sm:col-span-2"><Field label="How the distance was measured" error={errors.distance_method}><select className="field" value={f.distance_method} onChange={set("distance_method")}>{METHOD.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field></div>
        <Field label="Latitude" hint="Map link needs both" error={errors.lat}><input inputMode="decimal" className="field" value={f.lat} onChange={set("lat")} placeholder="21.4225" /></Field>
        <Field label="Longitude" error={errors.lng}><input inputMode="decimal" className="field" value={f.lng} onChange={set("lng")} placeholder="39.8262" /></Field>
        <Field label="Stars" error={errors.stars}><select className="field" value={f.stars} onChange={set("stars")}><option value="">Not set</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select></Field>
        <div className="sm:col-span-2"><Field label="Address" error={errors.address}><input className="field" value={f.address} onChange={set("address")} maxLength={250} /></Field></div>
        <Field label="Distance last checked" error={errors.last_verified}><input type="date" className="field" value={f.last_verified} onChange={set("last_verified")} /></Field>
        <div className="sm:col-span-3"><Field label="Official website" hint="Must start with https://. If empty, the card links to a web search." error={errors.website}><input type="url" className="field" value={f.website} onChange={set("website")} /></Field></div>
        <div className="sm:col-span-3"><Field label="Photos" hint="One address per line (https://… or /hotels/name.jpg). The first is the card photo." error={errors.photos}><textarea rows={3} className="field" value={f.photos} onChange={set("photos")} /></Field></div>
        <div className="sm:col-span-2"><Field label="Match text" hint="Only if packages spell the name differently, e.g. Mövenpick" error={errors.match_text}><input className="field" value={f.match_text} onChange={set("match_text")} /></Field></div>
        <Field label="Display order" error={errors.sort_order}><input type="number" min="0" className="field" value={f.sort_order} onChange={set("sort_order")} /></Field>
        <label className="flex items-center gap-2 text-sm font-medium text-navy"><input type="checkbox" checked={f.published} onChange={set("published")} />Show on the website</label>
      </div>
      <div className="flex flex-wrap justify-end gap-3 border-t border-mid/20 pt-4">
        <button type="button" onClick={onClose} className="btn btn-outline btn-sm">Cancel</button>
        <button type="submit" disabled={busy} className="btn btn-navy btn-sm">{busy ? "Saving…" : hotel ? "Save changes" : "Add hotel"}</button>
      </div>
    </form>
  );
}

export default function Hotels() {
  const { items, setItems, error, reload } = useList("hotels");
  const [view, setView] = useState("all");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState(null); // null | "new" | hotel
  const [problem, setProblem] = useState("");
  const shown = useMemo(() => (items || []).filter((h) => (view === "all" || h.city === view) && (!q.trim() || h.name.toLowerCase().includes(q.trim().toLowerCase()))), [items, view, q]);

  async function togglePublished(h) {
    setProblem("");
    setItems((l) => l.map((x) => (x.id === h.id ? { ...x, published: !h.published } : x)));
    const r = await adminFetch(`/hotels/${h.id}/`, { method: "PATCH", body: { published: !h.published } });
    if (!r.ok) { setItems((l) => l.map((x) => (x.id === h.id ? { ...x, published: h.published } : x))); setProblem("Could not save that change."); }
  }
  async function remove(h) {
    if (!window.confirm(`Delete "${h.name}"? It disappears from the hotel directory. This cannot be undone.`)) return;
    const r = await adminFetch(`/hotels/${h.id}/`, { method: "DELETE" });
    if (r.ok) setItems((l) => l.filter((x) => x.id !== h.id)); else setProblem("Could not delete. Please try again.");
  }
  const saved = (row) => { setItems((l) => (l.some((x) => x.id === row.id) ? l.map((x) => (x.id === row.id ? row : x)) : [...l, row])); setEditing(null); };

  if (error) return <ErrorBox onRetry={reload}>{error}</ErrorBox>;
  if (!items) return <Spinner />;
  return (
    <div className="space-y-5">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Chips value={view} onChange={setView} options={[["all", "All", items.length], ["Makkah", "Makkah", items.filter((h) => h.city === "Makkah").length], ["Madinah", "Madinah", items.filter((h) => h.city === "Madinah").length]]} />
          <input type="search" aria-label="Search hotels" placeholder="Search name" maxLength={60} value={q} onChange={(e) => setQ(e.target.value)} className="field !w-48 !py-1.5" />
        </div>
        <button type="button" onClick={() => setEditing("new")} className="btn btn-navy btn-sm"><Plus size={16} aria-hidden="true" />Add hotel</button>
      </Card>
      {problem && <ErrorBox>{problem}</ErrorBox>}
      {shown.length === 0 ? <Empty>{items.length ? "No hotel matches your search." : "No hotels yet. Click “Add hotel” to create the first one."}</Empty> : (
        <ul className="grid gap-4 xl:grid-cols-2">
          {shown.map((h) => (
            <li key={h.id}>
              <Card className="h-full !p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 break-words text-lg font-semibold text-navy-deep">{!h.published && <EyeOff size={16} className="shrink-0 text-navy-deep/50" aria-label="Hidden from the website" />}{h.name}</p>
                    <p className="faint mt-0.5">{h.distance_m != null ? `${h.distance_m} m` : "Distance not measured"}{h.stars ? ` · ${h.stars}-star` : ""}</p>
                  </div>
                  <Pill tone={h.city === "Makkah" ? "hajj" : "umrah"}>{h.city}</Pill>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-mid/20 pt-4">
                  <button type="button" onClick={() => togglePublished(h)} aria-pressed={h.published} className="btn btn-outline btn-sm !py-1.5">{h.published ? "Visible" : "Hidden"}</button>
                  <button type="button" onClick={() => setEditing(h)} className="btn btn-outline btn-sm !py-1.5"><Pencil size={14} aria-hidden="true" />Edit</button>
                  {h.website && <a href={h.website} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1 text-sm">Website <ExternalLink size={12} aria-hidden="true" /></a>}
                  <button type="button" onClick={() => remove(h)} aria-label={`Delete ${h.name}`} className="round-btn ml-auto text-red-700 hover:!bg-red-50"><Trash2 size={16} /></button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {editing && <Modal title={editing === "new" ? "Add hotel" : "Edit hotel"} onClose={() => setEditing(null)}><HotelForm hotel={editing === "new" ? null : editing} onSaved={saved} onClose={() => setEditing(null)} /></Modal>}
    </div>
  );
}
