import { formatINR } from "../lib/formatINR";
import { orderStatusLabel } from "../lib/orderStatus";
import { adminDate, label, paise } from "../lib/adminFormat";

const lines = {
  partMaterial: "Part material", supportMaterial: "Support material", waste: "Waste allowance",
  electricity: "Electricity", machine: "Machine usage", labour: "Labour", designerRoyalty: "Designer royalty",
  platformCommission: "Platform commission", delivery: "Delivery",
};

function Amounts({ rows, format = formatINR }) {
  return <dl className="mt-2 space-y-1">
    {rows.map(([name, amount]) => <div key={name} className="flex justify-between gap-4">
      <dt>{name}</dt><dd className="whitespace-nowrap font-medium text-zinc-100">{format(amount)}</dd>
    </div>)}
  </dl>;
}

function AcceptedQuote({ quote, title }) {
  if (!quote) return null;
  return <section className="rounded-lg border border-zinc-800 p-4">
    <h4 className="font-medium text-zinc-100">{title}</h4>
    <p className="mt-1">{quote.printer?.user.name} · {quote.material} · {quote.quantity} unit(s) · {quote.scalePercent}% scale</p>
    <Amounts format={paise} rows={[
      ...Object.entries(quote.lines).map(([key, value]) => [lines[key], value]),
      ["Total", quote.totalPaise],
      ["Designer allocation", quote.designerPayoutPaise],
      ["Printer allocation", quote.printerPayoutPaise],
      ["Platform allocation", quote.platformFeePaise],
    ]} />
  </section>;
}

export default function AdminOrderDetail({ order, onDecision }) {
  const job = order.printJob;
  const payment = order.payment;
  const simulated = payment?.status === "SIMULATED_PAID";
  const timeline = [
    ["Order placed", order.createdAt], ["Printer assigned", job?.assignedAt],
    ["Job accepted", job?.acceptedAt], ["Printing started", job?.startedAt],
    ["Printing completed", job?.completedAt], ["Quality inspected", job?.inspectedAt],
    ["Packaged", job?.packagedAt], ["Dispatched", job?.shipment?.dispatchedAt], ["Delivered", order.deliveredAt],
  ];
  return <div className="space-y-5 text-sm text-zinc-400">
    <header>
      <h3 className="text-lg font-semibold text-zinc-100">{order.model?.title}</h3>
      <p>{order.buyer?.name} · {order.quantity} unit(s) · {orderStatusLabel(order.status)}</p>
      {order.isDemo && <p className="text-amber-300">Demonstration order</p>}
      <p className="mt-1 break-all font-mono text-xs">{order.id}</p>
    </header>
    <div className="grid gap-4 md:grid-cols-2">
      <section className="rounded-lg border border-zinc-800 p-4">
        <h4 className="font-medium text-zinc-100">Manufacturing and delivery</h4>
        {job?.printer && <p>Printer owner {job.printer.user.name}</p>}
        <ol className="my-3 space-y-1">
          {timeline.map(([stage, timestamp]) => <li key={stage} className="flex items-center justify-between gap-3">
            <span className={timestamp ? "text-teal-300" : ""}>{stage}</span><span>{adminDate(timestamp)}</span>
          </li>)}
        </ol>
        {job?.qualityResult && <p>Quality result · {label(job.qualityResult)}</p>}
        {job?.inspectionNotes && <p className="whitespace-pre-wrap">Inspection notes · {job.inspectionNotes}</p>}
        {job?.failureReason && <p className="whitespace-pre-wrap text-rose-300">Failure reason · {job.failureReason}</p>}
        {job?.shipment && <p className="break-words">Shipment · {job.shipment.courierName} · {job.shipment.trackingNumber}</p>}
        {order.declinedAssignments.length > 0 && <div className="mt-3">
          <h5 className="font-medium text-zinc-100">Declined assignments</h5>
          <ul>{order.declinedAssignments.map((assignment, index) => <li key={index}>
            {assignment.printer.user.name} · Assigned {adminDate(assignment.assignedAt)} · Declined {adminDate(assignment.declinedAt)}
          </li>)}</ul>
        </div>}
      </section>
      <section className="rounded-lg border border-zinc-800 p-4">
        <h4 className="font-medium text-zinc-100">Payment record</h4>
        {payment ? <>
          <p className={simulated ? "text-amber-300" : "text-zinc-300"}>{label(payment.status)} · {adminDate(payment.createdAt)}</p>
          <Amounts rows={[[simulated ? "Simulated amount" : "Recorded amount", payment.amount]]} />
          {payment.status === "PAID" && <Amounts rows={[
            ["Designer allocation", payment.designerPayout], ["Printer allocation", payment.printerPayout],
            ["Platform allocation", payment.platformFee],
          ]} />}
        </> : <p>No payment record</p>}
        {!order.quote && <Amounts rows={[["Historical estimate", order.estimatedCost], ["Historical final cost", order.finalCost]]} />}
      </section>
    </div>
    <div className="grid gap-4 md:grid-cols-2">
      <AcceptedQuote quote={order.quote} title="Original accepted quotation" />
      {order.quoteRevisions.map((revision) => <AcceptedQuote key={revision.revision} quote={revision.quote}
        title={"Replacement " + revision.revision + " · " + adminDate(revision.acceptedAt)
          + " · " + (revision.simulated ? "Simulated adjustment " : "Adjustment ") + paise(revision.adjustmentPaise)} />)}
      {order.fulfillmentQuote && order.fulfillmentQuote.id !== order.quote?.id
        && !order.quoteRevisions.some((revision) => revision.quote?.id === order.fulfillmentQuote.id)
        && <AcceptedQuote quote={order.fulfillmentQuote} title="Current fulfillment quotation" />}
    </div>
    {order.status === "DISPUTED" && <section className="rounded-lg border border-zinc-800 p-4">
      <h4 className="font-medium text-zinc-100">Dispute decision</h4>
      {order.disputeResolution ? <div className="mt-2">
        <p className="text-teal-300">{label(order.disputeResolution.decision)}</p>
        <p className="whitespace-pre-wrap">{order.disputeResolution.reason}</p>
        <p>{order.disputeResolution.actor.name} · {adminDate(order.disputeResolution.createdAt)}</p>
      </div> : <button type="button" className="mt-2 rounded-md border border-teal-500/50 px-3 py-2 text-teal-200" onClick={onDecision}>
        Document a decision
      </button>}
    </section>}
  </div>;
}
