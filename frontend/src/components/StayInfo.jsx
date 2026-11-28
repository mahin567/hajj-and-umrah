import { ZoneBadge } from "@/Layout";
import { DIST_METHOD, distanceText, PERIOD_LABEL } from "@/lib/utils";
import { secondStayHotels } from "@/lib/siteData";
import { walkEstimate } from "@/lib/zones";

const TBC = "To be confirmed in your written quotation.";

/** One hotel from the directory: name, classification (5-star category or Zone A or B), distance and how it was measured. */
export function HotelLine({ h, walk = false }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3">
      <span className="font-medium text-navy-deep">{h.name}</span>
      <span className="faint">
        {h.zone ? `${h.zone.name} · ` : "Classification pending · "}
        {h.distanceM != null ? `${h.distanceM} m (${DIST_METHOD[h.method] || DIST_METHOD.unverified})` : "distance being measured"}
      </span>
      {walk && h.distanceM != null && <span className="faint basis-full">Walk: {walkEstimate(h.distanceM)}</span>}
    </li>
  );
}
export const WalkNote = () => <p className="faint mt-2">Walking times are estimates, never guarantees. Crowds, heat and prayer times add to them.</p>;

const Row = ({ label, children }) => <div><dt className="text-navy-deep/70">{label}</dt><dd className="mt-0.5 font-medium text-navy-deep">{children}</dd></div>;
const lines = (t) => (t || "").split("\n").map((x) => x.trim()).filter(Boolean);

/** Whether a hotel move is needed on the Hajj days. It says "no move" ONLY when the package data says so. */
export function hajjMoveText(p) {
  if (p.hajjDaysMove === "no") return "No hotel move is needed on the Hajj days.";
  if (p.hajjDaysMove === "yes") return "A hotel move is needed on the Hajj days. See the stay plan for dates.";
  return "Whether you move hotel on the Hajj days is not stated for this package yet. We confirm it in your written quotation.";
}

/** Shifting package: travel period, the order of stays with dates, first and second hotel (zone + distance each), transport between stays, baggage. */
export function ShiftingStays({ p, hotels = [] }) {
  const plan = lines(p.stay);
  const second = p.secondStay || {};
  const secondDir = secondStayHotels(p, hotels);
  return (
    <div className="panel">
      <h3 className="text-lg">Shifting package: your stays</h3>
      <dl className="mt-3 grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
        <Row label="Travel period">{PERIOD_LABEL[p.travelPeriod] || "To be confirmed"}{p.flight ? `, flights ${p.flight}` : ""}</Row>
        <Row label="Total days">{p.days || "To be confirmed"}</Row>
        <div className="sm:col-span-2">
          <dt className="text-navy-deep/70">Order of stays, with dates</dt>
          <dd className="mt-1">{plan.length ? <ol className="list-decimal space-y-1 pl-5 font-medium text-navy-deep">{plan.map((l) => <li key={l}>{l}</li>)}</ol> : <span className="font-medium text-navy-deep">{TBC}</span>}</dd>
        </div>
        <div>
          <dt className="text-navy-deep/70">Makkah hotel</dt>
          <dd className="mt-1 font-medium text-navy-deep">
            {p.makkah.zone ? <><span className="mr-2 inline-block"><ZoneBadge zone={p.makkah.zone} /></span>{distanceText(p.makkah.min, p.makkah.max)} from the Haram{p.mkHotels ? `. ${p.mkHotels}` : ""}</> : "No separate hotel before the Hajj days."}
          </dd>
        </div>
        <div>
          <dt className="text-navy-deep/70">Second stay hotel</dt>
          <dd className="mt-1 font-medium text-navy-deep">
            {second.hotels || second.distanceM != null ? <>
              {second.zone && <span className="mr-2 inline-block"><ZoneBadge zone={second.zone} /></span>}
              {second.distanceM != null ? `${second.distanceM} m (${DIST_METHOD[second.method] || DIST_METHOD.unverified})` : "Distance being measured"}
              {second.hotels ? `. ${second.hotels}` : ""}
            </> : "Hotel and distance are being confirmed. Your written quotation names it."}
          </dd>
          {secondDir.length > 0 && <ul className="mt-2 space-y-1 text-sm">{secondDir.map((h) => <HotelLine key={h.id} h={h} />)}</ul>}
        </div>
        <Row label="Transport between stays">{p.transport || TBC}</Row>
        <Row label="Baggage rules">{p.baggage || TBC}</Row>
      </dl>
      {second.distanceM != null && <p className="faint mt-3">{walkEstimate(second.distanceM)}. An estimate, not a guarantee.</p>}
    </div>
  );
}

/** Non-shifting package: one stay. States the single hotel, the dates, the transport and whether a move is needed on the Hajj days. */
export function SingleStay({ p, hotels = [] }) {
  return (
    <div className="panel">
      <h3 className="text-lg">Non-shifting package: one stay</h3>
      <p className="muted mt-2 text-sm">You stay in one hotel in Makkah for the whole programme. There is no second accommodation to choose.</p>
      <dl className="mt-3 grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
        <Row label="Your hotel in Makkah">{p.makkah.zone ? <><span className="mr-2 inline-block"><ZoneBadge zone={p.makkah.zone} /></span>{p.mkHotels || "Hotel named in your quotation"}</> : (p.mkHotels || TBC)}</Row>
        <Row label="Dates">{p.days ? `${p.days} days` : "Days to be confirmed"}{p.flight ? `, ${p.flight}` : ""}</Row>
        <Row label="Transport">{p.transport || TBC}</Row>
        <Row label="Moving on the Hajj days">{hajjMoveText(p)}</Row>
      </dl>
      {hotels.length > 0 && <p className="faint mt-3">Each hotel below shows how its distance was measured.</p>}
    </div>
  );
}
