import { CalendarDays, Check, Building2, Bus, Droplets, Globe, Headset, MapPin, Plane, ShieldCheck, Shirt, Smartphone, Timer, UserRound, Users, Utensils, Wifi } from "lucide-react";
import { useCountdown } from "@/lib/hooks";
import { taka, fmtDate, waLink } from "@/lib/utils";
import { WHATSAPP } from "@/config";

// Counts down to the admin's offer_deadline. Isolated so only this small part re-renders every second.
function Countdown({ deadline }) {
  const c = useCountdown(deadline);
  if (!c) return null;
  if (c.over) return <p className="note muted !py-3">This offer has ended. Ask us for the current price.</p>;
  const label = `Offer ends in ${c.d} days, ${c.h} hours, ${c.m} minutes`;
  return (
    <div role="timer" aria-label={label} className="rounded-xl bg-navy-deep px-3 py-3 text-white">
      <p className="mb-2 flex items-center gap-1.5 text-xs text-white/70"><Timer size={14} />Offer ends in</p>
      <div className="grid grid-cols-4 gap-2 text-center" aria-hidden="true">
        {[["d", "days"], ["h", "hrs"], ["m", "min"], ["s", "sec"]].map(([k, l]) => (
          <div key={k}><p className="font-display text-xl tabular-nums leading-none">{String(c[k]).padStart(2, "0")}</p><p className="mt-1 text-[10px] uppercase tracking-wider text-white/60">{l}</p></div>
        ))}
      </div>
    </div>
  );
}

// Picks an icon from the words in a line ("Air ticket", "Umrah visa", "AC bus"...). Unknown lines get a plain tick icon.
const iconFor = (t) => {
  const x = t.toLowerCase();
  if (/air|flight|ticket/.test(x)) return Plane;
  if (/visa/.test(x)) return Globe;
  if (/hotel/.test(x)) return Building2;
  if (/bus|transport/.test(x)) return Bus;
  if (/guide|alem/.test(x)) return UserRound;
  if (/ground|service|support/.test(x)) return Headset;
  if (/food|meal|breakfast|dinner|lunch|খাবার/.test(x)) return Utensils;
  if (/zamzam|water/.test(x)) return Droplets;
  if (/sim|mobile|phone/.test(x)) return Smartphone;
  if (/wifi|internet/.test(x)) return Wifi;
  if (/insurance/.test(x)) return ShieldCheck;
  if (/ihram|dress|laundry|cloth/.test(x)) return Shirt;
  if (/ziyarat|ziarat|tour|visit/.test(x)) return MapPin;
  return Check;
};

// Same layout as the October Umrah poster: dates, "Package includes" list, price, Book Now on WhatsApp.
export function DepartureCard({ p }) {
  const soldOut = p.status === "sold_out" || p.seats_remaining === 0;
  const about = `Assalamu alaikum. I want to book: ${p.title}${p.departure_date ? `, departing ${p.departure_date}` : ""}.`.slice(0, 200);
  const hotels = [["Makkah hotel", p.makkah_hotels_text], ["Madinah hotel", p.madinah_hotels_text]].filter(([, h]) => h);
  // Older rows only have a single hotel line
  if (!hotels.length && p.hotel_name) hotels.push(["Hotel", p.hotel_name]);
  const lines = (p.inclusions || "").split("\n").map((x) => x.trim()).filter(Boolean);
  const items = [];
  const seen = new Set();
  // order like the poster: flight, visa, hotels, then the rest
  const first = lines.filter((l) => /air|flight|ticket|visa/i.test(l));
  [...first, ...hotels.map(([k, h]) => `${k}: ${h}`), ...lines.filter((l) => !first.includes(l))].forEach((t) => { if (!seen.has(t)) { seen.add(t); items.push(t); } });
  return (
    <article className="panel panel-lift flex flex-col">
      <div className="flex flex-wrap items-center gap-2">
        <span className="pill pill-dark">Group Umrah</span>
        <span className={`pill ${soldOut ? "pill-bad" : "pill-soft"}`}>{soldOut ? "Sold out" : "Seats open"}</span>
        {p.duration_days ? <span className="pill pill-soft">{p.duration_days} days</span> : null}
      </div>
      <h2 className="mt-4 text-xl">{p.title}</h2>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {[["Departure", p.departure_date], ["Return", p.return_date]].map(([k, d]) => (
          <div key={k} className="rounded-xl border border-gold/50 bg-cream px-3 py-2">
            <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-gold-deep"><CalendarDays size={14} aria-hidden="true" />{k}</p>
            <p className="mt-0.5 text-sm font-semibold text-navy-deep">{d ? fmtDate(d) : "To be confirmed"}</p>
          </div>
        ))}
      </div>
      {items.length > 0 && (
        <div className="mt-4 overflow-hidden rounded-xl border border-mid/25">
          <p className="bg-navy px-3 py-2 text-center text-xs font-semibold uppercase tracking-wider text-white">Package includes</p>
          <ul className="divide-y divide-mid/15 text-sm text-navy-deep/85" aria-label="Included in the price">
            {items.map((t) => { const Icon = iconFor(t); return (
              <li key={t} className="flex items-center gap-3 px-3 py-2">
                <Icon size={16} className="shrink-0 text-navy" aria-hidden="true" />
                <span className="flex-1 font-medium">{t}</span>
                <Check size={16} className="shrink-0 text-gold" aria-hidden="true" />
              </li>
            ); })}
          </ul>
        </div>
      )}
      {p.seats_remaining != null && <p className="mt-3 flex gap-2 text-sm text-navy-deep/75"><Users size={16} className="mt-0.5 shrink-0 text-mid" aria-hidden="true" />{p.seats_remaining} {p.seats_remaining === 1 ? "seat" : "seats"} left</p>}
      {!soldOut && p.offer_deadline && <div className="mt-4"><Countdown deadline={p.offer_deadline} /></div>}
      <div className="mt-auto pt-6">
        <div className="rounded-xl bg-gold-light px-4 py-3 text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-gold-deep">Package price</p>
          <p className="price !text-3xl">{p.price_bdt ? `${taka(Number(p.price_bdt)).replace("৳ ", "৳")}/-` : "Price on request"}</p>
        </div>
        <a href={waLink(WHATSAPP, about)} target="_blank" rel="noopener noreferrer" className="btn btn-navy btn-block mt-4">{soldOut ? "Join the waiting list on WhatsApp" : "Book now on WhatsApp"}</a>
        <a href={`#/book?kind=umrah&about=${encodeURIComponent(about)}`} className="btn-text mt-3 justify-center">Or book a call</a>
      </div>
    </article>
  );
}
