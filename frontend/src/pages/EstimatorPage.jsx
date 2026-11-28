import { useMemo, useState } from "react";
import { ArrowRight, Bus, Car, Check, ChevronDown, Download, MessageCircle, Minus, Plus, Sparkles, TrainFront, Users } from "lucide-react";
import { TRANSPORT, routesFor, withPrices } from "@/data";
import { useGet } from "@/lib/hooks";
import { taka, cn } from "@/lib/utils";
import { PageTitle, WHATSAPP } from "@/Layout";
import { LinkButton } from "@/components/ui/kit";

const Stepper = ({ label, value, set, min = 0, max = 20, hint }) => (
  <div className="flex items-center justify-between gap-3 py-2">
    <div><p className="text-sm font-medium text-navy">{label}</p>{hint && <p className="faint">{hint}</p>}</div>
    <div className="flex items-center gap-2">
      <button aria-label={`Fewer ${label}`} onClick={() => set(Math.max(min, value - 1))} type="button" className="round-btn !h-8 !w-8"><Minus size={14} /></button>
      <span className="w-6 text-center tabular-nums" aria-live="polite">{value}</span>
      <button aria-label={`More ${label}`} onClick={() => set(Math.min(max, value + 1))} type="button" className="round-btn !h-8 !w-8"><Plus size={14} /></button>
    </div>
  </div>
);

/* Transport helpers. The vehicle that fits the group is suggested; the visitor can pick any other. */
const ICON = { car: Car, van: Bus, bus: Bus, train: TrainFront };
const travellersIn = (s) => Math.max(1, s.adults + s.children); // infants travel on a lap
const roadVehicles = TRANSPORT.vehicles.filter((v) => !v.onlyRoutes); // the train is never the automatic suggestion
const suggestVehicle = (n) => (roadVehicles.find((v) => v.seats >= n) || roadVehicles[roadVehicles.length - 1]).id;
const vehicleOf = (s) => TRANSPORT.vehicles.find((v) => v.id === (s.vehicle || suggestVehicle(travellersIn(s))));
const vehiclesNeeded = (s) => Math.ceil(travellersIn(s) / vehicleOf(s).seats);

/** Add-ons are information requests only: the visitor ticks what they want to know about and our office replies. Nothing is priced or counted. */
const addOnAsks = (s, EST) => EST.toggles.filter((t) => s.toggle[t.id]).map((t) => t.label);

function compute(s, EST) {
  const { adults, children, infants, occ, mk, md } = s;
  const beds = adults + children, rooms = occ > 0 ? Math.ceil(beds / occ) : 0; // 0 people per room = no rooms yet = hotels cost 0
  const nights = { mk, md, all: mk + md };
  const paying = adults + children * (1 - EST.childDiscountPct / 100) + infants * (EST.infantPct / 100);
  const lines = [];
  const push = (group, label, detail, amount) => amount > 0 && lines.push({ group, label, detail, amount });
  for (const c of EST.choices) {
    const pick = s.choice[c.id]; if (!pick) continue;
    const o = c.options.find((x) => x[0] === pick); const price = o[3];
    if (c.unit === "person") push(c.group, `${c.label}: ${o[1]}`, `${taka(price)} × ${paying % 1 ? paying.toFixed(2) : paying} travellers`, price * paying);
    else if (c.unit === "room-night") push(c.group, `${c.label}: ${o[1]}`, `${taka(price)} × ${rooms} room${rooms > 1 ? "s" : ""} × ${nights[c.nights]} nights`, price * rooms * nights[c.nights]);
    else push(c.group, `${c.label}: ${o[1]}`, `${taka(price)} × ${paying.toFixed(2)} travellers × ${nights[c.nights]} nights`, price * paying * nights[c.nights]);
  }
  const veh = vehicleOf(s), cars = vehiclesNeeded(s);
  // Nothing is charged until it is chosen: count what the visitor has picked so far.
  const selected = Object.values(s.choice).filter(Boolean).length + Object.values(s.trips).filter((t) => t > 0).length
    + EST.tours.filter((t) => s.tours[t.id]).length; // add-ons are not counted: they carry no charge here
  const noun = veh.unit === "ticket" ? ["ticket", "tickets"] : ["vehicle", "vehicles"];
  for (const r of routesFor(veh)) {
    const trips = s.trips[r.id] || 0, one = EST.trip[r.id][veh.id];
    if (trips > 0) push("Transport in Saudi Arabia", `${r.label} (${veh.name})`, `${taka(one)} × ${cars} ${cars > 1 ? noun[1] : noun[0]} × ${trips} ${trips > 1 ? "trips" : "trip"}`, one * cars * trips);
  }
  for (const t of EST.tours) if (s.tours[t.id]) push("Additional tours", t.name, `${taka(t.price)} × ${paying % 1 ? paying.toFixed(2) : paying} travellers`, t.price * paying);
  if (selected > 0) for (const f of EST.fixed) push(f.group, f.label, `${taka(f.price)} × ${adults + children + infants}`, f.price * (adults + children + infants));
  const sub = lines.reduce((a, l) => a + l.amount, 0);
  const service = sub * EST.serviceChargePct / 100, cont = sub * EST.contingencyPct / 100;
  const total = Math.ceil((sub + service + cont) / EST.rounding) * EST.rounding;
  return { lines, asks: addOnAsks(s, EST), sub, service, cont, total, rooms, selected, people: adults + children + infants, perPerson: total / Math.max(1, adults + children + infants) };
}

