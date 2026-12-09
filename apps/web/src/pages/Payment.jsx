import { formatINR, orderTotalINR } from "../lib/formatINR";
import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CheckCircle2, CreditCard, ArrowLeft } from "lucide-react";
import { api } from "../lib/api";

const methods = [["UPI", "UPI"], ["DEBIT_CARD", "Debit card"], ["CREDIT_CARD", "Credit card"]];
const money = (amount) => amount == null ? "Unavailable" : formatINR(amount);

export default function Payment() {
  const { orderId } = useParams();
  return <PaymentContent key={orderId} orderId={orderId} />;
}
function PaymentContent({ orderId }) {
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [method, setMethod] = useState("UPI");
  useEffect(() => {
    let active = true;
    api.get(`/orders/${encodeURIComponent(orderId)}`)
      .then(data => { if (active) setOrder(data); })
      .catch(err => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [orderId]);
  async function simulate() {
    if (paying || !order?.testPaymentsAvailable || order.payment || order.status !== "PENDING") return;
    setPaying(true); setError("");
    try {
      const payment = await api.post("/payments/test", { orderId, method });
      setOrder(prev => ({ ...prev, payment }));
    } catch (err) { setError(err.message); }
    finally { setPaying(false); }
  }
  const completed = order?.payment?.status === "SIMULATED_PAID";
  const due = order?.quote ? order.quote.totalPaise / 100 : order?.estimatedCost;
  const canPay = order?.testPaymentsAvailable && order.status === "PENDING" && !order.payment && due != null;
  return (
    <main className="min-h-screen bg-zinc-950 px-4 py-10 text-zinc-100">
      <div className="mx-auto max-w-3xl space-y-6">
        <Link to="/buyer/orders" className="flex items-center gap-2 text-sm text-teal-400"><ArrowLeft size={16} /> My Orders</Link>
        <header><p className="text-xs tracking-widest text-teal-400">POLYHUB / TEST PAYMENT</p><h1 className="mt-2 text-3xl font-bold">{completed ? "Test payment confirmation" : "Payment"}</h1></header>
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">Local payment simulation. No funds are collected.</p>
        {loading && <p>Loading order...</p>}
        {error && <p role="alert" className="text-red-400">{error}</p>}
        {order && <section className="space-y-5 rounded-xl border border-zinc-800 bg-zinc-900/50 p-6">
          <h2 className="text-xl font-semibold">{order.model?.title || "Your order"}</h2>
          <p className="break-all text-sm text-zinc-400">Order ID: {order.id}</p>
          <p className="text-sm text-zinc-400">Quantity: {order.quantity}</p>
          {order.quote && <p className="text-sm text-zinc-300">
            Original accepted quote · {order.quote.printer?.user?.name} · {order.quote.material}
          </p>}
          <div className="flex justify-between gap-3 border-t border-zinc-800 pt-4"><span>{completed ? "Original test receipt amount" : "Order total (INR)"}</span><strong className="text-xl text-teal-400">
            {money(completed ? order.payment.amount : due)}
          </strong></div>
          {order.fulfillmentQuote && <p className="text-sm text-zinc-300">Current fulfillment total {money(orderTotalINR(order))}. See My Orders for the replacement adjustment.</p>}
          {completed ? <div className="space-y-3 rounded-lg border border-teal-400/30 bg-teal-400/5 p-4">
            <p className="flex items-center gap-2 font-semibold text-teal-300"><CheckCircle2 size={22} /> Simulation successful</p>
            <p className="break-all text-sm">Test transaction: {order.payment.id}</p>
            <p className="text-sm text-zinc-400">This receipt is recorded as a test transaction.</p>
            <Link to="/buyer/orders" className="inline-block rounded-lg bg-teal-400 px-5 py-2 font-semibold text-zinc-950">View My Orders</Link>
          </div> : canPay ? <>
            <fieldset className="space-y-3"><legend className="mb-3 font-semibold">Simulated payment method</legend>
              {methods.map(([value, label]) => <label key={value} className="flex cursor-pointer items-center gap-3 rounded-lg border border-zinc-700 p-4"><input type="radio" name="method" value={value} checked={method === value} onChange={() => setMethod(value)} disabled={paying} /><CreditCard size={18} className="text-teal-400" />{label} (test)</label>)}
            </fieldset>
            <button type="button" onClick={simulate} disabled={paying} className="w-full rounded-lg bg-teal-400 py-3 font-semibold text-zinc-950 hover:bg-teal-300 disabled:opacity-50">{paying ? "Recording test payment..." : "Simulate payment"}</button>
          </> : <p className="text-sm text-zinc-400">{order.testPaymentsAvailable
            ? "This order is no longer awaiting test payment." : "Test payments are unavailable for this order."}</p>}
        </section>}
      </div>
    </main>
  );
}
