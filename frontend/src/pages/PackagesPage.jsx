import { useMemo, useState } from "react";
import { useHajjPackages } from "@/lib/siteData";
import { PageTitle, Empty } from "@/Layout";
import { PackageCard } from "@/components/PackageCard";
import { DepartureCard } from "@/components/DepartureCard";
import { useGet } from "@/lib/hooks";
import { Chip, FilterBar, FilterGroup, SortSelect, ResultCount, Skeleton } from "@/components/ui/kit";

const SORTS = { brochure: (a, b) => a.order - b.order, price: null, days: (a, b) => b.days - a.days || a.order - b.order };

function Hajj() {
  const { packages: PACKAGES, loading } = useHajjPackages();
  const [type, setType] = useState("all");
  const [length, setLength] = useState("all");   // Long / Short: asked for Non-shifting
  const [period, setPeriod] = useState("all");   // Awal / Akhir Fatra: Shifting only
  const [style, setStyle] = useState("all");     // Exclusive / Zone based: Shifting only
  const [occ, setOcc] = useState(null);
  const [sort, setSort] = useState("brochure"); // same order as the brochure by default
  const list = useMemo(() => {
    const r = PACKAGES.filter((p) => (type === "all" || p.category === type) && (type !== "non_shifting" || length === "all" || p.durationType === length) && (type !== "shifting" || period === "all" || p.travelPeriod === period) && (type !== "shifting" || style === "all" || (style === "exclusive") === p.isExclusive) && (!occ || p.prices[occ]));
    const cmp = sort === "price" ? (a, b) => (occ ? a.prices[occ] - b.prices[occ] : a.from - b.from) || a.order - b.order : SORTS[sort];
    return [...r].sort(cmp);
  }, [PACKAGES, type, length, period, style, occ, sort]);
  return (
    <>
      <FilterBar>
        <FilterGroup label="Type">{[["all", "All"], ["shifting", "Shifting"], ["non_shifting", "Non-shifting"]].map(([v, l]) => <Chip key={v} on={type === v} onClick={() => { setType(v); setLength("all"); setPeriod("all"); setStyle("all"); }}>{l}</Chip>)}</FilterGroup>
        {type === "shifting" && <FilterGroup label="Travel period">{[["all", "All"], ["awal", "Awal Fatra"], ["akhir", "Akhir Fatra"]].map(([v, l]) => <Chip key={v} on={period === v} onClick={() => setPeriod(v)}>{l}</Chip>)}</FilterGroup>}
        {type === "shifting" && <FilterGroup label="Style">{[["all", "All"], ["exclusive", "Exclusive"], ["zone", "Zone based"]].map(([v, l]) => <Chip key={v} on={style === v} onClick={() => setStyle(v)}>{l}</Chip>)}</FilterGroup>}
        {type === "non_shifting" && <FilterGroup label="Length">{[["all", "All"], ["short", "Short"], ["long", "Long"]].map(([v, l]) => <Chip key={v} on={length === v} onClick={() => setLength(v)}>{l}</Chip>)}</FilterGroup>}
        <FilterGroup label="Room">{[null, 5, 4, 3, 2].map((v) => <Chip key={v ?? "any"} on={occ === v} onClick={() => setOcc(v)}>{v ? `${v} per room` : "Any"}</Chip>)}</FilterGroup>
        <SortSelect value={sort} onChange={setSort} options={[["brochure", "Brochure order"], ["price", "Lowest price"], ["days", "Longest stay"]]} />
      </FilterBar>
      <ResultCount>{loading ? "Loading Hajj packages…" : `${list.length} of ${PACKAGES.length} Hajj packages`}</ResultCount>
      {loading && <div className="grid-cards"><Skeleton /><Skeleton /><Skeleton /></div>}
      <div className="grid-cards">
        {list.map((p) => <PackageCard key={p.slug} p={p} occ={occ} />)}
        {!loading && !list.length && <p className="panel-empty col-span-full">No package matches these filters. Try “Any” room size, or <a className="link" href="#/find-your-hajj">use the finder</a>.</p>}
      </div>
    </>
  );
}

function Umrah() {
  const { data, loading, error } = useGet("/packages/?kind=umrah");
  const list = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return (Array.isArray(data) ? data : [])
      .filter((p) => (p.status === "open" || p.status === "sold_out") && (!p.departure_date || p.departure_date >= today))
      .sort((a, b) => (a.departure_date || "9999").localeCompare(b.departure_date || "9999")); // soonest first
  }, [data]);
  return (
    <>
      <ResultCount>{loading ? "Loading Umrah departures…" : `${list.length} Umrah ${list.length === 1 ? "departure" : "departures"}, soonest first`}</ResultCount>
      {loading && <div className="grid-cards"><Skeleton /><Skeleton /><Skeleton /></div>}
      {error && <Empty>We could not load the Umrah departures right now. Please try again in a moment.</Empty>}
      {!loading && !error && !list.length && <Empty>No group Umrah departures are open right now. <a className="link" href="#/customize-umrah">Estimate a private Umrah trip</a> or <a className="link" href="#/book?kind=umrah">book a call</a>.</Empty>}
      <div className="grid-cards">{list.map((p) => <DepartureCard key={p.id} p={p} />)}</div>
    </>
  );
}

export default function PackagesPage() {
  const [kind, setKind] = useState("hajj");
  return (
    <>
      <PageTitle eyebrow="Hajj 1448 / 2027 and Umrah" title="All packages">Choose Hajj or Umrah, then filter and sort. Prices are per person and change with room size.</PageTitle>
      <section className="wrap page-body">
        <div role="radiogroup" aria-label="Programme" className="mb-4 flex gap-2">
          {[["hajj", "Hajj"], ["umrah", "Umrah"]].map(([v, l]) => <Chip key={v} radio on={kind === v} onClick={() => setKind(v)} className="!px-6 !py-2">{l}</Chip>)}
        </div>
        {kind === "hajj" ? <Hajj /> : <Umrah />}
      </section>
    </>
  );
}
