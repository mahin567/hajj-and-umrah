import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs) => twMerge(clsx(inputs));

// Bangladeshi digit grouping: 8,95,000
export const taka = (n) => (n == null ? "Price on request" : `৳ ${Math.round(n).toLocaleString("en-IN")}`);

// Only allow real https links from config/API data (blocks javascript: and other schemes)
export const safeHttps = (u) => {
  try { const x = new URL(u); return x.protocol === "https:" ? x.href : ""; } catch { return ""; }
};
export const waLink = (base, text) => `${base}?text=${encodeURIComponent(text)}`;

// Labels used by every package card, so they read the same on every page.
// category: shifting | non_shifting. A Shifting package has an Awal or Akhir Fatra travel period and is either Exclusive or Zone based.
// A Non-shifting package is long or short and always Zone based.
export const CATEGORY_LABEL = { shifting: "Shifting", non_shifting: "Non-shifting" };
export const DURATION_LABEL = { long: "Long", short: "Short" };
export const PERIOD_LABEL = { awal: "Awal Fatra", akhir: "Akhir Fatra" };
/** "Shifting", "Shifting · Exclusive" or "Non-shifting". */
export const categoryName = (p) => `${CATEGORY_LABEL[p.category] || ""}${p.isExclusive ? " · Exclusive" : ""}`;
/** "Long package", or "Long package · Awal Fatra" for a shifting package. The Awal/Akhir badge is never shown on a non-shifting package. */
export const periodName = (p) => `${DURATION_LABEL[p.durationType] || "Package"}${p.durationType ? " package" : ""}${p.category === "shifting" && p.travelPeriod ? ` · ${PERIOD_LABEL[p.travelPeriod]}` : ""}`;
/** One way to write a distance range, used by every card and page: "up to 100 m" or "300–600 m". */
export const distanceText = (min, max) => (max == null ? "" : min ? `${min}–${max} m` : `up to ${max} m`);
/** A short line for any Hajj package row (API or website shape): "Shifting · Exclusive · Awal Fatra · Long". */
export const hajjTypeLine = (p) => [
  CATEGORY_LABEL[p.category], p.isExclusive ?? p.is_exclusive ? "Exclusive" : "",
  p.category === "shifting" ? PERIOD_LABEL[p.travelPeriod ?? p.travel_period] : "", DURATION_LABEL[p.durationType ?? p.duration_type],
].filter(Boolean).join(" · ");
export const DIST_METHOD = { walking: "walking route", straight: "straight line", unverified: "approx., route not verified" };
export const fmtDate = (d, month = "long") => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month, year: "numeric", timeZone: "UTC" }) : "Date to be confirmed");
