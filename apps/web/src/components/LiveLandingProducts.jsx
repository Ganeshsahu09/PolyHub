import { formatINR } from "../lib/formatINR";
import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { useLiveModels } from "../hooks/useCatalog";
import PreviewSurface from "./model-preview/PreviewSurface";
import PreviewButton from "./model-preview/PreviewButton";

export default function LiveLandingProducts() {
  const { models, loading, error, refresh } = useLiveModels();
  return (
    <section id="live-products" className="relative border-t border-zinc-800 bg-zinc-950 px-4 py-16 text-zinc-100 sm:px-6">
      <div className="mx-auto max-w-7xl">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-teal-400">PolyHub Marketplace</p>
            <h2 className="text-3xl font-semibold tracking-tight">Latest 3D Models</h2>
            <p className="mt-2 text-sm text-zinc-400">Discover real designs published by our designers.</p>
          </div>
          <Link to="/login" className="inline-flex items-center gap-2 text-sm font-medium text-teal-300 hover:text-teal-200">Sign in to browse all <ArrowRight className="h-4 w-4" /></Link>
        </div>
        {loading ? (
          <p role="status" className="py-8 text-sm text-zinc-400">Loading published models...</p>
        ) : error ? (
          <div role="alert" className="rounded-xl border border-zinc-800 p-6 text-sm text-zinc-400">
            Unable to load the catalogue. Please try again.
            <button type="button" onClick={refresh} className="ml-3 text-teal-300 underline">Retry</button>
          </div>
        ) : models.length === 0 ? (
          <p className="rounded-xl border border-zinc-800 p-6 text-sm text-zinc-400">No published models yet. Check back after a designer publishes a model.</p>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {models.slice(0, 6).map((model) => {
              const price = Number(model.priceBase);
              return (
                <article key={model.id} className="product-preview-card overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/60 transition-colors hover:border-teal-400/40">
                  <div className="relative h-36 border-b border-zinc-800">
                    <PreviewSurface model={model} />
                  </div>
                  <div className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="min-w-0 break-words font-semibold text-zinc-100">{model.title}</h3>
                      <span className="shrink-0 font-mono text-sm text-teal-300">{Number.isFinite(price) ? (price === 0 ? "Free" : formatINR(price)) : "Price unavailable"}</span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-400">By {model.designer?.user?.name || "PolyHub designer"}</p>
                    <p className="mt-3 line-clamp-2 min-h-[2.5rem] text-sm text-zinc-400">{model.description || "Explore this design in the marketplace."}</p>
                    <p className="mt-3 text-xs text-zinc-500">{model.category || "3D Models"}</p>
                    <PreviewButton model={model} path={"/models/" + model.id} className="product-preview-link mt-2" />
                    <Link to="/login" className="mt-4 flex items-center justify-center gap-2 rounded-lg border border-teal-400/30 bg-teal-400/10 px-4 py-2.5 text-sm font-medium text-teal-300 hover:bg-teal-400/20">Sign in to explore <ArrowRight className="h-4 w-4" /></Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
