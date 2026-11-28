// Hajj 1448 / 2027 packages, transcribed from the agency brochure (same figures as the Django seed in test_hajj).
// Not on the brochure, so flagged: travel period (inferred from the flight window) and seat counts (none shown).
import { taka } from "@/lib/utils";
const L = 100000; // one lakh
const P = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v * L)]));

// Zones (5-star category and Zone A and B) live in ONE table: src/lib/zones.js
export { ZONES, ZONE_TABLE, ZONE_RANK, zoneFor, zoneRange, classify, isFiveStar, WALK_SPEEDS, walkLabel, walkEstimate } from "@/lib/zones";
import { ZONES, zoneFor, zoneRange } from "@/lib/zones";

export const UPGRADES = {
  vipTent: { name: "VIP Mina tent", price: 3.5 * L },
  bus: { name: "Dedicated bus for the five days of Hajj", price: 32000 },
};

export const ROOM_LABEL = { 5: "5 per room", 4: "4 per room", 3: "3 per room", 2: "2 per room" };

// Listed in the same order as the brochure (shifting packages first, then non-shifting). The site sorts by this order.
// [slug, title, category, durationType, travelPeriod, days, flight, makkah[min,max], madinah[min,max], aziziyah, makkahHotels, madinahHotels, prices, summary]
// Package tree: Shifting -> Awal or Akhir Fatra -> Exclusive or Zone based (with a second stay)
//               Non-shifting -> Long or Short -> Zone based (one stay, no period)
// The row says "exclusive" for the Exclusive package; it is stored as a Shifting package with isExclusive = true.
const RAW = [
  ["short-17-day-2027", "17-Day Short Hajj Package 2027", "shifting", "short", "akhir", 17, "1/2 – 16/17 Dhul Hijjah", [0, 100], [0, 250], 10, "Elaf Kinda / Makkah Tower / Safa Tower or equivalent", "Al Aqeeq / Mövenpick / Pullman or equivalent", P({ 4: 9.7, 3: 13.1, 2: 14.7 }), "For pilgrims who cannot be away for six weeks. 5–7 nights in Makkah before Hajj."],
  ["short-14-day-2027", "14-Day Short Hajj Package 2027", "shifting", "short", "akhir", 14, "3/4 – 16/17 Dhul Hijjah", [null, null], [0, 250], 10, "", "Al Aqeeq / Mövenpick / Pullman or equivalent", P({ 4: 8.4, 3: 10.6, 2: 11.7 }), "Our shortest Hajj. You go straight to Aziziyah on arrival, with no separate Makkah hotel before the Hajj days, and stay in Madinah afterwards."],
  ["exclusive-hajj-2027", "Exclusive Hajj Package 2027", "exclusive", "long", "awal", 40, "1/7 Dhul Qadah – 15/19 Dhul Hijjah", [0, 100], [0, 150], 11, "Elaf Kinda / Makkah Tower / Safa Tower or equivalent", "Al Aqeeq / Mövenpick / Pullman or equivalent", P({ 4: 10.9, 3: 14.9, 2: 16.9 }), "The closest we go to the Haram, with 18–20 nights in Makkah before Hajj."],
  ["luxury-hajj-2027", "Luxury Hajj Package 2027", "shifting", "long", "awal", 40, "1/7 Dhul Qadah – 15/19 Dhul Hijjah", [0, 300], [0, 300], 11, "Elaf Kinda / Makkah Tower / Safa Tower or equivalent", "Abraj Taba / Grand Plaza Madinah or equivalent", P({ 4: 8.95, 3: 12.15, 2: 13.95 }), "Five-star hotels within 300 m of both Harams."],
  ["standard-hajj-2027", "Standard Hajj Package 2027", "shifting", "long", "awal", 40, "1/7 Dhul Qadah – 15/19 Dhul Hijjah", [300, 600], [0, 300], 11, "Sunud Ajyad / Emaar Andalus or equivalent", "Madinah Star / Kayan Al Masi or equivalent", P({ 4: 7.45, 3: 9.95, 2: 11.15 }), "A comfortable walk to the Haram at a moderate price."],
  ["economy-hajj-2027", "Economy Hajj Package 2027", "shifting", "long", "awal", 40, "1/7 Dhul Qadah – 15/19 Dhul Hijjah", [650, 850], [0, 300], 11, "Masar Al Ais / Emaar Dahir or equivalent", "Arjuan Sada / Karam Silver or equivalent", P({ 4: 6.4, 3: 8.1, 2: 8.9 }), "Our most affordable Hajj. The Makkah hotel is a longer walk, so a shuttle is used."],
  ["short-nonshifting-a-2027", "Short Non-Shifting Hajj 2027 — Package A", "non_shifting", "short", "", 21, "20/22 days", [0, 300], [0, 150], 0, "Within 300 m of the Haram", "Within 150 m of Masjid an-Nabawi", P({ 5: 8.2, 4: 8.2, 3: 9.5, 2: 10.1 }), "One hotel in Makkah for the whole stay: you unpack once."],
  ["short-nonshifting-b-2027", "Short Non-Shifting Hajj 2027 — Package B", "non_shifting", "short", "", 21, "20/22 days", [0, 700], [0, 200], 0, "Within 700 m of the Haram", "Within 200 m of Masjid an-Nabawi", P({ 5: 7.0, 4: 7.0, 3: 7.5, 2: 7.7 }), "No change of hotel, at a lower price than Package A."],
  ["long-nonshifting-a-2027", "Long Non-Shifting Hajj 2027 — Package A", "non_shifting", "long", "", 35, "30/40 days", [0, 300], [0, 150], 0, "Within 300 m of the Haram", "Within 150 m of Masjid an-Nabawi", P({ 5: 8.7, 4: 8.7, 3: 10.0, 2: 10.6 }), "The full season without changing hotel."],
  ["long-nonshifting-b-2027", "Long Non-Shifting Hajj 2027 — Package B", "non_shifting", "long", "", 35, "30/40 days", [0, 700], [0, 200], 0, "Within 700 m of the Haram", "Within 200 m of Masjid an-Nabawi", P({ 5: 7.5, 4: 7.5, 3: 8.0, 2: 8.2 }), "The full season without changing hotel, at a lower price."],
];

