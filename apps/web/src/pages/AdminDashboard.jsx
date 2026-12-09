import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import AdminOrderDetail from "../components/AdminOrderDetail";
import PreviewButton from "../components/model-preview/PreviewButton";
import { useAdminDashboard } from "../hooks/useAdminDashboard";
import { api } from "../lib/api";
import { formatINR, orderTotalINR } from "../lib/formatINR";
import { adminDate, label } from "../lib/adminFormat";
import { orderStatusLabel, orderStatusLabels } from "../lib/orderStatus";

const roles = ["BUYER", "DESIGNER", "PRINTER_OWNER", "ADMIN"];
const paymentStatuses = ["REQUIRES_PAYMENT", "PAID", "SIMULATED_PAID", "FAILED", "REFUNDED"];
const verificationStatuses = ["PENDING", "APPROVED", "REJECTED", "REVOKED"];
const auditActions = [
  "ADMIN_BOOTSTRAPPED", "USER_SUSPENDED", "USER_REACTIVATED", "MODEL_FLAGGED", "MODEL_UNFLAGGED",
  "VERIFICATION_SUBMITTED", "VERIFICATION_APPROVED", "VERIFICATION_REJECTED", "VERIFICATION_REVOKED",
  "VERIFICATION_INVALIDATED", "DISPUTE_DECIDED", "COMMISSION_UPDATED",
];

const views = {
  overview: { title: "Overview" },
  users: { title: "Users", search: "Name or email", filters: [["role", "Role", roles], ["state", "Account status", ["ACTIVE", "SUSPENDED"]]] },
  models: { title: "Models", search: "Title, category or designer", filters: [["status", "Listing status", ["LIVE", "DRAFT", "FLAGGED", "ARCHIVED"]]] },
  verifications: { title: "Verification requests", search: "Printer owner name", filters: [["status", "Request status", verificationStatuses]] },
  printers: { title: "Verified printers", search: "Printer model or owner" },
  orders: {
    title: "Orders", search: "Order ID, model or buyer",
    filters: [["status", "Order stage", Object.keys(orderStatusLabels), orderStatusLabel], ["payment", "Payment status", paymentStatuses]],
  },
  disputes: {
    title: "Disputes", endpoint: "orders/disputed", search: "Order ID, model or buyer",
    filters: [["dispute", "Decision status", ["OPEN", "DECIDED"]], ["payment", "Payment status", paymentStatuses]],
  },
  policy: { title: "Commission" },
  audit: { title: "Audit log", search: "Actor name or target ID", filters: [["action", "Action", auditActions]] },
};

const field = "rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus-visible:outline-teal-400";
const button = "rounded-md border border-zinc-700 px-3 py-2 text-sm font-medium text-teal-200 hover:border-teal-400 disabled:opacity-50";
const panel = "rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 sm:p-5";
const errorStyle = "rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200";
const initials = { search: "", page: "1", pageSize: "15" };

function StatGroup({ title, rows }) {
  return <section className={panel}>
    <h2 className="mb-3 font-semibold text-zinc-100">{title}</h2>
    <dl className="space-y-2 text-sm">
      {rows.map(([name, value]) => <div key={name} className="flex justify-between gap-3">
        <dt className="text-zinc-400">{name}</dt><dd className="text-right text-zinc-100">{value}</dd>
      </div>)}
    </dl>
  </section>;
}

