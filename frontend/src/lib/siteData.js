// Hajj packages and hotels come from the Django database (managed in the admin panel).
// If the server cannot be reached, the built-in brochure copy (data.js, content/hotels.js) is shown instead,
// so the site never goes blank. An empty answer from the server is respected: it means staff removed everything.
import { useMemo } from "react";
import { PACKAGES as FALLBACK_PACKAGES, zoneFor } from "@/data";
import { HOTELS as FALLBACK_HOTELS } from "@/content/hotels";
import { useGet } from "@/lib/hooks";

const num = (v) => (v === null || v === undefined || v === "" ? null : Number(v));

// API row -> the shape every page already uses
export function normalizePackage(a, order) {
  const prices = Object.fromEntries(Object.entries(a.prices || {}).map(([k, v]) => [Number(k), Number(v)]).filter(([k, v]) => k > 0 && v > 0));
  const mk = [num(a.makkah_min_m), num(a.makkah_max_m)];
  const md = [num(a.madinah_min_m), num(a.madinah_max_m)];
  return {
    id: a.id, order, slug: a.slug, title: a.title, category: a.category, isExclusive: !!a.is_exclusive && a.category === "shifting", durationType: a.duration_type, travelPeriod: a.category === "shifting" ? a.travel_period : "",
    needsSecondStay: a.category === "shifting", status: a.status,
    days: a.duration_days || 0, flight: a.flight_window || "", aziziyah: a.aziziyah_nights || 0,
    mkHotels: a.makkah_hotels_text || "", mdHotels: a.madinah_hotels_text || "", summary: a.summary || "", stay: a.stay_details || "", prices,
    makkah: { min: mk[0], max: mk[1], zone: zoneFor(mk[1]) },
    madinah: { min: md[0], max: md[1], zone: zoneFor(md[1]) },
    secondStay: { hotels: a.second_stay_hotels_text || "", distanceM: num(a.second_stay_distance_m), method: a.second_stay_distance_method || "unverified", zone: zoneFor(num(a.second_stay_distance_m)) },
    transport: a.transport_details || "", baggage: a.baggage_rules || "", hajjDaysMove: a.hajj_days_move || "",
    tent: "standard",
    from: Math.min(...Object.values(prices)),
  };
}

// Only complete Hajj packages can be shown: a category, a long/short duration, a travel period (shifting only) and at least one price
const usable = (p) => p.slug && ["shifting", "non_shifting"].includes(p.category) && ["long", "short"].includes(p.durationType)
  && (p.category !== "shifting" || ["awal", "akhir"].includes(p.travelPeriod)) && Object.keys(p.prices).length > 0;

export function useHajjPackages() {
  const { data, loading, error } = useGet("/packages/?kind=hajj");
  return useMemo(() => {
    if (loading) return { packages: [], loading: true, error: false };
    if (error || !Array.isArray(data)) return { packages: FALLBACK_PACKAGES, loading: false, error: true };
    const packages = data.filter((a) => a.status === "open" || a.status === "sold_out").map(normalizePackage).filter(usable).map((p, i) => ({ ...p, order: i }));
    return { packages, loading: false, error: false };
  }, [data, loading, error]);
}

// The hotel record the pages use. `zone` (5-star category or Zone A or B) is always worked out from distanceM with the one zone table, never stored.
const hotelRecord = (h) => ({ ...h, distanceM: h.distanceM ?? null, method: h.method || "unverified", address: h.address || "", lastVerified: h.lastVerified || "", zone: zoneFor(h.distanceM ?? null), is5star: zoneFor(h.distanceM ?? null)?.code === "5star" });

export function useHotels() {
  const { data, loading, error } = useGet("/hotels/");
  return useMemo(() => {
    if (loading) return { hotels: [], loading: true, error: false };
    if (error || !Array.isArray(data)) return { hotels: FALLBACK_HOTELS.map(hotelRecord), loading: false, error: true };
    const hotels = data.map((h) => hotelRecord({
      id: h.slug, name: h.name, city: h.city, stars: h.stars, website: h.website || "", photos: h.photos || [], match: h.match_text || "",
      distanceM: num(h.distance_m), method: h.distance_method, lat: num(h.lat), lng: num(h.lng),
      address: h.address, lastVerified: h.last_verified,
    }));
    return { hotels, loading: false, error: false };
  }, [data, loading, error]);
}

/** Directory hotels that a package names in its hotel text for one city. Each one carries its zone and distance method. */
export function hotelsOf(pkg, hotels, city) {
  const text = (city === "Makkah" ? pkg.mkHotels : pkg.mdHotels).toLowerCase();
  return hotels.filter((h) => h.city === city && text.includes((h.match || h.name).toLowerCase()));
}
/** Directory hotels named in a shifting package's second-stay text (the hotel itself, so it keeps its own distance). */
export function secondStayHotels(pkg, hotels) {
  const text = (pkg.secondStay?.hotels || "").toLowerCase();
  return text ? hotels.filter((h) => text.includes((h.match || h.name).toLowerCase())) : [];
}