export const PACKAGES = RAW.map(([slug, title, category, durationType, travelPeriod, days, flight, mk, md, aziziyah, mkHotels, mdHotels, prices, summary], order) => ({
  order, slug, title, category: category === "exclusive" ? "shifting" : category, isExclusive: category === "exclusive", durationType, travelPeriod, needsSecondStay: category !== "non_shifting", days, flight, aziziyah, mkHotels, mdHotels, prices, summary,
  // Not in the brochure, so empty (the pages then say "to be confirmed"). Nothing is guessed.
  secondStay: { hotels: "", distanceM: null, method: "unverified", zone: null }, transport: "", baggage: "", hajjDaysMove: "",
  makkah: { min: mk[0], max: mk[1], zone: zoneFor(mk[1]) },
  madinah: { min: md[0], max: md[1], zone: zoneFor(md[1]) },
  tent: "standard", // Mina–Arafah tent (D category) is included; VIP is a priced upgrade
  from: Math.min(...Object.values(prices)),
}));

export const INCLUDED = [
  "Air ticket (direct flight)", "Hajj visa and health insurance", "Three Bangladeshi meals a day", "Full transport",
  "Makkah and Madinah city tour (Ziyarah)", "Experienced Muallim and guide", "Mina–Arafah tent (D category), meals and transport", "Qurbani (Hady)",
];
export const EXCLUDED = [
  "Return ticket, to be booked at your own cost", `${UPGRADES.bus.name} (${taka(UPGRADES.bus.price)} extra)`,
  `${UPGRADES.vipTent.name} (${taka(UPGRADES.vipTent.price)} extra)`, "Personal expenses, extra baggage and shopping",
];