/* "Transport in Saudi Arabia": pick a vehicle (the right size is suggested), then say how many trips on each route. */
function TransportPicker({ s, setS, EST }) {
  const n = travellersIn(s), suggested = suggestVehicle(n), veh = vehicleOf(s), cars = vehiclesNeeded(s);
  const setTrips = (id, v) => setS((p) => ({ ...p, trips: { ...p.trips, [id]: Math.max(0, Math.min(TRANSPORT.maxTrips, v)) } }));
  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm font-medium text-navy">1. Choose your vehicle</p>
        <p className="faint mb-2 flex items-center gap-1.5"><Users size={13} aria-hidden="true" />For {n} {n > 1 ? "travellers" : "traveller"} we suggest the <b className="text-navy">{TRANSPORT.vehicles.find((v) => v.id === suggested).name}</b>. You can pick any other.</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Vehicle">
          {TRANSPORT.vehicles.map((v) => {
            const Icon = ICON[v.icon], on = v.id === veh.id, need = Math.ceil(n / v.seats);
            return (
              <button type="button" key={v.id} role="radio" aria-checked={on} onClick={() => setS((p) => ({ ...p, vehicle: v.id }))} className="choice relative !p-3 text-left">
                {v.id === suggested && <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-navy-deep"><Sparkles size={10} aria-hidden="true" />Best fit</span>}
                <Icon size={26} className="text-navy" aria-hidden="true" />
                <b className="mt-1 block text-navy">{v.name}</b>
                <span className="muted block">{v.model}</span>
                <span className={`mt-1 block text-xs ${need > 1 ? "text-gold-deep" : "text-mid"}`}>{v.unit === "ticket" ? `One ticket each, ${n} in total` : need > 1 ? `You need ${need} vehicles` : `Fits your group`}</span>
                {on && <Check size={16} className="absolute bottom-2 right-2 text-navy" aria-label="Selected" />}
              </button>
            );
          })}
        </div>
        {cars > 1 && veh.seats > 1 && <p className="note mt-2 !py-2 text-sm">A {veh.name} takes up to {veh.seats} people, so your group of {n} needs {cars} vehicles. Prices below are multiplied by {cars}.</p>}
      </div>
      <div>
        <p className="text-sm font-medium text-navy">2. Choose your trips</p>
        <p className="faint mb-1">Set the number of trips for each route. 0 means you don’t need it. {veh.unit === "ticket" ? `Price shown is one ${veh.name} ticket per person.` : `Price shown is for one trip in a ${veh.name}.`}</p>
        <ul className="divide-y divide-mid/15 rounded-2xl border border-mid/20 bg-white/70">
          {routesFor(veh).map((r) => {
            const trips = s.trips[r.id] || 0, one = EST.trip[r.id][veh.id];
            return (
              <li key={r.id} className={cn("flex flex-wrap items-center justify-between gap-3 px-3 py-2.5", trips > 0 && "bg-sky/50")}>
                <div className="min-w-0 flex-1"><p className="text-sm font-medium text-navy">{r.label}</p><p className="faint">{r.sub} · {one > 0 ? `${taka(one)} per trip` : "Price on request"}</p></div>
                <div className="flex items-center gap-2">
                  <button type="button" aria-label={`Fewer trips, ${r.label}`} onClick={() => setTrips(r.id, trips - 1)} className="round-btn !h-8 !w-8"><Minus size={14} /></button>
                  <span className="w-12 text-center text-sm tabular-nums" aria-live="polite">{trips} {trips === 1 ? "trip" : "trips"}</span>
                  <button type="button" aria-label={`More trips, ${r.label}`} onClick={() => setTrips(r.id, trips + 1)} className="round-btn !h-8 !w-8"><Plus size={14} /></button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/* One numbered row. Click to open its controls; only one row is open at a time (same pattern as the features-with-panel block). */
function Step({ n, title, summary, open, onOpen, onNext, last, children }) {
  return (
    <li className={cn("rounded-2xl bg-white/90 ring-1 transition-all duration-200", open ? "shadow-md ring-2 ring-navy" : "ring-mid/25 hover:ring-mid/60")}>
      <button type="button" aria-expanded={open} aria-controls={`est-step-${n}`} onClick={onOpen} className="flex w-full items-center gap-4 rounded-2xl px-4 py-3.5 text-left">
        <span aria-hidden="true" className={cn("flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold transition-colors duration-200", open ? "bg-navy text-white" : "bg-sky text-navy")}>{n}</span>
        <span className="min-w-0 flex-1">
          <span className={cn("block font-semibold transition-colors", open ? "text-navy-deep" : "text-navy")}>{title}</span>
          {!open && summary && <span className="faint block truncate">{summary}</span>}
        </span>
        <ChevronDown size={20} aria-hidden="true" className={cn("shrink-0 text-navy transition-transform duration-300", open && "rotate-180")} />
      </button>
      <div id={`est-step-${n}`} role="region" aria-label={title} className={cn("grid transition-[grid-template-rows] duration-300 ease-out", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <div className="overflow-hidden">
          <div className="px-4 pb-4" inert={open ? undefined : ""}>
            <div className="border-t border-mid/20 pt-3">{children}</div>
            {!last && <button type="button" onClick={onNext} className="btn btn-navy btn-sm mt-4">Next step <ArrowRight size={14} aria-hidden="true" /></button>}
          </div>
        </div>
      </div>
    </li>
  );
}

export default function EstimatorPage() {
  // Prices are set by staff in the admin panel (Umrah pricing). Until they are, everything is 0 and the page says "price on request".
  const pricing = useGet("/umrah-pricing/");
  const EST = useMemo(() => withPrices(pricing.data?.values, pricing.data?.tours), [pricing.data]);
  const [s, setS] = useState(() => ({
    // Everything starts at 0 / not chosen. A cost appears in the estimate only after the visitor selects it.
    adults: 0, children: 0, infants: 0, occ: 0, mk: 0, md: 0,
    choice: {}, toggle: {}, tours: {},
    vehicle: null, // null = the vehicle that fits the group is chosen automatically
    trips: Object.fromEntries(TRANSPORT.routes.map((r) => [r.id, 0])),
  }));
  const [active, setActive] = useState(0);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [trap, setTrap] = useState(""); // hidden field: only bots fill it
  const [sent, setSent] = useState({ st: "idle", err: "" }); // idle | sending | done | error
  const [pdfBusy, setPdfBusy] = useState(false);
  const up = (k) => (v) => setS((p) => ({ ...p, [k]: v }));
  const r = useMemo(() => compute(s, EST), [s, EST]);
  const priced = r.sub > 0;
  const hint = r.selected === 0 ? "Everything starts at 0. Choose an option on the left and its cost appears here."
    : r.people === 0 ? "Set who is travelling to see the costs."
    : "The items you chose have no published price yet. Send your choices and we will reply with a quotation.";
  const groups = [...new Set(r.lines.map((l) => l.group))];
  const pickLabel = (c) => { const o = c.options.find((x) => x[0] === s.choice[c.id]); return o ? o[1] : "Not chosen yet"; };
  const tourCount = EST.tours.filter((t) => s.tours[t.id]).length;
  const addOnCount = Object.values(s.toggle).filter(Boolean).length;

  const pdfData = () => {
      const trav = [`${s.adults} adult${s.adults === 1 ? "" : "s"}`, s.children ? `${s.children} child${s.children === 1 ? "" : "ren"}` : "", s.infants ? `${s.infants} infant${s.infants === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ");
      return {
        name: name.trim(),
        people: [["Travellers", trav || "-"], ["Rooms", r.rooms ? `${r.rooms} (${s.occ} per room)` : "-"], ["Makkah", `${s.mk} nights`], ["Madinah", `${s.md} nights`]],
        lines: r.lines, sub: r.sub, service: r.service, cont: r.cont, total: r.total, perPerson: r.perPerson,
        serviceChargePct: EST.serviceChargePct, contingencyPct: EST.contingencyPct,
      };
  };
  const downloadPdf = async () => { setPdfBusy(true); try { await (await import("@/lib/quotationPdf")).downloadQuotation(pdfData()); } finally { setPdfBusy(false); } };
  // The visitor sends the PDF to our office with their name and phone. We keep it in the admin Inbox (and WhatsApp it to the company when set up).
  const sendToOffice = async (e) => {
    e.preventDefault();
    const ph = phone.replace(/[\s-]/g, "");
    if (name.trim().length < 2) { setSent({ st: "error", err: "Please enter your name." }); return; }
    if (!/^\+?\d{10,15}$/.test(ph)) { setSent({ st: "error", err: "Enter a phone number with 10 to 15 digits." }); return; }
    setSent({ st: "sending", err: "" });
    const m = await import("@/lib/quotationPdf");
    const lines = `${s.adults} adult(s), ${s.children} child(ren), ${s.infants} infant(s). ${s.mk} nights Makkah, ${s.md} nights Madinah. Estimate ${taka(r.total)}.${r.asks.length ? ` Asking for information about: ${r.asks.join(", ")}.` : ""}`;
    const res = await m.sendQuotationToOffice(pdfData(), { name: name.trim(), phone: ph, message: lines, website: trap });
    setSent(res.ok ? { st: "done", err: "" } : { st: "error", err: res.status === 429 ? "Too many requests from this connection. Please try again later, or message us on WhatsApp." : (res.error || "We could not send this. Please try again, or message us on WhatsApp.") });
  };
  const rawSteps = [
    { title: "Who is travelling", summary: `${s.adults} adult${s.adults === 1 ? "" : "s"} · ${s.children} child${s.children === 1 ? "" : "ren"} · ${s.infants} infant${s.infants === 1 ? "" : "s"} · ${s.occ} per room`, body: (
      <>
        <Stepper label="Adults" value={s.adults} set={(v) => setS((p) => ({ ...p, adults: v }))} />
        <Stepper label="Children (2–11)" value={s.children} set={up("children")} hint={`${EST.childDiscountPct}% off per-person items`} />
        <Stepper label="Infants (under 2)" value={s.infants} set={up("infants")} hint={`${EST.infantPct}% of the per-person price`} />
        <Stepper label="People per room" value={s.occ} set={up("occ")} max={5} hint="Hotel prices are per room, so choose this to see them" />
      </>) },
    { title: "How long", summary: `${s.mk} nights Makkah · ${s.md} nights Madinah`, body: (
      <>
        <Stepper label="Nights in Makkah" value={s.mk} set={up("mk")} max={40} />
        <Stepper label="Nights in Madinah" value={s.md} set={up("md")} max={40} />
      </>) },
    ...EST.choices.map((c) => ({ id: c.id, title: c.label, summary: pickLabel(c), body: (
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={c.label}>
        {c.optional && <button type="button" role="radio" aria-checked={!s.choice[c.id]} onClick={() => setS((p) => ({ ...p, choice: { ...p.choice, [c.id]: null } }))} className="choice"><b className="block text-navy">None</b><span className="muted">Skip this</span></button>}
        {c.options.map(([id, label, sub, price]) => (
          <button type="button" key={id} role="radio" aria-checked={s.choice[c.id] === id} onClick={() => setS((p) => ({ ...p, choice: { ...p.choice, [c.id]: id } }))} className="choice">
            <b className="block text-navy">{label}</b><span className="muted block">{sub}</span><span className="mt-1 block text-mid">{price > 0 ? `${taka(price)}${c.unit === "person" ? " per person" : c.unit === "room-night" ? " per room per night" : " per person per night"}` : "Price on request"}</span></button>))}
      </div>) })),
    ...(EST.tours.length ? [{ title: "Additional tours", summary: tourCount ? `${tourCount} selected` : "None selected", body: (
      <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Additional tours">
        {EST.tours.map((t) => (
          <label key={t.id} className="choice flex cursor-pointer items-start gap-3">
            <input type="checkbox" className="mt-1" checked={!!s.tours[t.id]} onChange={(e) => setS((p) => ({ ...p, tours: { ...p.tours, [t.id]: e.target.checked } }))} />
            <span><b className="block text-navy">{t.name}</b>{t.note && <span className="muted block">{t.note}</span>}<span className="mt-1 block text-mid">{t.price > 0 ? `${taka(t.price)} per person` : "Price on request"}</span></span>
          </label>))}
      </div>) }] : []),
    { title: "Add-ons", summary: addOnCount ? `${addOnCount} to ask about` : "None selected", body: (
      <>
        <p className="note mb-2 text-sm">Nothing is added to your price here. Tick anything you would like information about and our team will explain it when they reply.</p>
        {EST.toggles.map((t) => <label key={t.id} className="flex items-center gap-2 py-2 text-sm"><input type="checkbox" checked={!!s.toggle[t.id]} onChange={(e) => setS((p) => ({ ...p, toggle: { ...p.toggle, [t.id]: e.target.checked } }))} />{t.label}</label>)}
      </>) },
  ];
  const veh = vehicleOf(s), cars = vehiclesNeeded(s), tripCount = routesFor(veh).reduce((a, r) => a + (s.trips[r.id] || 0), 0);
  const transportStep = { title: "Transport in Saudi Arabia", summary: `${veh.name}${cars > 1 ? ` × ${cars}` : ""} · ${tripCount} ${tripCount === 1 ? "trip" : "trips"}`, body: <TransportPicker s={s} setS={setS} EST={EST} /> };
  const at = rawSteps.findIndex((x) => x.id === "air") + 1;
  const steps = [...rawSteps.slice(0, at), transportStep, ...rawSteps.slice(at)];

  return (
    <>
      <PageTitle eyebrow="Build your own Umrah" title="Customize Umrah">Umrah can be taken any time, for any length, so the price depends on your choices. Change anything and the estimate updates. Hajj is sold at fixed seasonal prices, so use the Hajj finder for that.</PageTitle>
      <div className="wrap page-body">
        <div className="grid gap-8 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:items-start">
          <ol className="flex flex-col gap-3">
            {steps.map((st, i) => (
              <Step key={st.title} n={i + 1} title={st.title} summary={st.summary} open={active === i} last={i === steps.length - 1}
                onOpen={() => setActive(active === i ? -1 : i)} onNext={() => setActive(i + 1)}>{st.body}</Step>
            ))}
          </ol>

          <aside className="overflow-hidden rounded-2xl border border-mid/30 bg-white shadow-lg lg:sticky lg:top-24" aria-label="Your estimate">
            <div className="relative h-36 overflow-hidden md:h-40">
              <img src="/media/hero-5-900.webp" alt="" loading="lazy" decoding="async" style={{ objectPosition: "50% 55%" }} className="h-full w-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-navy-deep/85 via-navy-deep/25 to-transparent" aria-hidden="true" />
              <h2 className="absolute bottom-3 left-5 text-2xl font-bold text-white drop-shadow">Your estimate</h2>
            </div>
            <div className="p-5">
              <div className="max-h-[38vh] space-y-4 overflow-y-auto pr-1 text-sm">
                {groups.map((g) => (<div key={g}><p className="label !text-mid">{g}</p>
                  {r.lines.filter((l) => l.group === g).map((l) => <div key={l.label} className="mt-1.5 flex justify-between gap-3"><div><p className="text-navy">{l.label}</p><p className="faint">{l.detail}</p></div><span className="shrink-0 tabular-nums">{taka(l.amount)}</span></div>)}</div>))}
              </div>
              {r.asks.length > 0 && <div className="mt-4 rounded-2xl border border-dashed border-mid/50 p-3 text-sm"><p className="label !text-mid">Information you asked for</p><ul className="mt-1 list-disc pl-5 text-navy">{r.asks.map((a) => <li key={a}>{a}</li>)}</ul><p className="faint mt-1">Not part of the estimate. We will reply with the details.</p></div>}
              {priced && <dl className="mt-4 space-y-1 border-t border-mid/20 pt-3 text-sm text-navy-deep/75">
                <div className="flex justify-between"><dt>Subtotal</dt><dd>{taka(r.sub)}</dd></div>
                <div className="flex justify-between"><dt>Service charge ({EST.serviceChargePct}%)</dt><dd>{taka(r.service)}</dd></div>
                <div className="flex justify-between"><dt>Price-change buffer ({EST.contingencyPct}%)</dt><dd>{taka(r.cont)}</dd></div>
              </dl>}
              <div className="mt-3 rounded-2xl bg-sky p-4">
                <p className="faint">Estimated total for the group{r.rooms > 0 ? ` · ${r.rooms} room${r.rooms > 1 ? "s" : ""}` : ""}</p>
                <p className="price !text-3xl">{taka(priced ? r.total : 0)}</p>
                <p className="faint">{priced ? `About ${taka(r.perPerson)} per person` : (pricing.loading ? "Loading prices…" : hint)}</p>
              </div>
              {priced && (sent.st === "done"
                ? <div role="status" className="note mt-4"><p className="font-semibold text-navy">Quotation sent</p><p className="muted mt-1 text-sm">We have your PDF, name and phone number. Our team will contact you with a confirmed quotation.</p>
                    <button type="button" disabled={pdfBusy} onClick={downloadPdf} className="btn btn-outline btn-sm mt-3"><Download size={14} aria-hidden="true" />Download your copy (PDF)</button></div>
                : <form onSubmit={sendToOffice} noValidate className="mt-4 space-y-3">
                    <p className="text-sm font-medium text-navy">Send this quotation to our office</p>
                    <label className="block text-sm"><span className="mb-1 block font-medium text-navy">Your name</span><input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" /></label>
                    <label className="block text-sm"><span className="mb-1 block font-medium text-navy">Phone number</span><input className="field" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} placeholder="01XXXXXXXXX" /></label>
                    <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="sr-only" value={trap} onChange={(e) => setTrap(e.target.value)} />
                    {sent.err && <p role="alert" className="err">{sent.err}</p>}
                    <button type="submit" disabled={sent.st === "sending"} className="btn btn-accent w-full justify-center"><MessageCircle size={16} aria-hidden="true" />{sent.st === "sending" ? "Sending…" : "Send PDF to our office"}</button>
                    <button type="button" disabled={pdfBusy} onClick={downloadPdf} className="btn btn-outline btn-sm w-full justify-center"><Download size={14} aria-hidden="true" />{pdfBusy ? "Preparing PDF…" : "Only download the PDF"}</button>
                    <p className="faint">We keep your name and phone number only to prepare your quotation and contact you.</p>
                  </form>)}
              {/* With a priced estimate the PDF is what gets sent; the text message is only for when there is nothing to put in a PDF yet. */}
              {!priced && (<LinkButton block className="mt-4" target="_blank" rel="noopener noreferrer" href={`${WHATSAPP}?text=${encodeURIComponent(`I chose a custom Umrah for ${s.adults} adult(s), ${s.children} child(ren), ${s.infants} infant(s), ${s.mk} nights Makkah, ${s.md} nights Madinah${priced ? `: estimate ${taka(r.total)}` : ""}.${r.asks.length ? ` I would like information about: ${r.asks.join(", ")}.` : ""} Please send a confirmed quotation.`)}`}>Request confirmed quotation</LinkButton>)}
              <p className="faint mt-3">This is an estimate, not an offer. Flights, hotels and exchange rates change.</p>
            </div>
          </aside>
        </div>
      </div>
    </>
  );
}
