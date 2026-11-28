import { useState } from "react";
import { ArrowLeft, Play } from "lucide-react";
import { PageTitle, Empty } from "@/Layout";
import { useGet } from "@/lib/hooks";
import { fmtDate, safeHttps } from "@/lib/utils";
import { Chip, Skeleton, ResultCount } from "@/components/ui/kit";

const safeImg = (u) => (u && (u.startsWith("/") && !u.startsWith("//") ? u : safeHttps(u))) || "";
const idOk = (id) => /^[A-Za-z0-9_-]{11}$/.test(id || "");

// A video loads only after the visitor presses play (faster page, no tracking before they choose to watch)
function Video({ id, title }) {
  const [on, setOn] = useState(false);
  if (!idOk(id)) return null;
  return (
    <div className="relative aspect-video overflow-hidden rounded-2xl bg-navy-deep">
      {on ? (
        <iframe title={title} src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`} allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" className="absolute inset-0 h-full w-full" />
      ) : (
        <button type="button" onClick={() => setOn(true)} aria-label={`Play video: ${title}`} className="group absolute inset-0 h-full w-full">
          <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" className="h-full w-full object-cover" />
          <span className="absolute inset-0 grid place-items-center bg-navy-deep/30 transition-colors group-hover:bg-navy-deep/10"><span className="grid h-16 w-16 place-items-center rounded-full bg-accent text-navy-deep shadow-lg"><Play size={28} fill="currentColor" /></span></span>
        </button>
      )}
    </div>
  );
}

const Paragraphs = ({ text }) => text.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean).map((t, i) => <p key={i} className="whitespace-pre-line">{t}</p>);

function PostView({ slug }) {
  const { data: p, loading, error } = useGet(`/posts/${encodeURIComponent(slug)}/`);
  return (
    <>
      <PageTitle eyebrow={p?.kind === "video" ? "Video" : "Blog"} title={p?.title || (loading ? "Loading…" : "Post not found")}>{p?.published_at ? fmtDate(p.published_at) : ""}</PageTitle>
      <article className="wrap-sm page-body space-y-5">
        <a href="#/blog" className="btn-text !gap-1"><ArrowLeft size={16} />All posts</a>
        {loading && <Skeleton className="h-64" />}
        {error && <Empty>This post could not be found. It may have been removed.</Empty>}
        {p && <>
          {p.kind === "video" && <Video id={p.youtube_id} title={p.title} />}
          {safeImg(p.cover_url) && p.kind !== "video" && <img src={safeImg(p.cover_url)} alt="" loading="lazy" className="w-full rounded-2xl object-cover" />}
          <div className="space-y-4 text-navy-deep/90 leading-relaxed"><Paragraphs text={p.body || ""} /></div>
        </>}
      </article>
    </>
  );
}

export default function BlogPage({ slug }) {
  const [tab, setTab] = useState("article");
  const { data, loading, error } = useGet("/posts/");
  if (slug) return <PostView slug={slug} />;
  const all = Array.isArray(data) ? data : [];
  const list = all.filter((p) => p.kind === tab);
  return (
    <>
      <PageTitle eyebrow="Guides and updates" title="Blog">Written guides and videos about Hajj and Umrah, from our team.</PageTitle>
      <section className="wrap page-body">
        <div className="mb-6 flex flex-wrap items-center gap-2" role="group" aria-label="Type of post">
          <Chip on={tab === "article"} onClick={() => setTab("article")}>Articles ({all.filter((p) => p.kind === "article").length})</Chip>
          <Chip on={tab === "video"} onClick={() => setTab("video")}>Videos ({all.filter((p) => p.kind === "video").length})</Chip>
        </div>
        {loading && <div role="status" aria-label="Loading" className="grid-cards"><Skeleton /><Skeleton /><Skeleton /></div>}
        {error && <Empty>We could not load the blog right now. Please try again in a moment.</Empty>}
        {!loading && !error && !list.length && <Empty>{tab === "article" ? "No articles yet. Please check back soon." : "No videos yet. Please check back soon."}</Empty>}
        {!!list.length && <>
          <ResultCount>{list.length} {tab === "article" ? (list.length === 1 ? "article" : "articles") : (list.length === 1 ? "video" : "videos")}</ResultCount>
          <div className="grid-cards">
            {list.map((p) => (
              <article key={p.id} className="panel panel-lift flex flex-col">
                {p.kind === "video" ? <Video id={p.youtube_id} title={p.title} /> : safeImg(p.cover_url) && <img src={safeImg(p.cover_url)} alt="" loading="lazy" className="mb-4 aspect-video w-full rounded-2xl object-cover" />}
                <h2 className="mt-4 text-xl"><a href={`#/blog/${p.slug}`} className="hover:text-mid">{p.title}</a></h2>
                {p.published_at && <p className="faint mt-1">{fmtDate(p.published_at)}</p>}
                {p.summary && <p className="muted mt-2 text-sm">{p.summary}</p>}
                <a href={`#/blog/${p.slug}`} className="link mt-auto pt-4 text-sm">{p.kind === "video" ? "Open page" : "Read article"}</a>
              </article>
            ))}
          </div>
        </>}
      </section>
    </>
  );
}