/* ---------- Umrah estimator price list (indicative; replace with the agency's real figures) ---------- */
// Percentages and rounding used until staff change them. These are rates, not prices.
export const EST_RATE_DEFAULTS = { serviceChargePct: 6, contingencyPct: 7, childDiscountPct: 25, infantPct: 10, rounding: 500 };
const RATE_KEYS = { serviceChargePct: "pct.service", contingencyPct: "pct.contingency", childDiscountPct: "pct.child", infantPct: "pct.infant", rounding: "rounding" };
export const RATE_FIELDS = [
  ["pct.service", "Service charge (%)", "Added on top of the subtotal", EST_RATE_DEFAULTS.serviceChargePct],
  ["pct.contingency", "Price-change buffer (%)", "Covers exchange-rate and hotel price changes", EST_RATE_DEFAULTS.contingencyPct],
  ["pct.child", "Child discount (%)", "Off per-person items, ages 2 to 11", EST_RATE_DEFAULTS.childDiscountPct],
  ["pct.infant", "Infant charge (% of adult price)", "Under 2 years", EST_RATE_DEFAULTS.infantPct],
  ["rounding", "Round the total up to the nearest (৳)", "e.g. 500", EST_RATE_DEFAULTS.rounding],
];

/* Hotels are chosen by ZONE (distance from the mosque), not by star rating. Price keys: mk.five, mk.za, mk.zb, md.five, md.za, md.zb. */
const hotelZoneOptions = (mosque) => ZONES.map((z) => (z.code === "5star"
  ? ["five", `${z.name}, ${zoneRange(z)}`, `Right next to the ${mosque}`, 0]
  : [`z${z.code.toLowerCase()}`, `${z.name}, ${zoneRange(z)}`, z.meaning, 0]));

export const EST = {
  // Every price is 0 here on purpose. The real prices are set by staff in the admin panel (Umrah pricing) and applied by withPrices().
  ...EST_RATE_DEFAULTS,
  choices: [
    { id: "air", group: "Getting there", label: "Return airfare", unit: "person", options: [
      ["eco_stop", "Economy, one stop", "Via Dubai, Doha or Muscat", 0], ["eco_direct", "Economy, direct", "Dhaka–Jeddah non-stop", 0],
      ["premium", "Premium economy", "Extra legroom", 0], ["business", "Business class", "Lie-flat seat, lounge access", 0]], def: "eco_stop" },
    { id: "mk", group: "Where you stay", label: "Makkah hotel", unit: "room-night", nights: "mk", options: hotelZoneOptions("Haram"), def: "zb" },
    { id: "md", group: "Where you stay", label: "Madinah hotel", unit: "room-night", nights: "md", options: hotelZoneOptions("Masjid an-Nabawi"), def: "zb" },
    { id: "meals", group: "Food", label: "Meal plan", unit: "person-night", nights: "all", options: [
      ["none", "No meals", "Eat out at your own cost", 0], ["full", "All three meals", "Bangladeshi menu, packed lunch on rite days", 0]], def: "full" },
    { id: "guide", group: "Documents & guidance", label: "Muallim & group guidance", unit: "person", options: [
      ["group", "Shared group muallim", "One guide for the kafela", 0], ["dedicated", "Dedicated Bangla-speaking guide", "Stays with your family throughout", 0],
      ["premium", "Premium guidance", "Senior guide and priority support throughout", 0]], def: "group" },
  ],
  fixed: [
    { id: "govt", group: "Documents & guidance", label: "Umrah visa & Saudi levies", unit: "person", price: 0 },
    { id: "visa", group: "Documents & guidance", label: "Visa processing & travel insurance", unit: "person", price: 0 },
  ],
  // Add-ons are information requests only: nothing is priced or counted. Visitors tick what they want to know about.
  toggles: [
    { id: "laundry", label: "Laundry service" }, { id: "sim", label: "Saudi SIM with data" },
    { id: "zamzam", label: "Zamzam delivered to your home" }, { id: "wheelchair", label: "Wheelchair assistance" },
    { id: "bag", label: "Extra luggage" },
  ],
};


/* Additional tours (Taif city tour, Jeddah city tour, ...): a list staff edit in the admin panel (Umrah pricing), priced per person.
   These are the ones shown until the list loads or if it cannot be loaded. */
export const DEFAULT_TOURS = [
  { id: "taif", name: "Taif city tour", note: "", price: 0 },
  { id: "jeddah", name: "Jeddah city tour", note: "", price: 0 },
  { id: "badr", name: "Badr city tour", note: "", price: 0 },
];

