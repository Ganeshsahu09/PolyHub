import React, { useState } from "react";
import { api } from "../lib/api";
import { orderStatusLabel } from "../lib/orderStatus";
import ReplacementPrinterOptions from "./ReplacementPrinterOptions";
import { formatPaise } from "../lib/manufacturingUnits";
import ConfirmDialog from "./ConfirmDialog";

function milestones(order) {
  const job = order.printJob;
  const shipment = job?.shipment;
  const shipped = order.status === "SHIPPED" || order.status === "DELIVERED";
  const failed = job?.qualityResult === "FAILED";
  return [
    { label: "Order placed", recorded: true, at: order.createdAt },
    { label: "Printer assigned", recorded: Boolean(job), at: job?.assignedAt },
    { label: "Accepted", at: job?.acceptedAt },
    { label: "Printing started", at: job?.startedAt },
    { label: "Print completed", at: job?.completedAt },
    { label: failed ? "Inspection failed" : "Inspection passed", at: job?.inspectedAt, failed },
    { label: "Packaged", at: job?.packagedAt },
    { label: shipped && !shipment ? "Shipped" : "Dispatched", recorded: shipped, at: shipment?.dispatchedAt },
    { label: "Delivered", recorded: order.status === "DELIVERED", at: order.deliveredAt },
  ];
}
export default function OrderTracking({ order, onRefresh }) {
  const [candidates, setCandidates] = useState(null);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const paid = order.payment?.status === "PAID";
  const test = order.payment?.status === "SIMULATED_PAID";
  const shipment = order.printJob?.shipment;
  const failureReason = order.printJob?.failureReason;
  const effectiveQuote = order.fulfillmentQuote ?? order.quote;
  const latestRevision = order.quoteRevisions?.at(-1);
  async function run(fn) {
    if (busy) return;
    setBusy(true); setError("");
    try { await fn(); } catch (err) { setError(err.message || "Request failed"); }
    finally { setBusy(false); }
  }
  return <div className="mt-4 space-y-3 border-t border-zinc-800 pt-3">
    {test && <p className="text-xs text-amber-300">Local test order only — no real payment or shipment.</p>}
    {latestRevision && effectiveQuote && <p className="text-xs text-zinc-300">
      Replacement approved at {formatPaise(effectiveQuote.totalPaise)}.
      {latestRevision.adjustmentPaise !== 0 && " Simulated " +
        (latestRevision.adjustmentPaise > 0 ? "additional charge " : "credit ") + formatPaise(Math.abs(latestRevision.adjustmentPaise)) + "."}
    </p>}
    <ol aria-label="Order milestones" className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px] sm:grid-cols-3">
      {milestones(order).map(({ label, recorded, at, failed }) => (
        <li key={label} className={failed ? "text-red-300" : at || recorded ? "text-teal-300" : "text-zinc-500"}>
          <span aria-hidden="true">{failed ? "×" : at || recorded ? "✓" : "○"}</span>{" "}{label}
          {at && <time dateTime={at} className="block pl-3 text-zinc-400">{new Date(at).toLocaleString("en-IN")}</time>}
        </li>
      ))}
    </ol>
    {["CANCELLED", "DISPUTED"].includes(order.status) && (
      <p className="text-xs text-zinc-400">{orderStatusLabel(order.status)}{failureReason && (
        <span className="block break-words text-red-300">{failureReason}</span>
      )}</p>
    )}
    {shipment && (
      <dl className="flex flex-wrap gap-x-4 gap-y-1 rounded-md border border-zinc-800 bg-zinc-950/50 px-3 py-2 text-xs">
        <div><dt className="text-zinc-500">Courier</dt><dd className="break-words text-zinc-200">{shipment.courierName}</dd></div>
        <div><dt className="text-zinc-500">Tracking number</dt><dd className="break-all font-mono text-teal-300">{shipment.trackingNumber}</dd></div>
      </dl>
    )}
    {order.status === "PENDING" && !paid && !test && <p className="text-xs text-zinc-400">
      {order.testPaymentsAvailable ? "Complete the test payment before assigning a printer." : "This order is awaiting payment. Simulated payments are unavailable."}
    </p>}
    {order.status === "PENDING" && (paid || test) && <div className="space-y-2">
      {effectiveQuote && <p className="text-xs text-zinc-300">
        Accepted quotation from {effectiveQuote.printer?.user?.name || "your selected printer"}.
      </p>}
      <button type="button" disabled={busy} className="rounded-md border border-teal-500/40 px-3 py-2 text-xs text-teal-300 disabled:opacity-50" onClick={() => run(async () => {
        const rows = await api.get(`/matching/orders/${order.id}/candidates`);
        setCandidates(rows); setSelected(rows[0]?.userId || "");
      })}>{busy ? "Please wait..." : effectiveQuote ? "Load eligible printer" : "Find verified printers"}</button>
      {candidates && (candidates.length ? <div className="flex flex-wrap gap-2">
        <select aria-label="Select printer" value={selected} onChange={e => setSelected(e.target.value)} className="max-w-full rounded-md border border-zinc-700 bg-zinc-950 p-2 text-xs text-zinc-200">
          {candidates.map(p => <option key={p.userId} value={p.userId}>{p.user?.name || "Printer"} — {p.printerModel || "3D printer"}{p.distanceKm == null ? "" : " (approx. " + p.distanceKm + " km)"}</option>)}
        </select>
        <button type="button" disabled={busy || !selected} className="rounded-md bg-teal-400 px-3 py-2 text-xs font-semibold text-zinc-950 disabled:opacity-50" onClick={() => run(async () => {
          await api.post(`/orders/${order.id}/assign-printer`, { printerId: selected });
          await onRefresh();
        })}>Assign printer</button>
      </div> : <p className="text-xs text-amber-300">No eligible printer can be assigned on the current terms.</p>)}
      {effectiveQuote && <ReplacementPrinterOptions order={order} onRefresh={onRefresh} />}
    </div>}
    {order.status === "SHIPPED" && <button type="button" disabled={busy} className="button-primary" onClick={() => setConfirming(true)}>
      {test ? "Confirm test delivery" : "Confirm delivery"}
    </button>}
    {confirming && <ConfirmDialog title={test ? "Confirm simulated delivery?" : "Confirm delivery?"}
      detail={test ? "This completes the local demonstration order." : "Confirm that you received this order."}
      confirmLabel="Mark delivered" busy={busy} onClose={() => setConfirming(false)} onConfirm={() => run(async () => {
        await api.post(`/orders/${order.id}/confirm-delivery`); setConfirming(false); await onRefresh();
      })} />}
    {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
  </div>;
}
