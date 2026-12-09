import { formatINR, orderTotalINR } from "../lib/formatINR";
import { orderStatusLabel } from "../lib/orderStatus";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Package, X, ExternalLink, AlertCircle } from "lucide-react";
import { useMyOrders } from "../hooks/useMyOrders";
import OrderTracking from "../components/OrderTracking";
import ConfirmDialog from "../components/ConfirmDialog";
import StatusPanel from "../components/StatusPanel";

const STATUS_STYLES = {
  PENDING: "bg-zinc-800 text-zinc-300",
  MATCHED: "bg-sky-400/10 text-sky-300 ring-1 ring-inset ring-sky-400/30",
  PRINTING: "bg-amber-400/10 text-amber-300 ring-1 ring-inset ring-amber-400/30",
  PRINT_COMPLETED: "bg-teal-400/10 text-teal-300",
  QUALITY_PASSED: "bg-teal-400/10 text-teal-300",
  PACKAGED: "bg-teal-400/10 text-teal-300",
  SHIPPED: "bg-teal-400/10 text-teal-300 ring-1 ring-inset ring-teal-400/30",
  DELIVERED: "bg-teal-400/20 text-teal-200 ring-1 ring-inset ring-teal-400/40",
  CANCELLED: "bg-zinc-800 text-zinc-500",
  DISPUTED: "bg-red-400/10 text-red-300 ring-1 ring-inset ring-red-400/30",
};

function StatusBadge({ status, shipment }) {
  return (
    <span
      className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-medium ${
        STATUS_STYLES[status] || "bg-zinc-800 text-zinc-400"
      }`}
    >
      {status === "SHIPPED" && !shipment ? "Shipped" : orderStatusLabel(status)}
    </span>
  );
}

function OrderRow({ order, onCancel, cancelling, onRefresh }) {
  const total = orderTotalINR(order);
  const paid = order.payment?.status === "PAID";
  const simulated = order.payment?.status === "SIMULATED_PAID";

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-4 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate text-sm font-medium text-zinc-100">
            {order.model?.title || "Untitled model"}
          </p>
          {order.isDemo && <p className="text-xs text-amber-300">Demonstration order</p>}
          <StatusBadge status={order.status} shipment={order.printJob?.shipment} />
        </div>
        <p className="mt-1 text-xs text-zinc-500">
          Qty {order.quantity} ·{" "}
          {total != null ? formatINR(total) : "—"} ·{" "}
          {simulated ? (
            <span className="text-teal-400">Test payment complete</span>
          ) : paid ? (
            <span className="text-teal-400">Paid</span>
          ) : (
            <span className="text-amber-400">Unpaid</span>
          )}
        </p>
        <p className="mt-0.5 font-mono text-[11px] text-zinc-600">
          {new Date(order.createdAt).toLocaleDateString(undefined, {
            year: "numeric",
            month: "short",
            day: "numeric",
          })}{" "}
          · {order.id.slice(0, 8)}
        </p>
        <OrderTracking order={order} onRefresh={onRefresh} />
      </div>

      <div className="flex flex-wrap shrink-0 items-center gap-2">
        {order.model?.id && (
          <Link
            to={`/buyer/model/${order.model.id}`}
            className="flex items-center gap-1 rounded-md border border-zinc-800 px-3 py-1.5 text-xs text-zinc-400 hover:border-teal-400/40 hover:text-teal-300"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            View model
          </Link>
        )}
        {simulated || (order.status === "PENDING" && !order.payment && order.testPaymentsAvailable) ? (
          <Link to={`/buyer/payment/${order.id}`} className="rounded-md bg-teal-400 px-3 py-1.5 text-xs font-semibold text-zinc-950">
            {simulated ? "Test receipt" : "Test payment"}
          </Link>
        ) : null}
        {order.status === "PENDING" && (!order.payment || simulated) && (
          <button
            onClick={() => onCancel(order.id)}
            disabled={cancelling}
            className="flex items-center gap-1 rounded-md border border-zinc-800 px-3 py-1.5 text-xs text-zinc-400 hover:border-red-500/30 hover:text-red-400 disabled:opacity-50"
          >
            <X className="h-3.5 w-3.5" />
            {cancelling ? "Cancelling..." : "Cancel"}
          </button>
        )}
      </div>
    </div>
  );
}

export default function BuyerOrders() {
  const { orders, loading, error, cancelOrder, cancellingId, cancelError, refresh } = useMyOrders();
  const [confirming, setConfirming] = useState(null);
  const [stage, setStage] = useState("");
  const visible = stage ? orders.filter(order => order.status === stage) : orders;

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950">
        <p role="status" className="text-sm text-zinc-400">Loading your orders…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="site-width py-12"><StatusPanel kind="error" title="Could not load your orders" detail={error} action={refresh} /></div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 px-4 py-10 font-sans text-zinc-100 antialiased sm:px-6 lg:px-10">
      <div className="mx-auto max-w-3xl">
        <h1 className="text-xl font-semibold tracking-tight text-zinc-50">My Orders</h1>
        <p className="mt-1 mb-6 text-sm text-zinc-500">
          Everything you've ordered on PolyHub, most recent first.
        </p>
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <label className="text-sm text-zinc-300">Order status
            <select className="control ml-2" value={stage} onChange={event => setStage(event.target.value)}>
              <option value="">All statuses</option>
              {[...new Set(orders.map(order => order.status))].map(status => <option key={status} value={status}>{orderStatusLabel(status)}</option>)}
            </select>
          </label>
          <button onClick={refresh} className="button-secondary">Refresh order status</button>
        </div>

        {cancelError && (
          <div className="mb-4 flex items-center gap-2.5 rounded-lg border border-red-500/20 bg-red-500/[0.05] px-4 py-3 text-xs text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {cancelError}
          </div>
        )}

        {orders.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/20 px-5 py-16 text-center">
            <Package className="h-6 w-6 text-zinc-600" />
            <p className="text-sm text-zinc-500">You haven't placed any orders yet</p>
            <Link
              to="/buyer"
              className="mt-2 rounded-md bg-teal-400 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-teal-300"
            >
              Browse models
            </Link>
          </div>
        ) : visible.length === 0 ? <StatusPanel title="No orders match this status" /> : (
          <div className="space-y-3">
            {visible.map((order) => (
              <OrderRow
                key={order.id}
                order={order}
                onCancel={setConfirming}
                onRefresh={refresh}
                cancelling={cancellingId === order.id}
              />
            ))}
          </div>
        )}
        {confirming && <ConfirmDialog title="Cancel this order?" detail="This closes the pending order and prevents printer assignment."
          confirmLabel="Cancel order" busy={Boolean(cancellingId)} onClose={() => setConfirming(null)}
          onConfirm={async () => { await cancelOrder(confirming); setConfirming(null); }} />}
      </div>
    </div>
  );
}