function Overview({ data }) {
  const { realPayments: real, simulatedPayments: simulated } = data;
  const minutes = (value) => value == null ? "Unavailable" : Number(value).toFixed(1) + " min";
  return <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
    <StatGroup title="Accounts" rows={[
      ["Total accounts", data.users], ["Buyers", data.roles.BUYER ?? 0], ["Designers", data.roles.DESIGNER ?? 0],
      ["Printer owners", data.roles.PRINTER_OWNER ?? 0], ["Suspended accounts", data.suspended],
    ]} />
    <StatGroup title="Catalog" rows={["LIVE", "DRAFT", "FLAGGED", "ARCHIVED"].map((status) => [
      status === "LIVE" ? "Published models" : label(status), data.models[status] ?? 0,
    ])} />
    <StatGroup title="Orders by stage" rows={[
      ["Total orders", Object.values(data.orders).reduce((sum, count) => sum + count, 0)],
      ...Object.entries(data.orders).map(([status, count]) => [orderStatusLabel(status), count]),
    ]} />
    <StatGroup title="Manufacturing performance" rows={[
      ["Manufacturing jobs", data.jobs], ["Failed jobs", data.failed], ["Declined assignments", data.declined],
      ["Measured jobs with paid orders", data.measuredJobs], ["Average actual run time", minutes(data.averageActualMinutes)],
      ["Average predicted run time", minutes(data.averagePredictedMinutes)], ["Pending verifications", data.pendingVerification],
      ["Undecided disputes", data.undecidedDisputes],
    ]} />
    <StatGroup title="Recorded real payments" rows={[
      ["Paid transactions", real.count], ["Gross amount", formatINR(real.amount ?? 0)],
      ["Designer allocations", formatINR(real.designerPayout ?? 0)], ["Printer allocations", formatINR(real.printerPayout ?? 0)],
      ["Platform allocations", formatINR(real.platformFee ?? 0)],
    ]} />
    <StatGroup title="Simulated payments" rows={[
      ["Simulated transactions", simulated.count], ["Simulated amount", formatINR(simulated.amount ?? 0)],
    ]} />
  </div>;
}

function PrinterSpecifications({ scope, radius, capacity }) {
  const hasSize = [scope.buildVolumeXMm, scope.buildVolumeYMm, scope.buildVolumeZMm].every((axis) => axis != null);
  return <dl className="mt-2 grid gap-1 text-sm text-zinc-400 sm:grid-cols-2">
    <div><dt className="inline text-zinc-300">Equipment</dt> <dd className="inline">{scope.printerModel || "Unspecified"}</dd></div>
    <div><dt className="inline text-zinc-300">Build volume</dt> <dd className="inline">{hasSize ? [scope.buildVolumeXMm, scope.buildVolumeYMm, scope.buildVolumeZMm].join(" × ") + " mm" : "Unspecified"}</dd></div>
    <div><dt className="inline text-zinc-300">Materials</dt> <dd className="inline">{scope.materials.join(", ") || "Unspecified"}</dd></div>
    <div><dt className="inline text-zinc-300">Service point</dt> <dd className="inline">{scope.latitude == null || scope.longitude == null ? "Unspecified" : scope.latitude + ", " + scope.longitude}</dd></div>
    <div><dt className="inline text-zinc-300">Service radius</dt> <dd className="inline">{radius != null ? radius + " km" : "Unspecified"}</dd></div>
    <div><dt className="inline text-zinc-300">Job capacity</dt> <dd className="inline">{capacity ?? "Unspecified"}</dd></div>
  </dl>;
}

