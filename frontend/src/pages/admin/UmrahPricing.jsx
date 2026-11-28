import { useEffect, useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { EST, RATE_FIELDS, TRANSPORT, choiceKey, routesFor, trKey } from "@/data";
import { clearCache } from "@/lib/api";
import { adminFetch } from "@/lib/adminApi";
import { Card, ErrorBox, Spinner, fmtDate } from "./ui";

const UNIT = { person: "per person", "room-night": "per room, per night", "person-night": "per person, per night" };

function Row({ k, label, sub, unit, value, onChange }) {
  return (
    <label className="flex flex-wrap items-center justify-between gap-3 border-b border-mid/15 py-2.5 last:border-0">
      <span className="min-w-0 flex-1 text-sm"><span className="block font-medium text-navy">{label}</span>{(sub || unit) && <span className="faint block">{[sub, unit].filter(Boolean).join(" · ")}</span>}</span>
      <span className="flex items-center gap-2"><span className="text-navy/60" aria-hidden="true">৳</span>
        <input type="number" min="0" step="100" inputMode="numeric" aria-label={`${label}${unit ? `, ${unit}` : ""}, taka`} className="field !w-32 text-right tabular-nums" value={value ?? ""} placeholder="0" onChange={(e) => onChange(k, e.target.value)} />
      </span>
    </label>
  );
}

const withKeys = (list) => (list || []).map((t) => ({ k: t.id, id: t.id, name: t.name, note: t.note || "", price: t.price ?? "", published: t.published !== false }));

/** Staff set every price behind the "Customize Umrah" page here. An empty box means 0 = "price on request" on the website. */
export default function UmrahPricing() {
  const [vals, setVals] = useState(null);
  const [tours, setTours] = useState([]);
  const [saved, setSaved] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const load = async () => {
    setErr("");
    const r = await adminFetch("/umrah-pricing/");
    if (r.ok) { setVals(r.data.values || {}); setTours(withKeys(r.data.tours)); setSaved(r.data.updated_at); }
    else setErr(r.status === 0 ? "Cannot reach the server. Is Django running?" : "Could not load the prices.");
  };
  useEffect(() => { load(); }, []);
  const set = (k, v) => { setDone(false); setVals((p) => ({ ...p, [k]: v })); };
  const setTour = (k, patch) => { setDone(false); setTours((l) => l.map((t) => (t.k === k ? { ...t, ...patch } : t))); };
  const addTour = () => { setDone(false); setTours((l) => [...l, { k: `n${Date.now()}${l.length}`, name: "", note: "", price: "", published: true }]); };
  const removeTour = (t) => { if (!t.name.trim() || window.confirm(`Remove "${t.name}"? Visitors will no longer see it.`)) { setDone(false); setTours((l) => l.filter((x) => x.k !== t.k)); } };

  async function save(e) {
    e.preventDefault(); setBusy(true); setErr(""); setDone(false);
    const r = await adminFetch("/umrah-pricing/", { method: "PUT", body: {
      values: Object.fromEntries(Object.entries(vals).filter(([k]) => k !== "sar_rate" && !/^(mk|md)\.z[cd]$/.test(k) && !/^ziyarat\./.test(k) && !/^(toggle|qty)\./.test(k) && !/^tr\.(mak_ziyara|med_ziyara|taif)\./.test(k))), // old tour prices are dropped
      tours: tours.map(({ k, ...t }) => t),
    } });
    setBusy(false);
    if (r.ok) { setVals(r.data.values); setTours(withKeys(r.data.tours)); setSaved(r.data.updated_at); setDone(true); clearCache(); }
    else {
      const d = r.data || {}; const first = Object.values(d).flat?.()[0];
      setErr(typeof first === "string" ? first : d.detail || "Could not save. Please check the numbers and try again.");
    }
  }

  if (err && !vals) return <ErrorBox onRetry={load}>{err}</ErrorBox>;
  if (!vals) return <Spinner />;

  // Same order and same numbers as the steps on the website's Customize Umrah page:
  // 1 Who is travelling, 2 How long, then each choice (Return airfare, Transport right after it, hotels, meals, guidance), then Additional tours, then Add-ons.
  const rate = (k) => RATE_FIELDS.find((r) => r[0] === k);
  const rateRow = (k) => { const [, label, sub, def] = rate(k); return (
    <label key={k} className="flex flex-wrap items-center justify-between gap-3 border-b border-mid/15 py-2.5 last:border-0">
      <span className="min-w-0 flex-1 text-sm"><span className="block font-medium text-navy">{label}</span><span className="faint block">{sub}</span></span>
      <input type="number" min="0" step="any" aria-label={label} className="field !w-32 text-right tabular-nums" value={vals[k] ?? ""} placeholder={String(def)} onChange={(e) => set(k, e.target.value)} />
    </label>); };
  const choiceBody = (c) => (
    <>
      <p className="label !text-mid">{c.label} <span className="normal-case opacity-70">({UNIT[c.unit]})</span></p>
      {c.options.map(([id, label, sub]) => <Row key={id} k={choiceKey(c.id, id)} label={label} sub={sub} value={vals[choiceKey(c.id, id)]} onChange={set} />)}
    </>
  );
  const transportBody = (
    <>
      <p className="faint mb-3">Price in <b>taka (৳)</b> for one vehicle, per trip (the bullet train: per person, per ticket). Use the arrows or type. Empty = not set (visitors see “Price on request”).</p>
      <div className="overflow-x-auto rounded-2xl border border-mid/20">
        <table className="w-full min-w-[50rem] border-collapse text-sm">
          <thead><tr className="bg-sky text-left text-navy"><th scope="col" className="p-2 font-semibold">Route (৳ per trip)</th>{TRANSPORT.vehicles.map((v) => <th key={v.id} scope="col" className="p-2 text-center font-semibold">{v.name}<span className="faint block font-normal">{v.unit === "ticket" ? "per person" : `up to ${v.seats}`}</span></th>)}</tr></thead>
          <tbody>
            {TRANSPORT.routes.map((r) => (
              <tr key={r.id} className="border-t border-mid/15">
                <th scope="row" className="p-2 text-left font-medium text-navy">{r.label}</th>
                {TRANSPORT.vehicles.map((v) => routesFor(v).some((x) => x.id === r.id) ? <td key={v.id} className="p-1"><input type="number" min="0" step="100" inputMode="numeric" aria-label={`${r.label}, ${v.name}, taka`} className="field !px-2 text-right tabular-nums" placeholder="0" value={vals[trKey(r.id, v.id)] ?? ""} onChange={(e) => set(trKey(r.id, v.id), e.target.value)} /></td> : <td key={v.id} className="bg-sky/30 p-1 text-center text-mid" aria-hidden="true">–</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
  const steps = [
    { title: "Who is travelling", body: <>{rateRow("pct.child")}{rateRow("pct.infant")}</> },
    { title: "How long", body: <p className="faint">Nothing to price here. The visitor chooses the number of nights in Makkah and Madinah.</p> },
  ];
  for (const c of EST.choices) {
    steps.push({ title: c.label, body: <>{choiceBody(c)}{c.id === "guide" && <div className="mt-3"><p className="label !text-mid">Fixed costs for every traveller (per person)</p>{EST.fixed.map((f) => <Row key={f.id} k={`fixed.${f.id}`} label={f.label} value={vals[`fixed.${f.id}`]} onChange={set} />)}</div>}</> });
    if (c.id === "air") steps.push({ title: "Transport in Saudi Arabia", body: transportBody });
  }
  steps.push({ title: "Additional tours", body: (
    <>
      <p className="faint mb-3">Taif city tour, Jeddah city tour, Badr city tour and so on. Visitors tick the tours they want, and the price is <b>per person</b> in taka. Add, rename or remove tours any time. Untick <b>Show</b> to hide a tour without deleting it. Empty price = “Price on request”.</p>
      {!tours.length && <p className="rounded-2xl border border-dashed border-mid/60 p-4 text-center text-sm text-navy-deep/70">No tours yet. The step is hidden on the website until you add one.</p>}
      <ul className="space-y-3">
        {tours.map((t) => (
          <li key={t.k} className="grid gap-2 rounded-2xl border border-mid/25 p-3 sm:grid-cols-[1fr_1fr_9rem_auto] sm:items-center">
            <input className="field" aria-label="Tour name" placeholder="Tour name, e.g. Taif city tour" maxLength={80} value={t.name} onChange={(e) => setTour(t.k, { name: e.target.value })} />
            <input className="field" aria-label="Short note (optional)" placeholder="Short note (optional)" maxLength={160} value={t.note} onChange={(e) => setTour(t.k, { note: e.target.value })} />
            <span className="flex items-center gap-2"><span className="text-navy/60" aria-hidden="true">৳</span><input type="number" min="0" step="100" inputMode="numeric" aria-label={`${t.name || "Tour"} price per person, taka`} className="field text-right tabular-nums" placeholder="0" value={t.price ?? ""} onChange={(e) => setTour(t.k, { price: e.target.value })} /></span>
            <span className="flex items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-sm font-medium text-navy"><input type="checkbox" checked={t.published} onChange={(e) => setTour(t.k, { published: e.target.checked })} />Show</label>
              <button type="button" onClick={() => removeTour(t)} aria-label={`Remove ${t.name || "this tour"}`} className="round-btn text-red-700 hover:!bg-red-50"><Trash2 size={16} /></button>
            </span>
          </li>))}
      </ul>
      <button type="button" onClick={addTour} className="btn btn-outline btn-sm mt-3"><Plus size={16} aria-hidden="true" />Add tour</button>
    </>) });
  steps.push({ title: "Add-ons", body: <p className="faint">Nothing to price here. Add-ons (laundry, Saudi SIM, Zamzam, wheelchair, extra luggage) are information requests only: visitors tick what they want to know about and it is sent to your office with their quotation request, so you can reply with the details.</p> });

  return (
    <form onSubmit={save} noValidate className="space-y-5">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-navy-deep/75">Prices are in taka. The steps below are in the same order as the Customize Umrah page on the website. Leave a box empty (0) and visitors see “Price on request” for it. The estimate only shows a total once at least one price is set.{saved && <span className="faint block">Last saved {fmtDate(saved)}</span>}</p>
        <button type="submit" disabled={busy} className="btn btn-navy btn-sm"><Save size={16} aria-hidden="true" />{busy ? "Saving…" : "Save prices"}</button>
      </Card>
      {err && <ErrorBox>{err}</ErrorBox>}
      {done && <p role="status" className="rounded-2xl bg-emerald-50 p-4 text-sm font-medium text-emerald-800">Saved. The Customize Umrah page now uses these prices.</p>}

      {steps.map((st, i) => (
        <Card key={st.title}>
          <h2 className="mb-2 flex items-center gap-3 text-xl"><span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sky text-sm font-semibold text-navy">{i + 1}</span>{st.title}</h2>
          {st.body}
        </Card>
      ))}

      <Card>
        <h2 className="mb-1 text-xl">Totals</h2>
        <p className="faint mb-2">Added to the estimate after the steps above. Empty uses the standard value shown in the box.</p>
        {rateRow("pct.service")}{rateRow("pct.contingency")}{rateRow("rounding")}
      </Card>
      <div className="flex justify-end"><button type="submit" disabled={busy} className="btn btn-navy"><Save size={16} aria-hidden="true" />{busy ? "Saving…" : "Save prices"}</button></div>
    </form>
  );
}