/* Transport inside Saudi Arabia: priced per vehicle and per trip, in taka, in the admin panel.
   `seats` is the most people one vehicle takes; `tr.<route>.<vehicle>` is the price key. */
export const TRANSPORT = {
  vehicles: [
    { id: "car", name: "Car", model: "Sedan, 2 passengers", seats: 2, icon: "car" },
    { id: "sub", name: "SUV", model: "Suburban-type, up to 3", seats: 3, icon: "car" },
    { id: "h1", name: "H1 van", model: "Family van, 4 to 6", seats: 6, icon: "van" },
    { id: "gmc", name: "GMC", model: "Large SUV, 4 to 6", seats: 6, icon: "car" },
    { id: "hiace", name: "Hiace", model: "Mini bus, 6 to 9", seats: 9, icon: "van" },
    { id: "coaster", name: "Coaster", model: "Mid-size bus, 15 to 18", seats: 18, icon: "bus" },
    { id: "bus", name: "Bus", model: "Large bus, 15 to 45", seats: 45, icon: "bus" },
    // Haramain high-speed (bullet) train: Makkah and Madinah only, one ticket per person (seats: 1 makes the "vehicles" count equal the travellers).
    { id: "train", name: "Bullet train", model: "Haramain high-speed train, price per person", seats: 1, icon: "train", unit: "ticket", onlyRoutes: ["mak_to_med", "med_to_mak"] },
  ],
  routes: [
    { id: "jed_mak", label: "Jeddah airport ↔ Makkah hotel", sub: "One trip, to or from", def: 1 },
    { id: "mak_med", label: "Makkah ↔ Madinah", sub: "One trip, to or from", def: 1 },
    { id: "mak_to_med", label: "Makkah → Madinah (bullet train)", sub: "One trip, per person", def: 0, trainOnly: true },
    { id: "med_to_mak", label: "Madinah → Makkah (bullet train)", sub: "One trip, per person", def: 0, trainOnly: true },
    { id: "med_apt_htl", label: "Madinah airport ↔ Madinah hotel", sub: "One trip, to or from", def: 1 },
  ],
  maxTrips: 6,
};
/** The routes a vehicle can do: the bullet train only runs Makkah ↔ Madinah, and its routes are for the train only. */
export const routesFor = (v) => TRANSPORT.routes.filter((r) => (v.onlyRoutes ? v.onlyRoutes.includes(r.id) : !r.trainOnly));
export const trKey = (route, vehicle) => `tr.${route}.${vehicle}`;

/** Price keys the admin panel and the API use: "air.eco_stop", "fixed.govt", "toggle.sim", "qty.bag". */
export const choiceKey = (choiceId, optionId) => `${choiceId}.${optionId}`;

/** Copy of EST with staff-set prices applied. `values` is the API's { key: number } map; a missing key stays 0. */
export function withPrices(values, tours) {
  const v = values || {};
  const n = (k, d = 0) => (Number.isFinite(Number(v[k])) && v[k] !== "" && v[k] != null ? Number(v[k]) : d);
  const rates = Object.fromEntries(Object.entries(RATE_KEYS).map(([f, k]) => [f, n(k, EST_RATE_DEFAULTS[f])]));
  return {
    ...EST, ...rates,
    tours: (Array.isArray(tours) ? tours : DEFAULT_TOURS).map((t) => ({ id: String(t.id), name: t.name, note: t.note || "", price: Number(t.price) || 0 })),
    choices: EST.choices.map((c) => ({ ...c, options: c.options.map(([id, l, sub]) => [id, l, sub, n(choiceKey(c.id, id))]) })),
    fixed: EST.fixed.map((f) => ({ ...f, price: n(`fixed.${f.id}`) })),
    // taka price of one trip in one vehicle: trip[route][vehicle]; 0 = not set
    trip: Object.fromEntries(TRANSPORT.routes.map((r) => [r.id, Object.fromEntries(TRANSPORT.vehicles.map((x) => [x.id, n(trKey(r.id, x.id))]))])),
  };
}
