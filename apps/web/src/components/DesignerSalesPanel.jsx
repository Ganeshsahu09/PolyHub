import React, { useEffect, useState } from "react";
import { api } from "../lib/api";
import { orderStatusLabel, orderStatusLabels } from "../lib/orderStatus";
import { formatINR, orderTotalINR } from "../lib/formatINR";

const money = formatINR;
const date = value => new Date(value).toLocaleDateString("en-IN");
const paymentStatus = order => order.payment?.status || "REQUIRES_PAYMENT";

function fulfillmentStatus({ status, printJob, deliveredAt }) {
  if (status === "DISPUTED" && printJob?.qualityResult === "FAILED") {
    return { label: "Inspection failed", at: printJob.inspectedAt };
  }
  const dates = {
    PRINT_COMPLETED: printJob?.completedAt,
    QUALITY_PASSED: printJob?.inspectedAt,
    PACKAGED: printJob?.packagedAt,
    SHIPPED: printJob?.shipment?.dispatchedAt,
    DELIVERED: deliveredAt,
  };
  const label = status === "SHIPPED" && !printJob?.shipment ? "Shipped" : orderStatusLabel(status);
  return { label, at: dates[status] };
}

export default function DesignerSalesPanel() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [filter, setFilter] = useState("ALL");
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    api.get("/catalog/my-sales").then(data => {
      if (!Array.isArray(data)) throw new Error("Unexpected sales response");
      if (active) setOrders(data);
    }).catch(err => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);
  const paid = orders.filter(o => paymentStatus(o) === "PAID");
  const allocated = paid.reduce((sum, o) => sum + Math.round(Number(o.payment.designerPayout || 0) * 100), 0) / 100;
  const visible = orders.filter(o => filter === "ALL" || o.status === filter);
  const stats = [["Total orders", orders.length], ["Paid orders", paid.length],
    ["Simulated payments", orders.filter(o => paymentStatus(o) === "SIMULATED_PAID").length], ["Designer allocation", money(allocated)]];
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-semibold">Sales & Orders</h2><p className="text-sm text-zinc-500">Orders for your own models, including archived models.</p></div>
        <button onClick={() => setReload(n => n + 1)} disabled={loading} className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-teal-300 disabled:opacity-50">Refresh</button>
      </div>
      {loading ? <p className="text-zinc-400">Loading orders...</p> : error ? <p role="alert" className="text-red-400">{error}</p> : <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {stats.map(([label, value]) => <div key={label} className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4"><p className="text-xs text-zinc-400">{label}</p><p className="mt-2 text-xl font-semibold text-teal-300">{value}</p></div>)}
        </div>
        <p className="text-xs text-zinc-500">Designer allocation uses PAID records only. It is not a confirmed bank payout. Unpaid and simulated payments are excluded.</p>
        <label className="flex items-center gap-3 text-sm text-zinc-400">Order status <select value={filter} onChange={e => setFilter(e.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-900 p-2 text-zinc-200">
          <option value="ALL">All statuses</option>
          {Object.entries(orderStatusLabels).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
        </select></label>
        {visible.length === 0 ? <p className="rounded-lg border border-dashed border-zinc-800 p-6 text-center text-zinc-500">No matching orders yet.</p> : <div className="overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full text-left text-sm"><thead className="bg-zinc-900 text-xs text-zinc-400"><tr>{["Order / Date", "Model", "Qty", "Order total", "Order status", "Payment"].map(h => <th key={h} className="whitespace-nowrap p-3">{h}</th>)}</tr></thead>
          <tbody>{visible.map(o => {
            const { label, at } = fulfillmentStatus(o);
            const total = orderTotalINR(o);
            return <tr key={o.id} className="border-t border-zinc-800">
              <td className="p-3"><span title={o.id} className="font-mono text-xs">{o.id.slice(0, 8)}</span><p className="text-xs text-zinc-500">{date(o.createdAt)}</p></td>
              <td className="p-3">{o.model?.title || "Model"}{o.isDemo && <span className="block text-xs text-amber-300">Demo order</span>}</td>
              <td className="p-3">{o.quantity}</td>
              <td className="whitespace-nowrap p-3 text-teal-300">
                {total == null ? "Not set" : money(total)}
                {o.fulfillmentQuote && <p className="text-xs text-zinc-400">Accepted replacement</p>}
              </td>
              <td className="p-3 text-xs">{label}{at && <time dateTime={at} className="block text-zinc-500">{date(at)}</time>}</td>
              <td className="p-3 text-xs">{paymentStatus(o).replaceAll("_", " ")}</td>
            </tr>;
          })}</tbody></table>
        </div>}
      </>}
    </section>
  );
}
