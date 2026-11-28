import { useState } from "react";
import { Check, X, Hotel, Plane, ArrowLeft } from "lucide-react";
import { ROOM_LABEL, INCLUDED, EXCLUDED, UPGRADES } from "@/data";
import { taka, categoryName, PERIOD_LABEL, periodName, distanceText } from "@/lib/utils";
import { PageTitle, ZoneBadge, WHATSAPP } from "@/Layout";
import { LinkButton } from "@/components/ui/kit";
import { hotelsOf, useHajjPackages, useHotels } from "@/lib/siteData";
import { HotelLine, ShiftingStays, SingleStay, WalkNote } from "@/components/StayInfo";

export default function PackageDetail({ slug }) {
  const { packages, loading } = useHajjPackages();
  const { hotels } = useHotels();
  const p = packages.find((x) => x.slug === slug);
  const allHotels = hotels;
  // Awal / Akhir Fatra only exists on Shifting packages, so only they link to another travel period
  const others = p?.category === "shifting" ? packages.filter((x) => x.category === "shifting" && x.isExclusive === p.isExclusive && x.travelPeriod !== p.travelPeriod) : [];
  const occs = p ? Object.keys(p.prices).map(Number).sort((a, b) => a - b) : [];
  const [picked, setOcc] = useState(null); // the package may still be loading, so the default is worked out here
  const occ = p && p.prices[picked] ? picked : p && p.prices[4] ? 4 : occs[occs.length - 1];
  const [vip, setVip] = useState(false);
  const [bus, setBus] = useState(false);
  if (loading) return <section className="wrap-sm section text-center"><p role="status" className="muted">Loading package…</p></section>;
  if (!p) return <section className="wrap-sm section text-center"><h1 id="page-title" tabIndex={-1} className="text-3xl outline-none">Package not found</h1><a href="#/packages" className="link mt-4 inline-block">Back to all packages</a></section>;
  const total = p.prices[occ] + (vip ? UPGRADES.vipTent.price : 0) + (bus ? UPGRADES.bus.price : 0);
  const msg = encodeURIComponent(`Assalamu alaikum, I would like a confirmed quotation for: ${p.title}, ${ROOM_LABEL[occ]}${vip ? ", VIP Mina tent" : ""}${bus ? ", dedicated bus" : ""}. ${p.category === "shifting" ? "Travel period" : "Programme"}: ${periodName(p)}.`);
  return (
    <>
      <PageTitle eyebrow={`${categoryName(p)} · ${periodName(p)}`} title={p.title}>{p.summary}</PageTitle>
      <div className="wrap page-body grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <a href="#/packages" className="btn-text !gap-1"><ArrowLeft size={16} />All packages</a>
          {p.status === "sold_out" && <p role="status" className="note">This package is currently sold out. Contact us to join the waiting list or choose another package.</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            {[["Makkah", p.makkah, p.mkHotels], ["Madinah", p.madinah, p.mdHotels]].map(([city, d, hotels]) => (
              <div key={city} className="panel">
                <div className="flex items-center justify-between"><h2 className="flex items-center gap-2 text-lg"><Hotel size={18} className="text-mid" />{city} hotel</h2><ZoneBadge zone={d.zone} /></div>
                {d.zone ? <p className="muted mt-2 text-sm">{distanceText(d.min, d.max)} from the {city === "Makkah" ? "Haram" : "Masjid an-Nabawi"}. {d.zone.meaning}</p>
                  : <p className="muted mt-2 text-sm">{city === "Makkah" ? "No separate Makkah hotel before the Hajj days. You go straight to Aziziyah." : "Madinah hotel to be confirmed in your written quotation."}</p>}
                {hotels && <p className="faint mt-3 text-sm">{hotels}</p>}
                {hotelsOf(p, allHotels, city).length > 0 && (
                  <ul className="mt-3 space-y-1 border-t border-mid/20 pt-3 text-sm">
                    {hotelsOf(p, allHotels, city).map((h) => <HotelLine key={h.id} h={h} />)}
                  </ul>)}
              </div>
            ))}
          </div>
          <WalkNote />
          {p.category === "shifting" ? (
            <>
              <ShiftingStays p={p} hotels={allHotels} />
              {others.length > 0 && <div className="panel"><h2 className="text-lg">Other travel periods</h2>
                <p className="muted mt-2 text-sm">You are viewing the <b>{periodName(p)}</b>. Your stays follow this travel period.</p>
                <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Other travel periods">{others.map((o) => <a key={o.slug} href={`#/packages/${o.slug}`} className="choice !w-auto !px-3 !py-2 text-sm">{PERIOD_LABEL[o.travelPeriod]} · {o.title.replace(" 2027", "")}</a>)}</div></div>}
            </>
          ) : (
            <>
              {p.stay && (
                <div className="panel"><h2 className="text-lg">Stay plan</h2>
                  <ul className="mt-3 space-y-2 text-sm">{p.stay.split("\n").filter(Boolean).map((l) => <li key={l} className="flex gap-2"><span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-mid" /><span>{l}</span></li>)}</ul></div>
              )}
              {p.category === "non_shifting" && <SingleStay p={p} hotels={allHotels} />}
            </>
          )}
          <div className="panel">
            <h2 className="flex items-center gap-2 text-lg"><Plane size={18} className="text-mid" />Dates and stay</h2>
            <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <div><dt className="text-navy-deep/70">Total days</dt><dd className="font-medium">{p.days}</dd></div>
              <div><dt className="text-navy-deep/70">Flight window</dt><dd className="font-medium">{p.flight}</dd></div>
              {p.aziziyah > 0 && <div><dt className="text-navy-deep/70">Aziziyah nights</dt><dd className="font-medium">{p.aziziyah}</dd></div>}
              <div><dt className="text-navy-deep/70">Mina–Arafah tent</dt><dd className="font-medium">D category (VIP available)</dd></div>
            </dl>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="panel"><h2 className="text-lg">Included</h2>
              <ul className="mt-3 space-y-2 text-sm">{INCLUDED.map((x) => <li key={x} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-mid" />{x}</li>)}</ul></div>
            <div className="panel"><h2 className="text-lg">Not included</h2>
              <ul className="mt-3 space-y-2 text-sm text-navy-deep/75">{EXCLUDED.map((x) => <li key={x} className="flex gap-2"><X size={16} className="mt-0.5 shrink-0 text-navy-deep/40" />{x}</li>)}</ul></div>
          </div>
        </div>

        <aside className="panel panel-lift h-fit lg:sticky lg:top-24">
          <h2 className="text-lg">Your price</h2>
          <fieldset className="mt-4"><legend className="label">People per room</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">{occs.map((o) => (
              <label key={o} className={`choice cursor-pointer !px-3 !py-2 ${occ === o ? "is-on" : ""}`}>
                <input type="radio" name="occ" className="sr-only" checked={occ === o} onChange={() => setOcc(o)} />
                <span className="block font-medium text-navy">{ROOM_LABEL[o]}</span><span className="muted">{taka(p.prices[o])}</span></label>))}</div></fieldset>
          <div className="mt-4 space-y-2 text-sm">
            <label className="flex items-start gap-2"><input type="checkbox" checked={vip} onChange={(e) => setVip(e.target.checked)} className="mt-1" /><span>{UPGRADES.vipTent.name} <b className="text-navy">+{taka(UPGRADES.vipTent.price)}</b></span></label>
            {p.category === "shifting" && <label className="flex items-start gap-2"><input type="checkbox" checked={bus} onChange={(e) => setBus(e.target.checked)} className="mt-1" /><span>Dedicated Hajj bus <b className="text-navy">+{taka(UPGRADES.bus.price)}</b></span></label>}
          </div>
          <div className="mt-5 border-t border-mid/20 pt-4"><p className="faint">Estimated price per person</p><p className="price !text-3xl">{taka(total)}</p></div>
          <LinkButton href={`${WHATSAPP}?text=${msg}`} target="_blank" rel="noopener noreferrer" block className="mt-4">Request confirmed quotation</LinkButton>
          <p className="faint mt-3">Prices can change with flights, hotels and exchange rates. You receive a written quotation before any payment.</p>
        </aside>
      </div>
    </>
  );
}
