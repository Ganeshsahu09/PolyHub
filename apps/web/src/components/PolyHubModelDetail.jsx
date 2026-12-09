import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Star } from "lucide-react";
import { useAuth } from "../context/useAuth";
import { useModel } from "../hooks/useCatalog";
import { api } from "../lib/api";
import { formatINR } from "../lib/formatINR";
import { modelBounds, listingPrice, listingDescription, modelLicenseLabel } from "../lib/catalogPresentation";
import CatalogPreview from "./CatalogPreview";
import StatusPanel from "./StatusPanel";

export default function PolyHubModelDetail({ modelId, mode }) {
  const owner = mode === "designer";
  const { model, loading, error, refresh } = useModel(modelId, owner);
  const { user } = useAuth();
  const [starred, setStarred] = useState(null);
  const [busy, setBusy] = useState(false);
  const [starError, setStarError] = useState("");
  const back = owner ? "/designer" : mode === "buyer" ? "/buyer" : "/marketplace";

  useEffect(() => {
    if (!user || owner) return;
    let current = true;
    api.get("/me/stars").then(items => {
      if (current) setStarred(items.some(item => item.id === modelId));
    }).catch(() => { if (current) setStarError("Could not load your saved models."); });
    return () => { current = false; };
  }, [user, owner, modelId]);

  async function toggleStar() {
    if (busy) return;
    setBusy(true);
    setStarError("");
    try { setStarred((await api.post("/models/" + modelId + "/star")).starred); }
    catch (failure) { setStarError(failure.message); }
    finally { setBusy(false); }
  }

  const bounds = model ? modelBounds(model) : null;
  const checkout = "/buyer/checkout/" + modelId;
  const ownsListing = Boolean(user && model?.designerId === user.id);
  const canQuote = !ownsListing && user?.roles.includes("BUYER") && Boolean(user.isDemo) === Boolean(model?.demoKey);

  return <main className="site-width py-6 sm:py-10">
    <Link to={back} className="button-secondary mb-5"><ArrowLeft size={16} /> {owner ? "Back to Designer" : "Back to catalogue"}</Link>
    {loading ? <StatusPanel kind="loading" title="Loading model…" /> : error || !model
      ? <StatusPanel kind="error" title="Could not open this model" detail={error} action={refresh} />
      : <div className="grid items-start gap-6 lg:grid-cols-[1.45fr_1fr]">
        <section aria-label="Interactive 3D preview" className="h-[min(64vw,29rem)] min-h-72 overflow-hidden rounded-xl border border-zinc-800">
          <CatalogPreview model={model} owner={owner} />
        </section>
        <div className="space-y-5">
          <header>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-teal-300">{model.category}</p>
              {user && !owner && <button type="button" className="button-secondary" aria-pressed={starred === true} onClick={toggleStar} disabled={busy}>
                <Star size={16} fill={starred ? "currentColor" : "none"} /> {starred ? "Saved" : "Save model"}
              </button>}
            </div>
            <h1 className="page-title mt-3 break-words">{model.title}</h1>
            <p className="mt-2 text-sm text-zinc-400">
              {model.provenance && "Listed by "}
              {model.designer?.user?.id ? <Link className="text-teal-300 hover:underline" to={"/designers/" + model.designer.user.id}>{model.designer.user.name}</Link>
                : model.designer?.user?.name || user?.name || "Designer unavailable"}
              {model.demoKey && <span className="ml-3 text-amber-300">Demonstration model</span>}
            </p>
          </header>
          {starError && <p role="alert" className="text-sm text-rose-300">{starError}</p>}
          <section className="space-y-2">
            <h2 className="font-semibold">About this model</h2>
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-300">{listingDescription(model)}</p>
            {model.demoKey && <p className="text-xs text-zinc-400">Original PolyHub demonstration design. Manufacturing measurements are estimates.</p>}
            {model.provenance?.creator && <p className="text-xs text-zinc-400">Original geometry by {model.provenance.creator}.</p>}
          </section>
          <dl className="divide-y divide-zinc-800 rounded-xl border border-zinc-800 bg-zinc-900/55 px-4 text-sm">
            {[
              ["File format", model.fileFormat?.toUpperCase() || "Unavailable"],
              [bounds?.label || "Model dimensions", bounds?.value || "Unavailable"],
              ["License", modelLicenseLabel(model)],
              ["Design price", listingPrice(model)],
              ["Royalty per unit", model.designerRoyaltyPaise == null ? "Unavailable" : formatINR(model.designerRoyaltyPaise / 100)],
              ...(owner ? [["Listing status", model.status]] : []),
            ].map(([label, value]) => <div key={label} className="flex justify-between gap-4 py-2.5">
              <dt className="text-zinc-400">{label}</dt><dd className="text-right text-zinc-100">{value}</dd>
            </div>)}
          </dl>
          {!owner && model.status === "LIVE" && (ownsListing
            ? <Link to={"/designer/model/" + modelId} className="button-secondary">Manage your listing</Link>
            : canQuote ? <Link to={checkout} className="button-primary">Get manufacturing quote</Link>
            : !user ? <Link to="/login" state={{ from: checkout }} className="button-primary">Sign in to get a quote</Link>
              : user.roles.includes("BUYER")
                ? <p className="text-sm text-amber-200">{model.demoKey ? "Use a demo Buyer account to order this design." : "Demo Buyer accounts can order demo designs."}</p>
                : !user.isDemo && !user.roles.includes("ADMIN") && <Link to="/workspaces" className="button-secondary" state={{ from: checkout }}>Add Buyer workspace</Link>)}
        </div>
      </div>}
  </main>;
}
