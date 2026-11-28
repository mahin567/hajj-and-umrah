import { useMemo, useState } from "react";
import { Check, Minus, X, ArrowLeft, ArrowRight, RotateCcw } from "lucide-react";
import { INCLUDED, UPGRADES } from "@/data";
import { ZONES, zoneRange } from "@/lib/zones";
import { describe, estimate, options, rank } from "@/lib/finder";
import { hotelsOf, useHajjPackages, useHotels } from "@/lib/siteData";
import { request } from "@/lib/api";
import { taka, cn, periodName, categoryName } from "@/lib/utils";
import { PageTitle, WHATSAPP } from "@/Layout";
import { LinkButton } from "@/components/ui/kit";
import { HotelLine, WalkNote } from "@/components/StayInfo";

const zoneOpts = (codes) => codes.map((c) => { const z = ZONES.find((x) => x.code === c); return [c, `${z.name} · ${zoneRange(z)}`, z.meaning]; });
const five = ZONES.find((z) => z.code === "5star"); // the 5-star band, if the zone table still has one
// The package and hotel questions, in order. Changing one clears the answers after it (and the chosen package),
// so an answer to a question that is no longer asked can never quietly keep filtering the results.
const EARLY = ["category", "period", "duration", "style", "five", "makkahZone", "madinahZone"];

/** Build the list of steps from the answers so far, following the agency's tree:
 *   Shifting     -> Awal or Akhir Fatra -> Long or Short -> Exclusive or Zone based
 *   Non-shifting -> Long or Short       -> Zone based
 * Steps that do not apply (no period for Non-shifting, no zone questions for Exclusive, no zone for a 5-star city, no second stay) are simply not in the list. */
function buildSteps({ opt, ans, packages, cands }) {
  const s = [];
  if (opt.category.length) s.push({ id: "category", kind: "q", q: "category", title: "Which type of Hajj package do you prefer?", hint: "Shifting packages move you to a second accommodation. Non-shifting packages keep you in one stay.",
    opts: [["shifting", "Shifting", "You choose Awal or Akhir Fatra, and you move to a second accommodation."], ["non_shifting", "Non-shifting", "One stay only. No Awal or Akhir Fatra and no second hotel."]].filter(([v]) => opt.category.includes(v)) });
  if (ans.category === "shifting" && opt.period.length) {
    const windows = (per) => [...new Set(packages.filter((p) => p.category === "shifting" && p.travelPeriod === per).map((p) => p.flight).filter(Boolean))].join(" · ");
    s.push({ id: "period", kind: "q", q: "period", title: "When do you want to travel?", hint: "Awal Fatra is the early travel period and Akhir Fatra the late one. Only Shifting packages have a travel period.",
      opts: [["awal", "Awal Fatra", windows("awal")], ["akhir", "Akhir Fatra", windows("akhir")]].filter(([v]) => opt.period.includes(v)) });
  }
  // Long or short: always asked right after the travel period (Shifting) or the package type (Non-shifting), even if only one option exists.
  // Exclusive is always long, so choosing Short leaves only zone based packages.
  if (ans.category && opt.duration.length > 0) s.push({ id: "duration", kind: "q", q: "duration", title: "Long or short package?", hint: "Long and short differ in how many days you are away. The package page shows the exact number of days.",
    opts: [["long", "Long package"], ["short", "Short package"]].filter(([v]) => ans.category === "shifting" || opt.duration.includes(v)) }); // Shifting: both choices under Awal and Akhir Fatra
  // Exclusive or zone based: asked for Shifting and Non-shifting
  if (ans.category) s.push({ id: "style", kind: "q", q: "style", title: "Exclusive or zone based?", hint: "An Exclusive package is a fixed package. With a zone based package you choose how close your hotels are.",
    opts: [["exclusive", "Exclusive", "A fixed package. No hotel zone questions."], ["zone", "Zone based", "You choose the hotel zone in Makkah and Madinah."]] }); // always both choices
  // Zone based packages (every Non-shifting one, and Shifting when not Exclusive): the hotel steps
  const zoneBased = !(ans.style === "exclusive" || (opt.style.length === 1 && opt.style[0] === "exclusive"));
  if (zoneBased) {
    const can5 = five && (opt.has5.makkah || opt.has5.madinah);
    if (can5) s.push({ id: "five", kind: "q", q: "five", title: "Do you want 5-star hotels in both Makkah and Madinah?", hint: `The 5-star category means ${zoneRange(five)} from the Haram or Masjid an-Nabawi. Any other hotel is placed in Zone A or Zone B by its distance.`,
      opts: [["both", "Yes, both cities", "5-star category in Makkah and Madinah"], ["makkah", "Makkah only"], ["madinah", "Madinah only"], ["neither", "Neither, I will choose by zone"]]
        .filter(([v]) => v === "neither" || (v === "both" ? opt.has5.makkah && opt.has5.madinah : opt.has5[v])) });
    const m5 = ans.five === "both" || ans.five === "makkah", d5 = ans.five === "both" || ans.five === "madinah";
    if (!m5) s.push({ id: "makkahZone", kind: "q", q: "makkahZone", title: "How close to the Haram in Makkah?", hint: "A hotel closer than you ask for always counts as a match.", opts: zoneOpts(["A", "B"]) });
    if (!d5) s.push({ id: "madinahZone", kind: "q", q: "madinahZone", title: "How close to Masjid an-Nabawi in Madinah?", hint: "Makkah and Madinah are chosen separately.", opts: zoneOpts(["A", "B"]) });
  }
  // Room size and upgrades come BEFORE the package, so every package in the final list is shown with your own price.
  // The room sizes offered are those of the packages that fit the answers so far.
  const rooms = [...new Set(cands.flatMap((r) => Object.keys(r.pkg.prices).map(Number)))].sort((a, b) => a - b);
  if (rooms.length) s.push({ id: "room", kind: "q", q: "room", title: "How many people per room?", hint: "Fewer per room costs more. This picks a different row of the package's price list. The hotel you choose does not change the price.",
    opts: rooms.map((n) => [String(n), `${n} per room`, cands.length === 1 ? taka(cands[0].pkg.prices[n]) : undefined]) });
  s.push({ id: "upgrades", kind: "upgrades" });
  // The package is chosen last
  s.push({ id: "pick", kind: "pick" });
  return s;
}

