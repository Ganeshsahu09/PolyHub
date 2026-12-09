import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { decimalToInteger, formatPaise } from "../lib/manufacturingUnits";
import { deliveryPayload, parsePoint } from "../lib/deliveryPoint";
import LocationPointFields from "../components/LocationPointFields";
import PrinterComparison from "../components/PrinterComparison";

const field = "mt-1 w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-teal-400 disabled:opacity-60";
const primary = "rounded-md bg-teal-400 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-teal-300 disabled:opacity-40";
const card = "rounded-xl border border-zinc-800 bg-zinc-900/50 p-5";
const lines = [
  ["partMaterial", "Part material"], ["supportMaterial", "Supports"], ["waste", "Material waste"],
  ["electricity", "Electricity"], ["machine", "Machine usage"], ["labour", "Active labour"],
  ["designerRoyalty", "Designer royalty"], ["platformCommission", "Platform commission"], ["delivery", "Delivery"],
];
const formatQuantity = value => value.toLocaleString("en-IN", { maximumFractionDigits: 3 });
const initialSettings = { material: "", quantity: "1", infill: "20", layer: "0.2", scale: "100" };

function matchInput(modelId, { material, quantity, infill, layer, scale }, point) {
  const count = decimalToInteger(quantity, 0);
  const density = decimalToInteger(infill, 0);
  const layerMicrons = decimalToInteger(layer, 3);
  const scalePercent = decimalToInteger(scale, 0);
  if (!material || !parsePoint(point) || count < 1 || count > 100 || scalePercent < 10 || scalePercent > 300 ||
    density === null || density > 100 || layerMicrons < 20 || layerMicrons > 2000) return null;
  return { modelId, material, quantity: count, infillPercent: density, layerMicrons, scalePercent, ...deliveryPayload(point) };
}

function QuoteBreakdown({ quote, accepted, expired }) {
  const { calculation, measurement } = quote;
  const { quantities } = calculation;
  const units = {
    partMaterial: formatQuantity(quantities.partMg / 1000) + " g",
    supportMaterial: formatQuantity(quantities.supportMg / 1000) + " g",
    waste: formatQuantity(quantities.wasteMg / 1000) + " g",
    electricity: formatQuantity(quantities.wattSeconds / 3_600_000) + " kWh",
    machine: formatQuantity(quantities.printSeconds / 3600) + " h",
    labour: formatQuantity(quantities.labourSeconds / 60) + " min",
  };
  return <>
    <p className="mt-2 text-sm text-zinc-300">{quote.printer.name} · {quote.material} · Qty {quote.quantity} · {quote.scalePercent}% scale</p>
    <p className="mt-1 text-xs text-zinc-400">
      {[measurement.xMicrons, measurement.yMicrons, measurement.zMicrons].map(n => formatQuantity(n / 1000)).join(" × ")} mm per piece
      {" · "}{{ SLICER: "Slicer estimate", MEASURED: "Reviewed print measurements",
        GEOMETRY_ESTIMATE: "Geometry estimate (unverified)" }[measurement.source] ?? "Estimate source unavailable"}
    </p>
    <dl className="mt-4 divide-y divide-zinc-800 text-sm">
      {lines.map(([key, label]) => (
        <div key={key} className="flex justify-between gap-3 py-2">
          <dt className="text-zinc-300">{label}{units[key] && <span className="block text-xs text-zinc-500">{units[key]}</span>}</dt>
          <dd className="font-mono text-zinc-100">{formatPaise(calculation.lines[key])}</dd>
        </div>
      ))}
      <div className="flex justify-between gap-3 pt-3 font-semibold">
        <dt>Total</dt><dd className="text-lg text-teal-300">{formatPaise(calculation.totalPaise)}</dd>
      </div>
    </dl>
    <p className={"mt-3 text-xs " + (expired && !accepted ? "text-amber-300" : "text-zinc-400")}>
      {accepted ? "Accepted order total" : expired ? "This quote expired. Request a new quote." :
        "Valid until " + new Date(quote.expiresAt).toLocaleTimeString("en-IN")}
    </p>
  </>;
}

