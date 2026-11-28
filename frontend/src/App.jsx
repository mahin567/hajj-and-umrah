import { lazy, Suspense, useEffect, useState } from "react";
import HomePage from "@/HomePage";
import { Header, Footer } from "@/Layout";
import { Skeleton } from "@/components/ui/kit";

// Each page is its own chunk, so the home page loads fast and other pages download only when opened.
const PackagesPage = lazy(() => import("@/pages/PackagesPage"));
const PackageDetail = lazy(() => import("@/pages/PackageDetail"));
const FinderPage = lazy(() => import("@/pages/FinderPage"));
const EstimatorPage = lazy(() => import("@/pages/EstimatorPage"));
const ZonesPage = lazy(() => import("@/pages/ZonesPage"));
const BookPage = lazy(() => import("@/pages/BookPage"));
const TrustPage = lazy(() => import("@/pages/TrustPage"));
const GroupUmrahPage = lazy(() => import("@/pages/GroupUmrahPage"));
const BlogPage = lazy(() => import("@/pages/BlogPage"));
const HotelsPage = lazy(() => import("@/pages/HotelsPage"));
const AdminPage = lazy(() => import("@/pages/AdminPage"));

const TITLES = {
  packages: "Hajj packages 2027", "group-umrah": "Group Umrah departures", "find-your-hajj": "Find your Hajj",
  estimate: "Customize Umrah", "customize-umrah": "Customize Umrah", blog: "Blog", zones: "Distance & zones", hotels: "Hotel directory", trust: "Trust Center", book: "Book an appointment",
};
const SITE = "Own The World – Hajj & Umrah";

// Hash routes (#/packages). Plain anchors like #faq are not routes, so the home page keeps its in-page links.
const route = () => (location.hash.startsWith("#/") ? location.hash.slice(2).split("?")[0] : "");

const Loading = () => <div role="status" aria-label="Loading page" className="wrap page-body"><Skeleton className="h-64" /></div>;

export default function App() {
  const [path, setPath] = useState(route());
  useEffect(() => {
    const on = () => {
      setPath(route());
      if (location.hash.startsWith("#/")) window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const [page, arg] = path.split("/");
  // If anything ever pushed the page sideways, bring it back to the left edge on every page change
  useEffect(() => { const el = document.scrollingElement; if (el) el.scrollLeft = 0; }, [page, arg]);
  useEffect(() => {
    document.title = TITLES[page] ? `${TITLES[page]} | ${SITE}` : SITE;
    // move keyboard focus to the new page heading (screen readers announce the change)
    if (TITLES[page]) requestAnimationFrame(() => document.getElementById("page-title")?.focus({ preventScroll: true }));
  }, [page, arg]);

  // The private admin panel has its own layout (no public header or footer)
  if (page === "admin") return <Suspense fallback={<Loading />}><AdminPage section={arg || ""} /></Suspense>;

  let view = null;
  if (page === "packages") view = arg ? <PackageDetail slug={arg} /> : <PackagesPage />;
  else if (page === "find-your-hajj") view = <FinderPage />;
  else if (page === "estimate" || page === "customize-umrah") view = <EstimatorPage />;
  else if (page === "blog") view = <BlogPage slug={arg} />;
  else if (page === "zones") view = <ZonesPage />;
  else if (page === "book") view = <BookPage />;
  else if (page === "trust") view = <TrustPage />;
  else if (page === "group-umrah") view = <GroupUmrahPage />;
  else if (page === "hotels") view = <HotelsPage />;
  if (!view) return <HomePage />;
  return (
    <div className="relative min-h-screen w-full max-w-full overflow-x-clip">
      <Header />
      <main><Suspense fallback={<Loading />}>{view}</Suspense></main>
      <Footer />
    </div>
  );
}