const Mark = ({ kind }) => kind === "ok" ? <Check size={16} className="text-emerald-700" /> : kind === "close" ? <Minus size={16} className="text-gold-deep" /> : <X size={16} className="text-red-700" />;

/** Step 6: the packages that match, closest first. If none match, the nearest package and a custom-quote button. */
function PickStep({ ranked, sel, onPick, onCustom }) {
  const matches = ranked.filter((r) => r.matched);
  const shown = matches.length ? matches : ranked.slice(0, 1);
  return (
    <div className="mt-5 space-y-4">
      {!matches.length && <p className="note">No package matches every answer. This is the nearest one. You can continue with it, or ask for a custom quote.</p>}
      {shown.map((r, n) => (
        <div key={r.pkg.slug} className="rounded-2xl border border-mid/30 p-4">
          <p className="eyebrow">{matches.length ? (n === 0 ? "Closest match" : "Also matches") : `Nearest package · ${r.percent}% of your answers met`}</p>
          <h3 className="mt-1 text-xl">{r.pkg.title}</h3>
          <p className="muted mt-1 text-sm">{categoryName(r.pkg)} · {periodName(r.pkg)}{r.pkg.days ? ` · ${r.pkg.days} days` : ""}</p>
          {r.lines.length > 0 && <ul className="mt-3 divide-y divide-mid/15 text-sm">{r.lines.map((l) => (
            <li key={l.q} className="flex items-center gap-3 py-2"><Mark kind={l.kind} /><span className="w-32 shrink-0 text-navy-deep/70">{l.label}</span><span className="text-navy-deep">{l.wanted}{l.note ? <span className="text-navy-deep/70"> · {l.note}</span> : null}</span></li>))}</ul>}
          <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
            {(() => { const e = estimate(r.pkg, sel); return <div><p className="faint">Your price, {e.roomOcc} per room{e.roomExact ? "" : " (nearest size offered)"}{e.upgrades.length ? " + upgrades" : ""} (estimate)</p><p className="price !text-2xl">{taka(e.total)}</p></div>; })()}
            <div className="flex flex-wrap gap-2">
              <LinkButton href={`#/packages/${r.pkg.slug}`} variant="outline" small>View programme</LinkButton>
              <button type="button" onClick={() => onPick(r.pkg.slug)} className="btn btn-accent btn-sm">{matches.length ? "Choose this package" : "Continue with this package"}<ArrowRight size={16} /></button>
            </div>
          </div>
        </div>))}
      {!matches.length && <button type="button" onClick={onCustom} className="btn btn-outline btn-sm">Request a custom quote</button>}
    </div>
  );
}

