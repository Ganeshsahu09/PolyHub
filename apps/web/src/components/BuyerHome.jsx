import { Link } from "react-router-dom";
import { ArrowUpRight, Sparkles } from "lucide-react";
import { useLiveModels } from "../hooks/useCatalog";
import CatalogueBrowser from "./CatalogueBrowser";

export default function BuyerHome({ onSearchSubmit }) {
  const catalogue = useLiveModels();
  return <main>
    <section className="border-b border-zinc-800 bg-zinc-900/30">
      <div className="site-width grid items-center gap-6 py-9 md:grid-cols-[1fr_auto]">
        <div>
          <h1 className="page-title">Buyer workspace</h1>
          <p className="mt-2 text-zinc-400">Browse models, compare fabrication quotes and track your orders.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/buyer/orders" className="button-primary">My Orders</Link>
            <Link to="/discover" className="button-secondary">Discover designers <ArrowUpRight size={16} aria-hidden="true" /></Link>
          </div>
        </div>
        <aside className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-4 text-sm">
          <p className="flex items-center gap-2 font-medium text-zinc-200"><Sparkles size={16} className="text-teal-300" /> AI Design</p>
          <p className="mt-2 text-zinc-400">Coming soon</p>
        </aside>
      </div>
    </section>
    <CatalogueBrowser {...catalogue} buyer onSearch={onSearchSubmit} allowLayouts />
  </main>;
}
