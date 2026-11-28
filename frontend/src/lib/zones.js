// THE ONE zone table. Every page reads its zones from here, so the limits can be changed in this one place
// (and later moved to the admin panel, which only has to replace ZONE_TABLE).
//
// The limits below are PROPOSED by the agency and NOT yet confirmed:
//   0–100 m 5-star category · 101–300 m Zone A · over 300 m Zone B  (Zone C and Zone D were removed)
// How it works: each row holds the FARTHEST distance (metres) that still belongs to it. A row starts one metre after
// the row above, so zones can never overlap (the old table counted 300 m twice) and never leave a gap.
//   - Change a limit: edit `upTo`. The next row's start moves with it.
//   - Drop the 5-star band (open item: does it apply to both cities?): delete its row. Zone A then starts at 0 m.
//   - Same limits for Makkah and Madinah for now. Different limits per city would need one table per city.
// The last row has upTo: null (no upper limit).
export const ZONE_TABLE = [
  { code: "5star", name: "5-star category", badge: "5-star", upTo: 100, color: "#8A6D1F", meaning: "Right next to the mosque. The shortest walk." },
  { code: "A", name: "Zone A", badge: "Zone A", upTo: 300, color: "#0B2F55", meaning: "Front row; easy to return to the hotel between prayers." },
  { code: "B", name: "Zone B", badge: "Zone B", upTo: null, color: "#1A5FA0", meaning: "A walk or short ride from the mosque; plan extra time on prayer days." },
];

// Same rows with `from` and `to` worked out. Nearest zone first.
export const ZONES = ZONE_TABLE.map((z, i) => ({ ...z, from: i === 0 ? 0 : ZONE_TABLE[i - 1].upTo + 1, to: z.upTo }));
export const ZONE_RANK = Object.fromEntries(ZONES.map((z, i) => [z.code, i])); // 0 = nearest

/** The zone row for a distance in metres, or null when the distance is not known. */
export const zoneFor = (m) => (m == null || Number.isNaN(Number(m)) || m < 0 ? null : ZONES.find((z) => z.to == null || m <= z.to) || null);
export const isFiveStar = (zone) => zone?.code === "5star";
export const zoneRange = (z) => (z.to == null ? `over ${(z.from - 1).toLocaleString()} m` : `${z.from.toLocaleString()}–${z.to.toLocaleString()} m`);
/** "5-star category" or "Zone B": how a hotel at this distance is classified. */
export const classify = (m) => zoneFor(m)?.name ?? null;

export const WALK_SPEEDS = { normal: { label: "Normal adult pace", mpm: 75 }, slow: { label: "Slow pace (elderly)", mpm: 45 } };
export const walkLabel = (z, mpm) => {
  const lo = z.from ? Math.ceil(z.from / mpm) : 0;
  if (z.to == null) return `${lo} min +`;
  const hi = Math.ceil(z.to / mpm);
  return lo ? `${lo}–${hi} min` : `up to ${hi} min`;
};
/** Walking-time estimate for one distance. An estimate, never a guarantee (crowds, heat and prayer times add to it). */
export const walkEstimate = (m) => (m == null ? null : `about ${Math.ceil(m / WALK_SPEEDS.normal.mpm)} min at a normal pace, about ${Math.ceil(m / WALK_SPEEDS.slow.mpm)} min at a slow pace`);
