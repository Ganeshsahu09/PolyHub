import { useMemo, useState } from "react";
import { Search, LayoutGrid, List } from "lucide-react";
import { Link } from "react-router-dom";
import PreviewSurface from "./model-preview/PreviewSurface";
import PreviewButton from "./model-preview/PreviewButton";
import StatusPanel from "./StatusPanel";
import { listingDescription, listingPrice, modelBounds } from "../lib/catalogPresentation";

function ProductCard({ model, path, compact }) {
  const bounds = modelBounds(model);
  return <article className={"catalogue-card " + (compact ? "catalogue-card-list" : "")}>
    <Link to={path} className="catalogue-image" aria-label={"View " + model.title}>
      <PreviewSurface model={model} />
      <span className="absolute right-2 top-2 rounded bg-zinc-950/90 px-2 py-1 text-[11px] text-zinc-200">
        {model.fileFormat?.toUpperCase() || "3D"}
      </span>
    </Link>
    <div className="flex min-w-0 flex-1 flex-col gap-2 p-4">
      <p className="text-xs font-medium text-teal-300">{model.category || "3D models"}</p>
      <h3 className="text-base font-semibold leading-snug"><Link className="hover:text-teal-200" to={path}>{model.title}</Link></h3>
      <p className="line-clamp-2 text-sm leading-relaxed text-zinc-400">{listingDescription(model)}</p>
      <dl className="space-y-1 text-xs text-zinc-400">
        <div><dt className="sr-only">Designer</dt><dd>{model.designer?.user?.name || "Designer unavailable"}</dd></div>
        <div><dt className="sr-only">{bounds?.label || "Model dimensions"}</dt><dd>{bounds?.value || "Dimensions unavailable"}</dd></div>
      </dl>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 pt-3 text-sm">
        <span className="font-semibold text-zinc-100">
          {listingPrice(model)}{Number(model.priceBase) > 0 && <span className="ml-1 text-xs font-normal text-zinc-400">design price</span>}
        </span>
        {model.demoKey && <span className="text-xs text-amber-300">Demo · CC0</span>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Link to={path} className="text-sm font-medium text-teal-300 hover:underline">View model</Link>
        <PreviewButton model={model} path={path} />
      </div>
    </div>
  </article>;
}

export default function CatalogueBrowser({ models, loading, error, refresh, initialQuery = "", buyer = false, onSearch, allowLayouts = false, searchId }) {
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState("");
  const [price, setPrice] = useState("");
  const [sort, setSort] = useState("newest");
  const [layout, setLayout] = useState("grid");
  const [limit, setLimit] = useState(9);
  const categories = useMemo(() => [...new Set(models.map(model => model.category).filter(Boolean))].sort(), [models]);
  const rows = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matching = models.filter(model => {
      const text = [model.title, model.description, model.category, model.designer?.user?.name, ...(model.tags || [])].join(" ").toLowerCase();
      const amount = model.priceBase == null ? null : Number(model.priceBase);
      return (!category || model.category === category) && words.every(word => text.includes(word))
        && (!price || (price === "free" ? amount === 0 : amount > 0));
    });
    if (sort === "title") return matching.sort((a,b) => a.title.localeCompare(b.title));
    if (sort === "lowest" || sort === "highest") {
      const direction = sort === "highest" ? -1 : 1;
      return matching.sort((a,b) => direction * (Number(a.priceBase) - Number(b.priceBase)));
    }
    return matching.sort((a,b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [models, query, category, price, sort]);
  const change = setter => event => { setter(event.target.value); setLimit(9); };
  function clear() {
    setQuery(""); setCategory(""); setPrice(""); setSort("newest"); setLimit(9);
  }
  return <section id="products" className="site-width scroll-mt-28 py-10 sm:py-14">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Browse 3D models</h2>
        {!loading && !error && <p role="status" className="mt-1 text-sm text-zinc-400">{rows.length} {rows.length === 1 ? "model" : "models"} found</p>}
      </div>
      {allowLayouts && <div className="flex gap-2" aria-label="Results layout">
        <button type="button" className="button-secondary" aria-pressed={layout === "grid"} aria-label="Grid view" onClick={() => setLayout("grid")}><LayoutGrid size={17} /></button>
        <button type="button" className="button-secondary" aria-pressed={layout === "list"} aria-label="List view" onClick={() => setLayout("list")}><List size={17} /></button>
      </div>}
    </div>
    <form className="mt-5 grid gap-3 rounded-xl border border-zinc-800 bg-zinc-900/55 p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]" onSubmit={event => {
      event.preventDefault();
      if (onSearch) onSearch(query.trim());
    }}>
      <label className="text-sm text-zinc-300">Search models
        <div className="mt-1 flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-3 text-zinc-500" size={17} aria-hidden="true" />
            <input id={searchId} className="control w-full pl-9" type="search" placeholder="Title, designer or tag" value={query} onChange={change(setQuery)} />
          </div>
          {onSearch && <button type="submit" className="button-primary">Search</button>}
        </div>
      </label>
      <label className="text-sm text-zinc-300">Category
        <select className="control mt-1 w-full" value={category} onChange={change(setCategory)}>
          <option value="">All categories</option>
          {categories.map(item => <option key={item}>{item}</option>)}
        </select>
      </label>
      <label className="text-sm text-zinc-300">Design price
        <select className="control mt-1 w-full" value={price} onChange={change(setPrice)}>
          <option value="">Any price</option><option value="free">Free</option><option value="paid">Paid</option>
        </select>
      </label>
      <label className="text-sm text-zinc-300">Sort by
        <select className="control mt-1 w-full" value={sort} onChange={change(setSort)}>
          <option value="newest">Newest</option><option value="title">Title A–Z</option><option value="lowest">Price low to high</option><option value="highest">Price high to low</option>
        </select>
      </label>
    </form>
    <div className="mt-5">
      {loading ? <StatusPanel kind="loading" title="Loading the catalogue…" />
        : error ? <StatusPanel kind="error" title="The catalogue is temporarily unavailable" detail={error} action={refresh} />
        : !rows.length ? <StatusPanel title={models.length ? "No models match your filters" : "No published models yet"}>
          {models.length > 0 && <button type="button" className="button-secondary" onClick={clear}>Clear filters</button>}
        </StatusPanel> : <div className={layout === "list" ? "grid gap-3" : "grid gap-4 sm:grid-cols-2 lg:grid-cols-3"}>
          {rows.slice(0, limit).map(model => <ProductCard model={model} key={model.id}
            path={(buyer ? "/buyer/model/" : "/models/") + model.id} compact={layout === "list"} />)}
        </div>}
      {!loading && !error && rows.length > limit &&
        <button type="button" className="button-secondary mx-auto mt-6 flex" onClick={() => setLimit(value => value + 9)}>Load more models</button>}
    </div>
  </section>;
}