/** Sends the quotation request AND the chosen preferences to the office, so staff can see how the estimate was produced. */
function QuoteForm({ pkg, lines, custom, label = "Request confirmed quotation" }) {
  const [f, setF] = useState({ name: "", phone: "", website: "" });
  const [st, setSt] = useState("idle"); // idle | sending | done | limited | error
  const [err, setErr] = useState("");
  const head = custom ? "CUSTOM QUOTE REQUEST. No package matched every answer." : "Quotation request from Find Your Hajj.";
  const message = [head, ...lines].join("\n").slice(0, 1900);
  const wa = `${WHATSAPP}?text=${encodeURIComponent(`Assalamu alaikum. ${head}\n${lines.join("\n")}`.slice(0, 1200))}`;
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  async function submit(e) {
    e.preventDefault();
    if (f.website) { setSt("done"); return; } // a bot filled the hidden field: pretend success, send nothing
    const phone = f.phone.replace(/[\s-]/g, "");
    if (f.name.trim().length < 2) { setErr("Please enter your name."); return; }
    if (!/^\+?\d{10,15}$/.test(phone)) { setErr("Enter a phone number with 10 to 15 digits."); return; }
    setErr(""); setSt("sending");
    try {
      const r = await request("/enquiries/", { method: "POST", body: { name: f.name.trim(), phone, kind: "hajj", ...(Number.isInteger(pkg.id) ? { package: pkg.id } : {}), message } });
      if (r.ok) setSt("done");
      else if (r.status === 429) setSt("limited");
      else { setSt("error"); const first = r.data && typeof r.data === "object" ? Object.values(r.data).flat()[0] : ""; if (typeof first === "string") setErr(first.slice(0, 200)); }
    } catch { setSt("error"); }
  }
  if (st === "done") return (
    <div role="status" className="note mt-5"><p className="font-semibold text-navy">Request received</p>
      <p className="muted mt-1 text-sm">We have your details and your choices. Our team will contact you with a written quotation. Estimates are not confirmed prices.</p>
      <LinkButton href={wa} target="_blank" rel="noopener noreferrer" variant="outline" small className="mt-3">Message us on WhatsApp too</LinkButton></div>);
  return (
    <form onSubmit={submit} className="mt-5 space-y-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm"><span className="mb-1 block font-medium text-navy">Your name</span><input className="field" autoComplete="name" value={f.name} onChange={set("name")} maxLength={120} /></label>
        <label className="block text-sm"><span className="mb-1 block font-medium text-navy">Phone number</span><input className="field" type="tel" inputMode="tel" autoComplete="tel" value={f.phone} onChange={set("phone")} maxLength={30} placeholder="01XXXXXXXXX" /></label>
      </div>
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="sr-only" value={f.website} onChange={set("website")} />
      {(err || st === "limited" || st === "error") && <p role="alert" className="err">{err || (st === "limited" ? "Too many requests from this connection. Please try again later, or use WhatsApp." : "We could not send this. Please try again, or use WhatsApp.")}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={st === "sending"} className="btn btn-navy">{st === "sending" ? "Sending…" : label}</button>
        <LinkButton href={wa} target="_blank" rel="noopener noreferrer" variant="outline">Send on WhatsApp instead</LinkButton>
      </div>
      <p className="faint">We send your answers with your request, so our team can see how the estimate was made.</p>
    </form>
  );
}

function Summary({ result, sel, est, hotels, reset, back }) {
  const { pkg } = result;
  const hotelLines = (city, d) => hotelsOf(pkg, hotels, city);
  const extra = [
    `Makkah hotel in this package: ${pkg.makkah.zone ? `${pkg.makkah.zone.name}${pkg.makkah.max != null ? `, up to ${pkg.makkah.max} m` : ""}` : "no separate hotel"}`,
    `Madinah hotel in this package: ${pkg.madinah.zone ? `${pkg.madinah.zone.name}${pkg.madinah.max != null ? `, up to ${pkg.madinah.max} m` : ""}` : "no hotel stated"}`,
    ...(pkg.needsSecondStay ? [`Second accommodation: ${pkg.secondStay.hotels || "to be confirmed"}`] : []),
  ];
  const lines = describe(sel, pkg, est, result.matched, extra);
  return (
    <div className="panel panel-lift md:!p-8">
      <p className="eyebrow">{result.matched ? "Your estimate" : "Your estimate · nearest package"}</p>
      <h2 className="mt-1 text-2xl md:text-3xl">{pkg.title}</h2>
      <p className="muted mt-1 text-sm">{categoryName(pkg)} · {periodName(pkg)}{pkg.days ? ` · ${pkg.days} days` : ""}</p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {[["Makkah", pkg.makkah], ["Madinah", pkg.madinah]].map(([city, d]) => {
          const list = hotelLines(city, d);
          return (
            <div key={city} className="rounded-2xl border border-mid/20 p-4 text-sm">
              <p className="font-semibold text-navy">{city}{d.zone ? ` · ${d.zone.name}` : ""}</p>
              {list.length ? <ul className="mt-2 space-y-2">{list.map((h) => <HotelLine key={h.id} h={h} walk />)}</ul> : <p className="faint mt-2">{(city === "Makkah" ? pkg.mkHotels : pkg.mdHotels) || "No separate hotel before the Hajj days."}</p>}
            </div>);
        })}
      </div>
      <WalkNote />
      {pkg.stay && <ul className="mt-4 space-y-1.5 rounded-2xl border border-mid/20 p-4 text-sm"><li className="font-semibold text-navy">Stay plan</li>{pkg.stay.split("\n").filter(Boolean).map((l) => <li key={l} className="muted">{l}</li>)}</ul>}
      <div className="note mt-5">
        <div className="flex justify-between"><span>Package price ({est.roomOcc} per room, estimate)</span><span>{taka(est.base)}</span></div>
        {est.upgrades.map((u) => <div key={u.name} className="flex justify-between text-navy-deep/75"><span>{u.name}</span><span>+{taka(u.price)}</span></div>)}
        <div className="mt-2 flex justify-between border-t border-mid/20 pt-2 font-display text-lg font-semibold text-navy"><span>Estimated price per person</span><span>{taka(est.total)}</span></div>
      </div>
      <div className="mt-5"><h3 className="text-lg">Included</h3>
        <ul className="mt-2 grid gap-2 text-sm sm:grid-cols-2">{INCLUDED.map((x) => <li key={x} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-mid" />{x}</li>)}</ul></div>
      <p className="faint mt-4">This is an estimate, not a confirmed price. It can change with flights, hotels and exchange rates. You receive a written quotation before any payment.</p>
      <QuoteForm pkg={pkg} lines={lines} />
      <div className="mt-5 flex flex-wrap gap-3">
        <LinkButton href={`#/packages/${pkg.slug}`} variant="outline" small>View programme</LinkButton>
        <button type="button" onClick={back} className="btn btn-outline btn-sm"><ArrowLeft size={14} />Change answers</button>
        <button type="button" onClick={reset} className="btn-text px-4 !text-navy-deep/70"><RotateCcw size={14} />Start again</button>
      </div>
    </div>
  );
}

export default function FinderPage() {
  const { packages, loading } = useHajjPackages();
  const { hotels } = useHotels();
  const [i, setI] = useState(0);
  const [ans, setAns] = useState({}); // question id -> answer
  const [custom, setCustom] = useState(false);
  const sel = useMemo(() => {
    const m5 = ans.five === "both" || ans.five === "makkah", d5 = ans.five === "both" || ans.five === "madinah";
    const shifting = ans.category === "shifting";
    return {
      category: ans.category,
      period: shifting ? ans.period : undefined, // Awal / Akhir Fatra: Shifting only
      style: ans.category ? ans.style : undefined, // Exclusive or zone based: Shifting and Non-shifting
      duration: ans.category ? ans.duration : undefined, // Long / Short: Shifting and Non-shifting
      makkah5: m5, madinah5: d5, makkah: m5 ? undefined : ans.makkahZone, madinah: d5 ? undefined : ans.madinahZone,
      room: ans.room, vip: !!ans.vip, bus: !!ans.bus,
    };
  }, [ans]);
  const opt = useMemo(() => options(packages, sel), [packages, sel]);
  const ranked = useMemo(() => rank(packages, sel), [packages, sel]);
  const chosen = ranked.find((r) => r.pkg.slug === ans.pkg) || ranked[0];
  const cands = useMemo(() => { const m = ranked.filter((r) => r.matched); return m.length ? m : ranked.slice(0, 1); }, [ranked]); // the packages that fit the answers so far
  const STEPS = useMemo(() => buildSteps({ opt, ans, packages, cands }), [opt, ans, packages, cands]);
  const done = i >= STEPS.length;
  const s = STEPS[i];
  const live = ranked.filter((r) => r.matched).length;
  const est = chosen ? estimate(chosen.pkg, sel) : null;
  const go = (n) => { setCustom(false); setI(n); };
  const pick = (v) => setAns((a) => {
    const next = { ...a, [s.q]: a[s.q] === v ? undefined : v };
    const at = EARLY.indexOf(s.q);
    if (at >= 0) { next.pkg = undefined; EARLY.slice(at + 1).forEach((k) => { next[k] = undefined; }); }
    return next;
  });
  const reset = () => { setAns({}); setCustom(false); setI(0); };
  const customLines = chosen ? describe(sel, chosen.pkg, estimate(chosen.pkg, sel), false) : [];
  return (
    <>
      <PageTitle eyebrow="Hajj package finder" title="Find your Hajj">Answer what matters to you. Every question can be skipped. You see your estimate without giving a phone number. Prices are estimates, never confirmed prices.</PageTitle>
      <section className="wrap-sm page-body">
        {loading ? <div className="panel-empty">Loading packages…</div> : !packages.length || !chosen ? <div className="panel-empty">No Hajj packages are open right now. <a className="link" href="#/book">Book a call</a> and we will help you.</div> : done ? <Summary result={chosen} sel={sel} est={est} hotels={hotels} reset={reset} back={() => go(STEPS.length - 1)} /> : (
          <div className="panel panel-lift md:!p-8">
            <div className="faint flex items-center justify-between"><span>Step {i + 1} of {STEPS.length}</span><span role="status">{live} package{live === 1 ? "" : "s"} match so far</span></div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sky"><div className="h-full bg-accent transition-all" style={{ width: `${(i / STEPS.length) * 100}%` }} /></div>
            <h2 className="mt-6 text-2xl">{s.kind === "pick" ? (live ? "Matching packages" : "Nearest package") : s.kind === "upgrades" ? "Any upgrades?" : s.title}</h2>
            {s.hint && <p className="muted mt-2 text-sm">{s.hint}</p>}
            {s.kind === "q" && (
              <div className="mt-5 grid gap-3" role="radiogroup" aria-label={s.title}>
                {s.opts.map(([v, label, sub]) => (
                  <button type="button" key={v} role="radio" aria-checked={ans[s.q] === v} onClick={() => pick(v)} className="choice">
                    <span className="block font-medium text-navy">{label}</span>{sub && <span className="muted">{sub}</span>}</button>))}
              </div>)}
            {s.kind === "pick" && <PickStep ranked={ranked} sel={sel} onPick={(slug) => { setAns((a) => ({ ...a, pkg: slug })); go(i + 1); }} onCustom={() => setCustom(true)} />}
            {s.kind === "pick" && custom && <QuoteForm pkg={chosen.pkg} lines={customLines} custom label="Send custom quote request" />}
            {s.kind === "upgrades" && (
              <div className="mt-5 space-y-3 text-sm">
                <label className="choice flex items-start gap-3"><input type="checkbox" className="mt-1" checked={!!ans.vip} onChange={(e) => setAns((a) => ({ ...a, vip: e.target.checked }))} /><span><span className="block font-medium text-navy">{UPGRADES.vipTent.name} <b>+{taka(UPGRADES.vipTent.price)}</b></span><span className="muted">The standard Mina tent is included.</span></span></label>
                {cands.some((r) => r.pkg.category === "shifting") && <label className="choice flex items-start gap-3"><input type="checkbox" className="mt-1" checked={!!ans.bus} onChange={(e) => setAns((a) => ({ ...a, bus: e.target.checked }))} /><span><span className="block font-medium text-navy">{UPGRADES.bus.name} <b>+{taka(UPGRADES.bus.price)}</b></span></span></label>}
                <p className="note">Next, you choose your package. Each one is shown with your price for this room size and these upgrades.</p>
              </div>)}
            <div className="mt-6 flex items-center justify-between">
              <button type="button" onClick={() => go(Math.max(0, i - 1))} disabled={i === 0} className="btn-text !gap-1 disabled:opacity-30"><ArrowLeft size={16} />Back</button>
              {s.kind !== "pick" && (
                <div className="flex gap-3">
                  {s.kind === "q" && !ans[s.q] ? <button type="button" onClick={() => go(i + 1)} className="btn btn-sm text-navy-deep/70 hover:text-navy">No preference</button> : null}
                  <button type="button" onClick={() => go(i + 1)} className={cn("btn btn-accent btn-sm")}>{i === STEPS.length - 1 ? "See my estimate" : "Next"}<ArrowRight size={16} /></button>
                </div>)}
            </div>
          </div>)}
      </section>
    </>
  );
}
