import { useState } from "react";
import { api } from "../lib/api";
import { deliveryPayload } from "../lib/deliveryPoint";
import { formatPaise } from "../lib/manufacturingUnits";
import LocationPointFields from "./LocationPointFields";
import PrinterComparison from "./PrinterComparison";

export default function ReplacementPrinterOptions({ order, onRefresh }) {
  const [point, setPoint] = useState({ latitude: "", longitude: "" });
  const [rows, setRows] = useState(null);
  const [quote, setQuote] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const base = "/orders/" + order.id;
  const payload = deliveryPayload(point);
  const actionClass = "rounded-md border border-teal-400/50 px-3 py-1.5 text-xs text-teal-300 disabled:opacity-40";
  async function run(work) {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await work(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  function choose(printerId) {
    run(async () => {
      setConfirmed(false);
      setQuote(await api.post(base + "/replacement-quote", { ...payload, printerId }));
    });
  }
  const adjustment = quote?.adjustmentPaise;
  return <details className="space-y-3 rounded-md border border-zinc-800 bg-zinc-950/40 p-3">
    <summary className="cursor-pointer text-xs font-medium text-teal-300">Compare replacement printers</summary>
    <p className="text-xs text-zinc-400">Replacement quotes use the recorded delivery point. For older orders, supply it below if the order has no point on record.</p>
    <LocationPointFields point={point} label="Delivery point for older orders" disabled={busy} onChange={next => {
      setPoint(next); setRows(null); setQuote(null); setConfirmed(false);
    }} />
    <button type="button" className={actionClass} disabled={busy} onClick={() => run(async () => {
      setQuote(null); setConfirmed(false);
      setRows(await api.post(base + "/replacement-options", payload));
    })}>Compare printers</button>
    {rows && <PrinterComparison rows={rows} selected={quote?.printerId} onChoose={choose} busy={busy} />}
    {quote?.status === "QUOTE_REQUIRED" && <p role="status" className="text-xs text-amber-300">Quote Required · {quote.reason}</p>}
    {quote?.status === "QUOTED" && <section className="space-y-3 border-t border-zinc-800 pt-3">
      <p className="text-sm text-zinc-200">{quote.printer.name} · {formatPaise(quote.calculation.totalPaise)}</p>
      <p className="text-xs text-zinc-400">Valid until {new Date(quote.expiresAt).toLocaleTimeString("en-IN")}.</p>
      <p className="text-xs text-zinc-400">Previously settled {formatPaise(quote.previousTotalPaise)}.</p>
      <p className="text-xs text-zinc-300">
        {adjustment === 0 ? "No change to the order total." : (order.payment?.status === "SIMULATED_PAID" ? "Simulated " : "") +
          (adjustment > 0 ? "additional charge " : "credit ") + formatPaise(Math.abs(adjustment)) + "."}
      </p>
      {quote.canApply ? <>
        <label className="flex items-center gap-2 text-xs text-zinc-300">
          <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
          I approve this replacement printer and the displayed financial terms.
        </label>
        <button type="button" className={actionClass} disabled={busy || !confirmed} onClick={() => run(async () => {
          await api.post(base + "/accept-replacement", {
            quoteId: quote.id, acknowledgedTotalPaise: quote.calculation.totalPaise,
            acknowledgedAdjustmentPaise: quote.adjustmentPaise,
          });
          await onRefresh();
        })}>Approve replacement and assign printer</button>
      </> : <p className="text-xs text-amber-300">Payment reconciliation is required before these financial terms can be applied.</p>}
    </section>}
    {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
  </details>;
}
