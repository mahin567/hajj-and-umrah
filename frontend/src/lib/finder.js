// Find Your Hajj: the matching rules. Pure functions, no I/O.
//
// The question tree (from the agency's sketch):
//   Shifting     -> Awal or Akhir Fatra -> Long or Short -> Exclusive  (a fixed package, always long, no zone questions)
//                                                         -> Zone based (5-star / Zone A-B questions)
//   Non-shifting -> Long or Short       -> Zone based
//
// An answer set ("selection") looks like this. Every key is optional: a skipped question just means "no preference".
//   category   "shifting" | "non_shifting"
//   period     "awal" | "akhir"                      (Shifting only)
//   style      "exclusive" | "zone"                  (Shifting only; Non-shifting is always zone based)
//   duration   "long" | "short"                      (Shifting and Non-shifting)
//   makkah5, madinah5   true = wants a 5-star-category hotel in that city (0-100 m, see lib/zones.js)
//   makkah, madinah     "A" | "B"                         wanted zone when that city is not 5-star
//   room       people per room                       (only changes the price row, never the hotel)
//   vip, bus   upgrades
import { UPGRADES } from "@/data";
import { ZONE_RANK } from "@/lib/zones";

// How much each answer counts toward the "nearest package" percentage when nothing matches everything.
export const WEIGHTS = { category: 25, period: 15, style: 15, duration: 20, makkah: 25, madinah: 20 };
export const SETTINGS = { alternatives: 2 };

const CATEGORY_NAME = { shifting: "Shifting", non_shifting: "Non-shifting" };
export const wantedZone = (sel, city) => (sel[`${city}5`] ? "5star" : sel[city] || null);
/** Hotel zones are only asked for Zone based packages. An Exclusive package is a fixed package, so it has no zone questions. */
export const asksZones = (sel) => sel.style !== "exclusive";

// A hotel at the requested distance, or CLOSER, is a full match. One zone further away is a partial match. Anything else is a miss.
function zoneLine(want, zone) {
  if (!zone) return { kind: "no", pts: 0, gap: null };
  const gap = ZONE_RANK[want] - ZONE_RANK[zone.code]; // > 0 = closer than asked
  return gap >= 0 ? { kind: "ok", pts: 1, gap } : gap === -1 ? { kind: "close", pts: 0.5, gap } : { kind: "no", pts: 0, gap };
}
const yes = (ok) => (ok ? { kind: "ok", pts: 1 } : { kind: "no", pts: 0 });

/** How well one package fits the answers. `matched` is true only when every answer is met. */
export function evaluate(pkg, sel) {
  const lines = [];
  let earned = 0, available = 0, closer = 0;
  const add = (q, label, wanted, r, note) => { lines.push({ q, label, wanted, note, ...r }); available += WEIGHTS[q]; earned += WEIGHTS[q] * r.pts; };
  if (sel.category) add("category", "Package type", CATEGORY_NAME[sel.category], yes(pkg.category === sel.category));
  // Awal / Akhir Fatra and Exclusive-or-Zone-based only exist on Shifting packages
  if (sel.category === "shifting" && sel.period) add("period", "Travel period", sel.period === "awal" ? "Awal Fatra" : "Akhir Fatra", yes(pkg.travelPeriod === sel.period));
  if (sel.style) add("style", "Exclusive or zone based", sel.style === "exclusive" ? "Exclusive" : "Zone based", yes(sel.style === "exclusive" ? pkg.isExclusive : !pkg.isExclusive));
  // Long or Short is asked for every package type
  if (sel.duration) add("duration", "Long or short", sel.duration === "long" ? "Long package" : "Short package", yes(pkg.durationType === sel.duration));
  if (asksZones(sel)) for (const city of ["makkah", "madinah"]) {
    const want = wantedZone(sel, city);
    if (!want) continue;
    const d = pkg[city];
    const r = zoneLine(want, d.zone);
    if (r.gap > 0) closer += r.gap;
    add(city, city === "makkah" ? "Makkah hotel" : "Madinah hotel", want === "5star" ? "5-star category" : `Zone ${want} or closer`, r,
      d.zone ? `${d.zone.name}${d.max != null ? `, up to ${d.max} m` : ""}` : city === "makkah" ? "No separate Makkah hotel" : "No Madinah hotel");
  }
  return { pkg, lines, closer, matched: lines.every((l) => l.kind === "ok"), percent: available ? Math.round((earned / available) * 100) : 100 };
}

/**
 * All open packages, best first.
 * 1. Packages that match every answer, closest match first (the exact zone asked for, then closer ones), then cheapest.
 * 2. If nothing matches, the rest ordered by how many answers they still meet, so the first one is the NEAREST package.
 */