function Record({ title, status, actions, children }) {
  return <article className={panel}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="break-words font-semibold text-zinc-100">{title}</h3>
        {status && <p className="mt-1 text-sm text-teal-300">{status}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
    <div className="mt-2 break-words text-sm text-zinc-400">{children}</div>
  </article>;
}

function Confirmation({ action, onCancel, onComplete }) {
  const [reason, setReason] = useState("");
  const [decision, setDecision] = useState("NO_ACTION");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    if (busy || !reason.trim()) return;
    setBusy(true);
    setError("");
    try {
      await action.submit(reason.trim(), decision);
      onComplete(action.success);
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  }
  return <dialog ref={(element) => { if (element && !element.open) element.showModal(); }}
    onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }}
    className="m-auto w-[min(90vw,32rem)] rounded-xl border border-zinc-700 bg-zinc-950 p-5 text-zinc-100 backdrop:bg-black/75">
    <form onSubmit={submit} className="space-y-4">
      <h2 className="text-lg font-semibold">{action.title}</h2>
      {action.detail && <p className="text-sm text-zinc-400">{action.detail}</p>}
      {action.dispute && <label className="block text-sm">Decision
        <select className={"mt-1 w-full " + field} value={decision} onChange={(event) => setDecision(event.target.value)}>
          <option value="NO_ACTION">No action</option>
          <option value="REPRINT_RECOMMENDED">Recommend a reprint</option>
          <option value="REFUND_RECOMMENDED">Recommend a refund</option>
        </select>
      </label>}
      <label className="block text-sm">Reason
        <textarea className={"mt-1 w-full " + field} value={reason} onChange={(event) => setReason(event.target.value)} required maxLength={500} rows={3} />
      </label>
      {error && <p role="alert" className={errorStyle}>{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className={button} disabled={busy} onClick={onCancel}>Cancel</button>
        <button type="submit" className={button} disabled={busy || !reason.trim()}>{busy ? "Saving…" : "Confirm"}</button>
      </div>
    </form>
  </dialog>;
}

function Commission({ policy, onAction }) {
  const [percent, setPercent] = useState(policy ? String(policy.commissionBps / 100) : "");
  const valid = /^\d{1,3}(?:\.\d{1,2})?$/.test(percent) && Number(percent) <= 100;
  return <form className={panel + " max-w-lg space-y-3"} onSubmit={(event) => {
    event.preventDefault();
    if (!valid) return;
    const [whole, decimal = ""] = percent.split(".");
    const commissionBps = Number(whole) * 100 + Number(decimal.padEnd(2, "0"));
    onAction({
      title: "Set platform commission to " + percent + "%",
      detail: "This rate applies to new quotations. Previously accepted prices and allocations are preserved.",
      submit: (reason) => api.put("/manufacturing/policy", { commissionBps, reason }),
      success: "Commission updated.",
    });
  }}>
    <h2 className="font-semibold">Platform commission</h2>
    <p className="text-sm text-zinc-400">Current rate {policy ? policy.commissionBps / 100 + "%" : "Unconfigured"}</p>
    <label className="block text-sm">Commission percentage
      <input className={"ml-2 max-w-36 " + field} inputMode="decimal" required value={percent} onChange={(event) => setPercent(event.target.value)} />
    </label>
    <button className={button} disabled={!valid}>Review change</button>
  </form>;
}

function Records({ tab, items, onAction, onOrder, onError }) {
  const [downloading, setDownloading] = useState(null);
  async function download(item) {
    setDownloading(item.id);
    onError("");
    try {
      const blob = await api.download("/admin/verifications/" + item.id + "/evidence");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "printer-evidence." + ({ "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg" }[item.evidenceMime]);
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) {
      onError(failure.message);
    } finally {
      setDownloading(null);
    }
  }
  return <div className="space-y-3">{items.map((item) => {
    if (tab === "users") {
      const accountRoles = item.roles.map((entry) => entry.role);
      const action = item.suspendedAt ? "reactivate" : "suspend";
      return <Record key={item.id} title={item.name} status={item.suspendedAt ? "Suspended" : "Active"} actions={!accountRoles.includes("ADMIN") &&
        <button className={button} onClick={() => onAction({
          title: label(action) + " " + item.name + "?",
          detail: action === "suspend" ? "Existing sessions will lose access to protected operations." : "The account can sign in again.",
          submit: (reason) => api.patch("/admin/users/" + item.id + "/state", { action, reason }),
          success: "Account " + (action === "suspend" ? "suspended." : "reactivated."),
        })}>{label(action)}</button>}>
        <p>{item.email} · {accountRoles.map(label).join(", ")}{item.demoKey && " · Demonstration"}</p><p>Joined {adminDate(item.createdAt)}</p>
      </Record>;
    }
    if (tab === "models") {
      const action = item.status === "FLAGGED" ? "unflag" : "flag";
      return <Record key={item.id} title={item.title} status={label(item.status)} actions={item.status !== "ARCHIVED" && <>
        {item.status === "LIVE" && <PreviewButton model={item} path={"/models/" + item.id} className={button} />}
        <button className={button} onClick={() => onAction({
          title: label(action) + " " + item.title + "?",
          detail: action === "flag" ? "The model will be hidden from the marketplace. Existing orders are preserved." : "The model returns to its stored listing status.",
          submit: (reason) => api.patch("/admin/models/" + item.id + "/flag", { action, reason }),
          success: "Listing moderation updated.",
        })}>{label(action)}</button></>}>
        {item.designer?.user.name} · {item.category} · {item._count.orders} order(s)
      </Record>;
    }
    if (tab === "orders" || tab === "disputes") {
      return <Record key={item.id} title={item.model?.title} status={orderStatusLabel(item.status)}
        actions={<button className={button} onClick={() => onOrder(item.id)}>View order</button>}>
        <p>{item.buyer?.name} · {item.quantity} unit(s) · {label(item.payment?.status)} · {formatINR(orderTotalINR(item))}</p>
        {item.isDemo && <p className="text-amber-300">Demonstration order</p>}
        {item.printJob?.failureReason && <p className="text-rose-300">{item.printJob.failureReason}</p>}
        {tab === "disputes" && <p>{item.disputeResolution ? label(item.disputeResolution.decision) : "Awaiting decision"}</p>}
        <p className="mt-1 break-all font-mono text-xs">{item.id}</p>
      </Record>;
    }
    if (tab === "verifications") {
      return <Record key={item.id} title={item.printer.user.name} status={label(item.status)} actions={<>
        <button className={button} disabled={downloading !== null} onClick={() => download(item)}>{downloading === item.id ? "Downloading…" : "Download evidence"}</button>
        {item.status === "PENDING" && ["approve", "reject"].map((action) => (
          <button key={action} className={button} onClick={() => onAction({
            title: label(action) + " verification for " + item.printer.user.name + "?",
            submit: (reason) => api.post("/admin/verifications/" + item.id + "/review", { action, reason }),
            success: action === "approve" ? "Printer approved." : "Request rejected.",
          })}>{label(action)}</button>
        ))}
      </>}>
        <PrinterSpecifications scope={item.profileSnapshot.scope} radius={item.profileSnapshot.serviceRadiusKm} capacity={item.profileSnapshot.maxActiveJobs} />
        <p className="mt-2">Submitted {adminDate(item.createdAt)} · {(item.evidenceBytes / 1024).toFixed(1)} KB evidence</p>
        <p className="whitespace-pre-wrap">{item.note}</p>
        {item.printer.user.suspendedAt && <p className="text-amber-300">Owner account suspended</p>}
        {item.reviewReason && <p className="mt-2 whitespace-pre-wrap">{item.reviewer?.name} · {adminDate(item.reviewedAt)} · {item.reviewReason}</p>}
        {item.revocationReason && <p className="mt-1 whitespace-pre-wrap">Revoked {adminDate(item.revokedAt)} · {item.revocationReason}</p>}
      </Record>;
    }
    if (tab === "printers") {
      return <Record key={item.id} title={item.owner.name} status={item.owner.suspendedAt ? "Verified · Owner suspended" : "Verified"}
        actions={<button className={button} onClick={() => onAction({
          title: "Revoke verification for " + item.owner.name + "?",
          detail: "Revocation blocks new matches and assignments. Existing jobs stay with the assigned owner.",
          submit: (reason) => api.post("/admin/printers/" + item.id + "/revoke", { reason }),
          success: "Printer verification revoked.",
        })}>Revoke verification</button>}>
        <PrinterSpecifications scope={item.scope} radius={item.serviceRadiusKm} capacity={item.maxActiveJobs} />
      </Record>;
    }
    return <Record key={item.id} title={label(item.action)} status={adminDate(item.createdAt)}>
      <p>{item.actor.name} · {item.targetType} · <span className="break-all font-mono text-xs">{item.targetId}</span></p>
      <p className="whitespace-pre-wrap">{item.reason}</p>
      {item.action === "COMMISSION_UPDATED" && item.details && <p>
        {item.details.before == null ? "Unconfigured" : item.details.before / 100 + "%"} → {item.details.after / 100}%
      </p>}
    </Record>;
  })}</div>;
}

function Dashboard() {
  const [tab, setTab] = useState("overview");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState(initials);
  const [orderId, setOrderId] = useState(null);
  const [action, setAction] = useState(null);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [revision, setRevision] = useState(0);
  const view = views[tab];
  const endpoint = tab === "overview" ? "/admin/analytics" : tab === "policy" ? "/manufacturing/policy" : "/admin/" + (view.endpoint ?? tab);
  const params = new URLSearchParams(Object.entries(query).filter(([, value]) => value));
  const list = useAdminDashboard(orderId ? null : endpoint, view.search ? params.toString() : "", revision);
  const detail = useAdminDashboard(orderId ? "/admin/orders/" + orderId : null, "", revision);

  function refresh() { setRevision((previous) => previous + 1); }
  function switchTab(next) {
    setTab(next);
    setSearch("");
    setQuery(initials);
    setOrderId(null);
    setNotice("");
    setActionError("");
  }

  const result = orderId ? detail : list;
  const lastPage = list.data?.pageSize ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;
  return <main className="mx-auto min-h-screen max-w-7xl space-y-5 px-4 py-8 text-zinc-100 sm:px-6">
    <header className="flex items-center gap-3">
      <ShieldCheck className="text-teal-400" aria-hidden="true" />
      <h1 className="text-2xl font-semibold">Admin dashboard</h1>
    </header>
    <nav aria-label="Admin sections" className="flex max-w-full gap-2 overflow-x-auto py-1 sm:flex-wrap">
      {Object.entries(views).map(([key, entry]) => <button key={key} type="button"
        aria-pressed={key === tab} onClick={() => switchTab(key)}
        className={button + " shrink-0" + (key === tab ? " border-teal-400 bg-teal-400/10" : "")}>{entry.title}</button>)}
    </nav>
    <div className="flex flex-wrap items-center justify-between gap-2">
      {orderId ? <button className={button} onClick={() => { setOrderId(null); setNotice(""); }}>Back to {view.title.toLowerCase()}</button>
        : <h2 className="text-lg font-semibold">{view.title}</h2>}
      <button className={button} onClick={refresh}>Refresh</button>
    </div>
    {!orderId && view.search && <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
      event.preventDefault();
      setQuery({ ...query, search: search.trim(), page: "1" });
    }}>
      <label className="grid gap-1 text-sm">Search
        <input className={field} placeholder={view.search} maxLength={120} value={search} onChange={(event) => setSearch(event.target.value)} />
      </label>
      {(view.filters ?? []).map(([key, heading, choices, format = label]) => (
        <label key={key} className="grid gap-1 text-sm">{heading}
          <select className={field} value={query[key] ?? ""} onChange={(event) => setQuery({ ...query, [key]: event.target.value, page: "1" })}>
            <option value="">All</option>
            {choices.map((choice) => <option key={choice} value={choice}>{format(choice)}</option>)}
          </select>
        </label>
      ))}
      <button className={button}>Apply search</button>
      {(query.search || (view.filters ?? []).some(([key]) => query[key])) &&
        <button type="button" className={button} onClick={() => { setSearch(""); setQuery(initials); }}>Clear filters</button>}
    </form>}
    {notice && <p role="status" className="text-sm text-teal-300">{notice}</p>}
    {(result.error || actionError) && <p role="alert" className={errorStyle}>{result.error || actionError}</p>}
    {result.loading && <p role="status" className="text-sm text-zinc-400">Loading {orderId ? "order" : view.title.toLowerCase()}…</p>}
    {!result.loading && !result.error && (orderId ? detail.data && <AdminOrderDetail order={detail.data} onDecision={() => setAction({
      title: "Document dispute decision",
      detail: "The decision is recorded for review. No refund, settlement or replacement job is initiated.",
      dispute: true,
      submit: (reason, decision) => api.post("/admin/orders/" + orderId + "/dispute-decision", { decision, reason }),
      success: "Dispute decision recorded.",
    })} /> : tab === "overview" ? list.data && <Overview data={list.data} />
      : tab === "policy" ? <Commission key={revision} policy={list.data} onAction={setAction} />
        : list.data && <>
          {list.data.items.length ? <Records tab={tab} items={list.data.items} onAction={setAction}
            onOrder={setOrderId} onError={setActionError} /> : <p className="py-8 text-sm text-zinc-400">No records match the current filters.</p>}
          <div className="flex flex-wrap items-center gap-3 text-sm text-zinc-400">
            <span>{list.data.total} records · Page {list.data.page} of {lastPage}</span>
            <button className={button} disabled={list.data.page <= 1} onClick={() => setQuery({ ...query, page: String(list.data.page - 1) })}>Previous</button>
            <button className={button} disabled={list.data.page >= lastPage} onClick={() => setQuery({ ...query, page: String(list.data.page + 1) })}>Next</button>
          </div>
        </>)}
    {action && <Confirmation action={action} onCancel={() => setAction(null)} onComplete={(message) => {
      setAction(null);
      setNotice(message);
      setActionError("");
      refresh();
    }} />}
  </main>;
}

export default function AdminDashboard() {
  const session = useAdminDashboard("/admin/session");
  if (session.loading) return <p role="status" className="p-8 text-zinc-300">Checking Administrator access…</p>;
  if (session.data?.role !== "ADMIN") return <p role="alert" className={"m-8 " + errorStyle}>Administrator access is required. {session.error}</p>;
  return <Dashboard />;
}