function CheckoutContent({ modelId }) {
  const [listing, setListing] = useState(null);
  const [pageError, setPageError] = useState("");
  const [settings, setSettings] = useState(initialSettings);
  const [point, setPoint] = useState({ latitude: "", longitude: "" });
  const [address, setAddress] = useState({ line1: "", line2: "", city: "", state: "", postalCode: "", country: "" });
  const [comparisons, setComparisons] = useState(null);
  const [sort, setSort] = useState("recommended");
  const [comparing, setComparing] = useState(false);
  const requestId = useRef(0);
  const [quote, setQuote] = useState(null);
  const [quoting, setQuoting] = useState(false);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState("");
  const [accepting, setAccepting] = useState(false);
  const [order, setOrder] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.getPublic("/catalog/models/" + encodeURIComponent(modelId)),
      api.get("/manufacturing/models/" + encodeURIComponent(modelId) + "/options"),
    ]).then(([model, options]) => {
      if (!active) return;
      setListing({ model, options });
      const first = options.printers.flatMap(printer => printer.settings).find(setting => setting.scalePercent === 100);
      if (first) setSettings({ ...initialSettings, material: first.material, infill: String(first.infillPercent), layer: String(first.layerMicrons / 1000) });
    })
      .catch(err => { if (active) setPageError(err.message); });
    return () => { active = false; };
  }, [modelId]);

  useEffect(() => {
    if (quote?.status !== "QUOTED" || order) return;
    const timer = setTimeout(() => setExpired(true), Math.max(0, Date.parse(quote.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [quote, order]);

  function resetQuote() {
    requestId.current += 1;
    setComparisons(null);
    setQuote(null);
    setQuoting(false);
    setComparing(false);
    setExpired(false);
    setError("");
  }

  const input = matchInput(modelId, settings, point);
  const busy = comparing || quoting || accepting;

  async function compare(orderBy = sort) {
    if (!input || busy) return;
    const request = ++requestId.current;
    setComparing(true);
    setError("");
    try {
      const rows = await api.post("/manufacturing/match", { ...input, sort: orderBy });
      if (request === requestId.current) setComparisons(rows);
    } catch (err) {
      if (request === requestId.current) setError(err.message);
    } finally {
      if (request === requestId.current) setComparing(false);
    }
  }

  async function choosePrinter(printerId) {
    if (!input || busy) return;
    const request = ++requestId.current;
    setQuote(null);
    setExpired(false);
    setError("");
    setQuoting(true);
    try {
      const next = await api.post("/manufacturing/quotes", { ...input, printerId });
      if (request === requestId.current) setQuote(next);
    } catch (err) {
      if (request === requestId.current) setError(err.message);
    } finally {
      if (request === requestId.current) setQuoting(false);
    }
  }

  const matchesSettings = input && quote?.status === "QUOTED" &&
    Object.entries(input).every(([key, value]) => key.startsWith("delivery") || quote[key] === value);
  const addressComplete = ["line1", "city", "postalCode", "country"].every(key => address[key].trim());

  async function accept(event) {
    event.preventDefault();
    if (accepting || !matchesSettings || expired || !addressComplete || order) return;
    setAccepting(true);
    setError("");
    try {
      setOrder(await api.post("/orders", {
        ...input, printerId: quote.printerId, quoteId: quote.id,
        shippingAddress: Object.fromEntries(Object.entries(address).map(([key, value]) => [key, value.trim()])),
      }));
    } catch (err) {
      if (/request a fresh quote/i.test(err.message)) setQuote(null);
      setError(err.message);
    } finally {
      setAccepting(false);
    }
  }

  if (!listing) return <main className="mx-auto max-w-3xl p-8 text-zinc-200">
    {pageError ? <p role="alert" className="text-red-300">{pageError}</p> : <p>Loading checkout…</p>}
    {pageError && <Link to="/buyer" className="mt-3 inline-block text-teal-300">Back to marketplace</Link>}
  </main>;

  const disabled = busy || Boolean(order);
  const materials = [...new Set(listing.options.printers.flatMap(printer => printer.materials))].sort();
  return (
    <main className="min-h-screen bg-zinc-950 px-4 py-8 text-zinc-100 sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <Link to={"/buyer/model/" + modelId} className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-teal-300">
          <ArrowLeft size={16} /> Back to model
        </Link>
        <header>
          <h1 className="text-3xl font-bold">Manufacturing checkout</h1>
          <p className="mt-1 text-zinc-400">{listing.model.title}</p>
          {listing.options.catalogDimensionsMm.every(value => Number.isFinite(value) && value > 0) && (
            <p className="mt-1 text-xs text-zinc-500">
              Uploaded model · {listing.options.catalogDimensionsMm.map(formatQuantity).join(" × ")} mm
            </p>
          )}
        </header>
        {(!listing.options.printers.some(printer => printer.settings.length) || listing.model.designerRoyaltyPaise == null) && (
          <div className="rounded-xl border border-amber-400/25 bg-amber-400/5 p-4 text-sm text-amber-100" role="status">
            <strong>Quote Required.</strong> {listing.model.designerRoyaltyPaise == null
              ? "The designer needs to set a royalty for this listing."
              : "A verified printer needs matching slicer or print measurements."}
          </div>
        )}
        <div className="grid items-start gap-5 lg:grid-cols-[1.2fr_1fr]">
          <form id="quote-order" onSubmit={accept} className="space-y-5">
            <fieldset disabled={disabled} className={card + " space-y-4"}>
              <h2 className="font-semibold">Print settings</h2>
              {listing.model.demoKey && <button type="button" className="button-secondary"
                onClick={() => {
                  setPoint({ latitude: "19.0194", longitude: "72.8427" });
                  setAddress({ line1: "Demo delivery address", line2: "", city: "Mumbai", state: "Maharashtra", postalCode: "400014", country: "India" });
                  resetQuote();
                }}>Use sample Mumbai delivery address</button>}
              <label className="block text-xs text-zinc-300">Material
                <select className={field} value={settings.material} onChange={event => {
                  setSettings(old => ({ ...old, material: event.target.value })); resetQuote();
                }}>
                  <option value="">Select a material</option>
                  {materials.map(option => <option key={option}>{option}</option>)}
                </select>
              </label>
              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  ["quantity", "Quantity", "1", 1, 100], ["infill", "Infill (%)", "1", 0, 100],
                  ["layer", "Layer height (mm)", "0.001", 0.02, 2], ["scale", "Model scale (%)", "1", 10, 300],
                ].map(([key, label, step, min, max]) => <label key={key} className="text-xs text-zinc-300">{label}
                  <input className={field} type="number" step={step} min={min} max={max} value={settings[key]}
                    onChange={event => { setSettings(old => ({ ...old, [key]: event.target.value })); resetQuote(); }} />
                </label>)}
              </div>
              <LocationPointFields label="Delivery location" point={point} onChange={next => { setPoint(next); resetQuote(); }} />
              <p className="text-xs text-zinc-400">Use the delivery address point when checking printer service radius.</p>
              {!parsePoint(point) && <p className="text-xs text-amber-200">Enter both delivery coordinates to compare printers.</p>}
              <button type="button" className={primary} disabled={!input || busy} onClick={() => compare()}>
                {comparing ? "Comparing…" : "Compare verified printers"}
              </button>
            </fieldset>
            {comparisons && <section className={card + " space-y-3"}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-semibold">Printer comparison</h2>
                <label className="text-xs text-zinc-300">Sort by
                  <select value={sort} disabled={disabled} className={field} onChange={event => {
                    setSort(event.target.value); compare(event.target.value);
                  }}>
                    <option value="recommended">Recommended</option><option value="price">Price</option>
                    <option value="distance">Distance</option><option value="turnaround">Turnaround</option>
                  </select>
                </label>
              </div>
              <PrinterComparison rows={comparisons} selected={quote?.printerId} busy={disabled} onChoose={choosePrinter} />
            </section>}
            <fieldset disabled={disabled} className={card + " space-y-3"}>
              <h2 className="font-semibold">Shipping address</h2>
              {[
                ["line1", "Address line", true], ["line2", "Address line 2", false], ["city", "City", true],
                ["state", "State", false], ["postalCode", "Postal code", true], ["country", "Country", true],
              ].map(([key, label, required]) => <label key={key} className="block text-xs text-zinc-300">{label}
                <input className={field} required={required} value={address[key]}
                  maxLength={key === "postalCode" ? 20 : key.startsWith("line") ? 150 : 100}
                  onChange={event => setAddress(old => ({ ...old, [key]: event.target.value }))} />
              </label>)}
            </fieldset>
          </form>
          <aside className={card + " lg:sticky lg:top-20"}>
            <h2 className="font-semibold">Quotation</h2>
            {quote?.status === "QUOTED" ? <QuoteBreakdown quote={quote} accepted={Boolean(order)} expired={expired} /> :
              quote?.status === "QUOTE_REQUIRED" || !listing.options.printers.length ? (
                <div role="status" className="mt-4 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-200">
                  <p className="font-semibold">Quote Required</p>
                  <p className="mt-1">{quote?.reason || "No verified printer is available to quote this model."}</p>
                </div>
              ) : <p className="mt-3 text-sm text-zinc-400">{quoting ? "Calculating…" : "Compare printers and request a quote from an eligible option."}</p>}
            {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
            {order ? <div className="mt-4 space-y-3">
              <p role="status" className="flex items-center gap-2 text-sm text-teal-300"><CheckCircle2 size={18} /> Quote accepted</p>
              <Link className={primary + " inline-block"} to={order.testPaymentsAvailable ? "/buyer/payment/" + order.id : "/buyer/orders"}>
                {order.testPaymentsAvailable ? "Continue to test payment" : "View My Orders"}
              </Link>
            </div> : <button form="quote-order" type="submit" className={primary + " mt-5 w-full"}
              disabled={!matchesSettings || !addressComplete || expired || quoting || accepting}>
              {accepting ? "Accepting…" : "Accept quote"}
            </button>}
          </aside>
        </div>
      </div>
    </main>
  );
}

export default function Checkout() {
  const { modelId } = useParams();
  return <CheckoutContent key={modelId} modelId={modelId} />;
}