export function rank(packages, sel) {
  return packages
    .filter((p) => p.status !== "sold_out")
    .map((p) => evaluate(p, sel))
    .sort((a, b) => (b.matched - a.matched)
      || (a.matched ? a.closer - b.closer || a.pkg.from - b.pkg.from : b.percent - a.percent || a.pkg.from - b.pkg.from)
      || a.pkg.order - b.pkg.order);
}

/** People per room: asking for fewer than the package offers is met by the next size down (more comfortable); otherwise the nearest size offered. */
export function pickRoom(pkg, want) {
  const occ = Object.keys(pkg.prices).map(Number).sort((a, b) => a - b);
  if (!want) return { occ: occ.includes(4) ? 4 : occ[occ.length - 1], exact: true };
  const atMost = occ.filter((o) => o <= want).pop();
  return atMost != null ? { occ: atMost, exact: true } : { occ: occ[0], exact: false };
}

/**
 * The estimate: the package's price for the chosen room size, plus upgrades.
 * The hotel choice does NOT change the price. Each package has its own price list (open item: confirm with the agency).
 */
export function estimate(pkg, sel) {
  const room = pickRoom(pkg, sel.room ? Number(sel.room) : null);
  const upgrades = [];
  if (sel.vip) upgrades.push(UPGRADES.vipTent);
  if (sel.bus && pkg.category === "shifting") upgrades.push(UPGRADES.bus);
  const base = pkg.prices[room.occ];
  return { roomOcc: room.occ, roomExact: room.exact, base, upgrades, total: base + upgrades.reduce((s, u) => s + u.price, 0) };
}

const uniq = (arr) => [...new Set(arr)];

/** The open packages that fit the package-type answers so far (type, period, style, long/short). */
export const narrow = (packages, sel) => packages.filter((p) => p.status !== "sold_out"
  && (!sel.category || p.category === sel.category)
  && (!(sel.category === "shifting" && sel.period) || p.travelPeriod === sel.period)
  && (!sel.style || (sel.style === "exclusive" ? p.isExclusive : !p.isExclusive))
  && (!sel.duration || p.durationType === sel.duration));

/** Only offer answers that at least one open package can honour. */
export function options(packages, sel = {}) {
  const open = packages.filter((p) => p.status !== "sold_out");
  const bySoFar = narrow(open, sel);
  // Zone choice: the zones (A and B) that at least one package really has. The 5-star band is its own question, asked before.
  const zones = (city) => uniq(bySoFar.map((p) => p[city].zone?.code).filter((c) => c && c !== "5star")).sort((a, b) => ZONE_RANK[a] - ZONE_RANK[b]);
  return {
    category: uniq(open.map((p) => p.category)),
    period: uniq(narrow(open, { category: "shifting" }).map((p) => p.travelPeriod)),
    style: uniq(narrow(open, { category: sel.category, period: sel.period, duration: sel.duration }).map((p) => (p.isExclusive ? "exclusive" : "zone"))),
    duration: uniq(narrow(open, { category: sel.category, period: sel.period }).map((p) => p.durationType)),
    makkah: zones("makkah"),
    madinah: zones("madinah"),
    has5: { makkah: bySoFar.some((p) => p.makkah.zone?.code === "5star"), madinah: bySoFar.some((p) => p.madinah.zone?.code === "5star") },
  };
}

/** The answers as plain lines. Sent with the enquiry so staff can see how the estimate was produced. */
export function describe(sel, pkg, est, matched, extra = []) {
  const out = [];
  out.push(`Package type: ${CATEGORY_NAME[sel.category] || "no preference"}`);
  if (sel.category === "shifting") out.push(`Travel period: ${sel.period ? (sel.period === "awal" ? "Awal Fatra" : "Akhir Fatra") : "no preference"}`);
  if (sel.category) out.push(`Long or short: ${sel.duration ? (sel.duration === "long" ? "Long" : "Short") : "no preference"}`);
  if (sel.category) out.push(`Exclusive or zone based: ${sel.style === "exclusive" ? "Exclusive" : sel.style === "zone" ? "Zone based" : "no preference"}`);
  if (asksZones(sel)) for (const [city, name] of [["makkah", "Makkah"], ["madinah", "Madinah"]]) {
    const w = wantedZone(sel, city);
    out.push(`${name} hotel wanted: ${w === "5star" ? "5-star category (0-100 m)" : w ? `Zone ${w} or closer` : "no preference"}`);
  }
  out.push(...extra);
  out.push(`Package chosen: ${pkg.title}${matched ? "" : " (nearest package, not an exact match)"}`);
  out.push(`Room: ${est.roomOcc} per room${est.roomExact ? "" : " (nearest size offered)"}`);
  out.push(`Upgrades: ${est.upgrades.length ? est.upgrades.map((u) => u.name).join(", ") : "none"}`);
  out.push(`Estimated price per person: BDT ${Math.round(est.total).toLocaleString("en-IN")} (estimate, not confirmed)`);
  return out;
}
