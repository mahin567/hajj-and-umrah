import { useMemo, useState } from "react";
import { CalendarDays, Pencil, Plus, Star, Trash2, X } from "lucide-react";
import { taka, hajjTypeLine } from "@/lib/utils";
import { adminFetch, useList } from "@/lib/adminApi";
import { Card, Chips, Empty, ErrorBox, Modal, Pill, Spinner, StatusSelect, fmtDate } from "./ui";

const STATUS = [["draft", "Draft (hidden)"], ["open", "Open"], ["sold_out", "Sold out"], ["completed", "Completed"]];
const METHOD = [["walking", "Walking route"], ["straight", "Straight line"], ["unverified", "Approximate, not verified"]];
const BLANK = {
  kind: "hajj", makkah_nights: "0", madinah_nights: "0", inclusions: "", title: "", departure_date: "", duration_days: "", hotel_name: "", distance_m: "", distance_method: "unverified", price_bdt: "", seats_remaining: "", offer_deadline: "", status: "draft", featured: false, last_verified: "",
  return_date: "", slug: "", category: "", is_exclusive: false, duration_type: "", travel_period: "", second_stay_hotels_text: "", second_stay_distance_m: "", second_stay_distance_method: "unverified", transport_details: "", baggage_rules: "", hajj_days_move: "", flight_window: "", makkah_min_m: "", makkah_max_m: "", madinah_min_m: "", madinah_max_m: "", aziziyah_nights: "0", makkah_hotels_text: "", madinah_hotels_text: "", summary: "", stay_details: "", sort_order: "0",
};
const NUMBERS = ["duration_days", "distance_m", "price_bdt", "seats_remaining", "makkah_min_m", "makkah_max_m", "madinah_min_m", "madinah_max_m", "second_stay_distance_m"];
const ROOMS = [2, 3, 4, 5]; // people per room offered on the website (Hajj packages)
// What a new Umrah package starts with (the October poster). Staff edit, remove or add lines.
const DEFAULT_INCLUDES = ["Air ticket — Saudi Airlines", "Umrah visa", "AC bus — full transportation", "Alem guide", "Full ground service", "3 times Bangladeshi food"];
const QUICK_INCLUDES = [...DEFAULT_INCLUDES, "Ziyarat", "Hotel breakfast", "Zamzam water", "SIM card", "Ihram dress", "Travel insurance", "Laundry"];
const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000) + 1; // both days count: 13 to 26 Oct = 14 days
const CATEGORIES = [["", "Choose…"], ["shifting", "Shifting"], ["non_shifting", "Non-shifting"]];
const DURATIONS = [["", "Choose…"], ["long", "Long"], ["short", "Short"]];
const TRAVEL_PERIODS = [["", "Choose…"], ["awal", "Awal Fatra (early)"], ["akhir", "Akhir Fatra (late)"]];
const HAJJ_MOVE = [["", "Not stated"], ["no", "No hotel move on the Hajj days"], ["yes", "A move is needed on the Hajj days"]];
const toLocalInput = (iso) => { if (!iso) return ""; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

function Field({ label, hint, error, children }) {
  return <label className="block text-sm"><span className="mb-1 block font-medium text-navy">{label}</span>{children}{hint && <span className="faint mt-1 block">{hint}</span>}{error && <span className="err mt-1 block">{error}</span>}</label>;
}

function IncludesEditor({ value, onChange, error }) {
  const [draft, setDraft] = useState("");
  const rows = value ? value.split("\n") : [];
  const put = (list) => onChange(list.join("\n"));
  const have = new Set(rows.map((r) => r.trim()));
  const add = (text) => { const t = text.trim(); if (t && !have.has(t)) put([...rows.filter((x) => x.trim()), t]); setDraft(""); };
  return (
    <div>
      <p className="mb-1 text-sm font-medium text-navy">Package includes</p>
      <ul className="space-y-2">
        {rows.map((r, i) => (
          <li key={i} className="flex gap-2">
            <input className="field" aria-label={`Included item ${i + 1}`} value={r} maxLength={120} onChange={(e) => put(rows.map((x, j) => (j === i ? e.target.value : x)))} />
            <button type="button" className="round-btn" aria-label={`Remove ${r || "item"}`} onClick={() => put(rows.filter((_, j) => j !== i))}><X size={16} /></button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex gap-2">
        <input className="field" aria-label="Add anything to the package" placeholder="Type anything you include, then press Enter (e.g. Zamzam 5 litre, SIM card, Ihram dress)" maxLength={120} value={draft}
          onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(draft); } }} />
        <button type="button" className="btn btn-navy btn-sm shrink-0" onClick={() => add(draft)} disabled={!draft.trim()}>Add</button>
      </div>
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Quick add">
        {QUICK_INCLUDES.filter((q) => !have.has(q)).map((q) => <button key={q} type="button" className="chip text-sm" onClick={() => add(q)}>+ {q}</button>)}
      </div>
      <span className="faint mt-1 block">Write any item you want, in English or Bangla. Each line shows with a tick on the website. The Makkah and Madinah hotels above are added automatically. {value.length}/1500 characters used.</span>
      {error && <span className="err mt-1 block">{error}</span>}
    </div>
  );
}

function PackageForm({ pkg, kind = "hajj", onSaved, onClose }) {
  const [f, setF] = useState(pkg ? { ...BLANK, ...Object.fromEntries(Object.entries(pkg).map(([k, v]) => [k, v ?? ""])), offer_deadline: toLocalInput(pkg.offer_deadline) } : { ...BLANK, kind, inclusions: kind === "umrah" ? DEFAULT_INCLUDES.join("\n") : "" });
  const [prices, setPrices] = useState(() => Object.fromEntries(ROOMS.map((r) => [r, pkg?.prices?.[r] ?? ""])));
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const umrah = f.kind === "umrah";
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErrors({});
    const body = { ...f };
    NUMBERS.forEach((k) => { body[k] = f[k] === "" ? null : Number(f[k]); });
    ["departure_date", "return_date", "last_verified"].forEach((k) => { body[k] = f[k] || null; });
    ["aziziyah_nights", "makkah_nights", "madinah_nights", "sort_order"].forEach((k) => { body[k] = f[k] === "" ? 0 : Number(f[k]); });
    body.slug = f.slug.trim() || null;
    body.prices = Object.fromEntries(ROOMS.filter((r) => prices[r] !== "" && prices[r] != null).map((r) => [String(r), Number(prices[r])]));
    if (f.kind === "umrah") { // the website's cards and search still read the single hotel / distance fields
      body.hotel_name = [f.makkah_hotels_text, f.madinah_hotels_text].map((x) => x.trim()).filter(Boolean).join(" / ");
      body.distance_m = f.makkah_min_m === "" ? null : Number(f.makkah_min_m);
      body.makkah_max_m = null; body.madinah_max_m = null;
      body.prices = {}; // one package price, like the poster (no room-size prices)
      if (f.departure_date && f.return_date) body.duration_days = daysBetween(f.departure_date, f.return_date);
      else if (!f.duration_days && (Number(f.makkah_nights) || Number(f.madinah_nights))) body.duration_days = Number(f.makkah_nights || 0) + Number(f.madinah_nights || 0) + 1;
    }
    body.offer_deadline = f.offer_deadline ? new Date(f.offer_deadline).toISOString() : null;
    ["id", "created_at", "updated_at", "needs_second_stay"].forEach((k) => delete body[k]); // needs_second_stay is set by the server: true only for Shifting
    const r = await adminFetch(pkg ? `/packages/${pkg.id}/` : "/packages/", { method: pkg ? "PATCH" : "POST", body });
    setBusy(false);
    if (r.ok) onSaved(r.data);
    else setErrors(r.data && typeof r.data === "object" ? Object.fromEntries(Object.entries(r.data).map(([k, v]) => [k, [].concat(v).join(" ")])) : { _: "Could not save. Please try again." });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {(errors._ || errors.detail) && <ErrorBox>{errors._ || errors.detail}</ErrorBox>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Type" error={errors.kind}><select className="field" value={f.kind} onChange={set("kind")}><option value="hajj">Hajj</option><option value="umrah">Umrah</option></select></Field>
        <div className="sm:col-span-2"><Field label="Package name" error={errors.title}><input required autoFocus className="field" value={f.title} onChange={set("title")} placeholder={umrah ? "e.g. October Umrah Package" : "e.g. Luxury Hajj 2027"} /></Field></div>
        <Field label="Departure date" error={errors.departure_date}><input type="date" className="field" value={f.departure_date} onChange={set("departure_date")} /></Field>
        {umrah
          ? <Field label="Return date" hint={f.departure_date && f.return_date ? `${daysBetween(f.departure_date, f.return_date)} days in total` : undefined} error={errors.return_date}><input type="date" min={f.departure_date || undefined} className="field" value={f.return_date} onChange={set("return_date")} /></Field>
          : <Field label="Duration / total days" error={errors.duration_days}><input type="number" min="0" className="field" value={f.duration_days} onChange={set("duration_days")} /></Field>}
        {umrah
          ? <Field label="Package price (৳)" hint="Per person, one price, e.g. 160000" error={errors.price_bdt}><input type="number" min="0" className="field" value={f.price_bdt} onChange={set("price_bdt")} /></Field>
          : <p className="faint self-end pb-3 text-sm">Hajj price: set per room size below. The starting price is the cheapest one, worked out automatically.</p>}
        <Field label="Seats remaining" hint="Only if you track it exactly" error={errors.seats_remaining}><input type="number" min="0" className="field" value={f.seats_remaining} onChange={set("seats_remaining")} /></Field>
        <Field label="Details last checked" error={errors.last_verified}><input type="date" className="field" value={f.last_verified} onChange={set("last_verified")} /></Field>
        <Field label="Status" hint="Draft packages are hidden from the website" error={errors.status}><select className="field" value={f.status} onChange={set("status")}>{STATUS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <label className="flex items-center gap-2 self-end pb-3 text-sm font-medium text-navy"><input type="checkbox" checked={f.featured} onChange={set("featured")} />Feature on homepage</label>
      </div>
      {umrah ? (
        <fieldset className="space-y-4 rounded-2xl border border-mid/25 p-4">
          <legend className="px-2 text-sm font-semibold text-navy">Package details <span className="faint font-normal">(shown on the Group Umrah page)</span></legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Makkah hotel" error={errors.makkah_hotels_text}><input className="field" value={f.makkah_hotels_text} onChange={set("makkah_hotels_text")} placeholder="e.g. Tara Al Hizra" /></Field>
            <Field label="Madinah hotel" error={errors.madinah_hotels_text}><input className="field" value={f.madinah_hotels_text} onChange={set("madinah_hotels_text")} placeholder="e.g. Salsabil Golden" /></Field>
          </div>
          <IncludesEditor value={f.inclusions} onChange={(v) => setF((p) => ({ ...p, inclusions: v }))} error={errors.inclusions} />
          <details className="rounded-2xl bg-sky/60 p-4">
            <summary className="cursor-pointer text-sm font-medium text-navy">More options (optional)</summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2"><Field label="Short description" error={errors.summary}><textarea rows={2} maxLength={600} className="field" value={f.summary} onChange={set("summary")} /></Field></div>
              <div className="sm:col-span-2">
                <Field label="Countdown ends" hint="Visitors see a live countdown on this departure's card until this time. Empty = no countdown." error={errors.offer_deadline}>
                  <input type="datetime-local" className="field" value={f.offer_deadline} onChange={set("offer_deadline")} />
                </Field>
                <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Quick countdown">
                  {[3, 7, 15, 30].map((d) => <button key={d} type="button" className="chip text-sm" onClick={() => setF((p) => ({ ...p, offer_deadline: toLocalInput(new Date(Date.now() + d * 86400000).toISOString()) }))}>In {d} days</button>)}
                  {f.offer_deadline && <button type="button" className="chip text-sm" onClick={() => setF((p) => ({ ...p, offer_deadline: "" }))}>Clear</button>}
                </div>
              </div>
              <Field label="Display order" hint="Smaller numbers are shown first" error={errors.sort_order}><input type="number" min="0" className="field" value={f.sort_order} onChange={set("sort_order")} /></Field>
              <Field label="Web address name" hint="Leave empty to create it from the package name" error={errors.slug}><input className="field" value={f.slug} onChange={set("slug")} placeholder="auto" /></Field>
            </div>
          </details>
        </fieldset>
      ) : (
      <fieldset className="space-y-4 rounded-2xl border border-mid/25 p-4">
        <legend className="px-2 text-sm font-semibold text-navy">Hajj programme details <span className="faint font-normal">(shown on the Hajj packages pages)</span></legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Package category" hint="Shifting: Awal or Akhir Fatra, then Exclusive or Zone based. Non-shifting: long or short, zone based." error={errors.category}><select className="field" value={f.category} onChange={(e) => setF((p) => ({ ...p, category: e.target.value, ...(e.target.value !== "shifting" ? { travel_period: "", is_exclusive: false } : {}) }))}>{CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          <Field label="Long or short" hint={f.is_exclusive ? "Exclusive packages are always long" : undefined} error={errors.duration_type}><select className="field" value={f.is_exclusive ? "long" : f.duration_type} disabled={f.is_exclusive} onChange={set("duration_type")}>{DURATIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          {f.category === "shifting"
            ? <Field label="Travel period" hint="Shifting packages only" error={errors.travel_period}><select className="field" value={f.travel_period} onChange={set("travel_period")}>{TRAVEL_PERIODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            : <span className="hidden sm:block" />}
          {f.category === "shifting" && <div className="sm:col-span-3"><label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={!!f.is_exclusive} onChange={(e) => setF((p) => ({ ...p, is_exclusive: e.target.checked, ...(e.target.checked ? { duration_type: "long" } : {}) }))} /><span><span className="block font-medium text-navy">Exclusive package</span><span className="faint">Visitors who choose Exclusive see this package without hotel zone questions. Leave it off for a Zone based package.</span></span></label>{errors.is_exclusive && <span className="err mt-1 block">{errors.is_exclusive}</span>}</div>}
          <Field label="Aziziyah nights" error={errors.aziziyah_nights}><input type="number" min="0" className="field" value={f.aziziyah_nights} onChange={set("aziziyah_nights")} /></Field>
          <div className="sm:col-span-3"><Field label="Flight window" hint="e.g. 1/7 Dhul Qadah – 15/19 Dhul Hijjah" error={errors.flight_window}><input className="field" value={f.flight_window} onChange={set("flight_window")} /></Field></div>
          <Field label="Makkah: nearest (m)" error={errors.makkah_min_m}><input type="number" min="0" className="field" value={f.makkah_min_m} onChange={set("makkah_min_m")} /></Field>
          <Field label="Makkah: farthest (m)" hint="Empty = no separate Makkah hotel" error={errors.makkah_max_m}><input type="number" min="0" className="field" value={f.makkah_max_m} onChange={set("makkah_max_m")} /></Field>
          <span className="hidden sm:block" />
          <Field label="Madinah: nearest (m)" error={errors.madinah_min_m}><input type="number" min="0" className="field" value={f.madinah_min_m} onChange={set("madinah_min_m")} /></Field>
          <Field label="Madinah: farthest (m)" error={errors.madinah_max_m}><input type="number" min="0" className="field" value={f.madinah_max_m} onChange={set("madinah_max_m")} /></Field>
          <span className="hidden sm:block" />
          <div className="sm:col-span-3"><Field label="Makkah hotel" hint="Names shown on the page; the hotel directory matches hotel names against this text" error={errors.makkah_hotels_text}><input className="field" value={f.makkah_hotels_text} onChange={set("makkah_hotels_text")} /></Field></div>
          <div className="sm:col-span-3"><Field label="Madinah hotel" error={errors.madinah_hotels_text}><input className="field" value={f.madinah_hotels_text} onChange={set("madinah_hotels_text")} /></Field></div>
          {f.category === "shifting" && <>
            <div className="sm:col-span-3"><Field label="Second stay hotel" hint="The hotel(s) you move to. Shifting packages only." error={errors.second_stay_hotels_text}><input className="field" value={f.second_stay_hotels_text} onChange={set("second_stay_hotels_text")} /></Field></div>
            <Field label="Second stay: distance (m)" error={errors.second_stay_distance_m}><input type="number" min="0" className="field" value={f.second_stay_distance_m} onChange={set("second_stay_distance_m")} /></Field>
            <Field label="How it was measured" error={errors.second_stay_distance_method}><select className="field" value={f.second_stay_distance_method} onChange={set("second_stay_distance_method")}>{METHOD.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            <span className="hidden sm:block" />
          </>}
          {f.category && <div className="sm:col-span-3"><Field label="Moving on the Hajj days" hint="The website says 'no move' only when this is set to No." error={errors.hajj_days_move}><select className="field" value={f.hajj_days_move} onChange={set("hajj_days_move")}>{HAJJ_MOVE.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field></div>}
          <div className="sm:col-span-3"><Field label={f.category === "shifting" ? "Transport between stays" : "Transport"} error={errors.transport_details}><textarea rows={2} maxLength={600} className="field" value={f.transport_details} onChange={set("transport_details")} /></Field></div>
          {f.category === "shifting" && <div className="sm:col-span-3"><Field label="Baggage rules" hint="For example what travels with you between hotels" error={errors.baggage_rules}><textarea rows={2} maxLength={600} className="field" value={f.baggage_rules} onChange={set("baggage_rules")} /></Field></div>}
          <div className="sm:col-span-3"><Field label="Stay plan" hint="One line each, e.g. Makkah: 18/20 days before Hajj, 1/7 to 25 Dhul Qadah. 4-bed room" error={errors.stay_details}><textarea rows={5} maxLength={1500} className="field" value={f.stay_details} onChange={set("stay_details")} /></Field></div>
          <div className="sm:col-span-3"><Field label="Short description" error={errors.summary}><textarea rows={2} maxLength={600} className="field" value={f.summary} onChange={set("summary")} /></Field></div>
        </div>
        <div>
          <p className="mb-1 text-sm font-medium text-navy">Price per person (৳) by people per room</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {ROOMS.map((r) => <label key={r} className="block text-sm"><span className="faint mb-1 block">{r} per room</span><input type="number" min="0" aria-label={`Price, ${r} per room`} className="field" value={prices[r]} onChange={(e) => setPrices((p) => ({ ...p, [r]: e.target.value }))} placeholder="Not offered" /></label>)}
          </div>
          {errors.prices && <span className="err mt-1 block">{errors.prices}</span>}
          <p className="faint mt-1">A Hajj package appears on the website only when it has a category, long or short, a travel period (Shifting only) and at least one price, and its status is Open or Sold out.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Display order" hint="Smaller numbers are shown first" error={errors.sort_order}><input type="number" min="0" className="field" value={f.sort_order} onChange={set("sort_order")} /></Field>
          <Field label="Web address name" hint="Leave empty to create it from the package name" error={errors.slug}><input className="field" value={f.slug} onChange={set("slug")} placeholder="auto" /></Field>
        </div>
      </fieldset>
      )}
      <div className="flex flex-wrap justify-end gap-3 border-t border-mid/20 pt-4">
        <button type="button" onClick={onClose} className="btn btn-outline btn-sm">Cancel</button>
        <button type="submit" disabled={busy} className="btn btn-navy btn-sm">{busy ? "Saving…" : pkg ? "Save changes" : "Add package"}</button>
      </div>
    </form>
  );
}

export default function Packages() {
  const { items, setItems, error, reload } = useList("packages");
  const [view, setView] = useState("all");
  const [editing, setEditing] = useState(null); // null | "new" | package
  const [problem, setProblem] = useState("");
  const shown = useMemo(() => (items || []).filter((p) => view === "all" || p.kind === view), [items, view]);

  async function setStatus(p, status) {
    const before = p.status; setProblem("");
    setItems((l) => l.map((x) => (x.id === p.id ? { ...x, status } : x)));
    const r = await adminFetch(`/packages/${p.id}/`, { method: "PATCH", body: { status } });
    if (!r.ok) {
      setItems((l) => l.map((x) => (x.id === p.id ? { ...x, status: before } : x)));
      const why = r.data && typeof r.data === "object" ? Object.values(r.data).flat().join(" ") : "";
      setProblem(why ? `“${p.title}” cannot be ${status === "open" ? "opened" : "changed"} yet: ${why} Press Edit to complete it.` : "Could not save that change.");
    }
  }
  async function remove(p) {
    if (!window.confirm(`Delete "${p.title}"? Enquiries about it stay, but lose the link to this package.`)) return;
    const r = await adminFetch(`/packages/${p.id}/`, { method: "DELETE" });
    if (r.ok) setItems((l) => l.filter((x) => x.id !== p.id)); else setProblem("Could not delete. Please try again.");
  }
  const saved = (row) => { setItems((l) => (l.some((x) => x.id === row.id) ? l.map((x) => (x.id === row.id ? row : x)) : [...l, row])); setEditing(null); };

  if (error) return <ErrorBox onRetry={reload}>{error}</ErrorBox>;
  if (!items) return <Spinner />;
  return (
    <div className="space-y-5">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <Chips value={view} onChange={setView} options={[["all", "All", items.length], ["hajj", "Hajj", items.filter((p) => p.kind === "hajj").length], ["umrah", "Umrah", items.filter((p) => p.kind === "umrah").length]]} />
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setEditing({ _new: "umrah" })} className="btn btn-navy btn-sm"><Plus size={16} aria-hidden="true" />Add Umrah package</button>
          <button type="button" onClick={() => setEditing({ _new: "hajj" })} className="btn btn-outline btn-sm"><Plus size={16} aria-hidden="true" />Add Hajj package</button>
        </div>
      </Card>
      {problem && <ErrorBox>{problem}</ErrorBox>}
      {shown.length === 0 ? <Empty>No packages yet. Use “Add Umrah package” or “Add Hajj package” to create the first one.</Empty> : (
        <ul className="grid gap-4 xl:grid-cols-2">
          {shown.map((p) => (
            <li key={p.id}>
              <Card className="h-full !p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 break-words text-lg font-semibold text-navy-deep">{p.featured && <Star size={16} className="shrink-0 fill-current text-gold" aria-label="Featured" />}{p.title}</p>
                    {p.hotel_name && <p className="faint mt-0.5">{p.hotel_name}{p.distance_m != null && ` · ${p.distance_m} m`}</p>}
                  </div>
                  <span className="flex flex-wrap justify-end gap-1.5"><Pill tone={p.kind}>{p.kind}</Pill>{p.kind === "hajj" && p.category && <Pill>{hajjTypeLine(p)}</Pill>}</span>
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
                  <div><dt className="label">Price</dt><dd className="font-semibold text-navy">{p.price_bdt ? taka(p.price_bdt) : "—"}</dd></div>
                  <div><dt className="label">Departs</dt><dd className="flex items-center gap-1"><CalendarDays size={13} className="text-mid" aria-hidden="true" />{fmtDate(p.departure_date, false)}</dd></div>
                  {p.kind === "umrah" && <div><dt className="label">Returns</dt><dd>{p.return_date ? fmtDate(p.return_date, false) : "—"}</dd></div>}
                  <div><dt className="label">Seats</dt><dd>{p.seats_remaining ?? "—"}</dd></div>
                  {p.kind === "umrah" && (p.makkah_nights > 0 || p.madinah_nights > 0) && <div className="col-span-3"><dt className="label">Stay</dt><dd>{p.makkah_nights} nights Makkah · {p.madinah_nights} nights Madinah</dd></div>}
                </dl>
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-mid/20 pt-4">
                  <StatusSelect label={`Status for ${p.title}`} value={p.status} options={STATUS} onChange={(v) => setStatus(p, v)} />
                  <button type="button" onClick={() => setEditing(p)} className="btn btn-outline btn-sm !py-1.5"><Pencil size={14} aria-hidden="true" />Edit</button>
                  <button type="button" onClick={() => remove(p)} aria-label={`Delete ${p.title}`} className="round-btn ml-auto text-red-700 hover:!bg-red-50"><Trash2 size={16} /></button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {editing && <Modal title={editing._new ? `Add ${editing._new === "umrah" ? "Umrah" : "Hajj"} package` : `Edit ${editing.kind === "umrah" ? "Umrah" : "Hajj"} package`} onClose={() => setEditing(null)}><PackageForm pkg={editing._new ? null : editing} kind={editing._new || editing.kind} onSaved={saved} onClose={() => setEditing(null)} /></Modal>}
    </div>
  );
}
