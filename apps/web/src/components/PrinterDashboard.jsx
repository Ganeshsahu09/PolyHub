import PrinterProfilePanel from "./PrinterProfilePanel";
import PrinterVerificationPanel from "./PrinterVerificationPanel";
import PrinterFulfillmentActions from "./PrinterFulfillmentActions";
import ManufacturingSettings from "./ManufacturingSettings";
import CatalogThumbnail from "./CatalogThumbnail";
import PreviewButton from "./model-preview/PreviewButton";
import StatusPanel from "./StatusPanel";
import { formatINR } from "../lib/formatINR";
import { orderStatusLabel } from "../lib/orderStatus";
import React, { useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "../context/useAuth";
import { usePrinterDashboard } from "../hooks/usePrinterDashboard";
import {
  Briefcase,
  IndianRupee,
  CheckCircle2,
  Layers,
  MapPin,
  Sparkles,
  Check,
  X,
  Printer,
  PackageCheck,
  ClipboardCheck,
  Truck,
  AlertCircle,
  Box,
  TrendingUp,
} from "lucide-react";

const STEPPER_STAGES = [
  { id: "accepted", label: "Accepted", icon: ClipboardCheck },
  { id: "printing", label: "Printing", icon: Printer },
  { id: "inspection", label: "Inspection", icon: ClipboardCheck },
  { id: "packaging", label: "Packaging", icon: PackageCheck },
  { id: "dispatch", label: "Dispatch", icon: Truck },
];

function MiniModelThumb({ model }) {
  const fallback = <Box size={20} className="text-teal-300/70" aria-hidden="true" />;
  return <div className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md border border-zinc-800 bg-zinc-900">
    {model ? <CatalogThumbnail model={model} fallback={fallback} /> : fallback}
  </div>;
}

/* ----------------------------------------------------------------------
 * OPERATIONAL METRICS BAR
 * -------------------------------------------------------------------- */

function StatCard({ icon: Icon, label, value, sublabel, accent = false }) {
  return (
    <div className="flex items-start justify-between rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
      <div>
        <p className="text-xs text-zinc-500">{label}</p>
        <p className={`mt-1.5 font-mono text-2xl font-semibold ${accent ? "text-teal-300" : "text-zinc-100"}`}>
          {value}
        </p>
        {sublabel && <p className="mt-1 text-[11px] text-zinc-600">{sublabel}</p>}
      </div>
      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${accent ? "bg-teal-400/10" : "bg-zinc-800"}`}>
        <Icon className={`h-4 w-4 ${accent ? "text-teal-300" : "text-zinc-400"}`} />
      </div>
    </div>
  );
}

// NOTE: the backend doesn't track per-material stock levels yet — only
// which materials a printer supports (PrinterProfile.materialsSupported).
// This shows the real supported list instead of faking stock percentages.
function MaterialInventoryCard({ materials = [] }) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-zinc-500">Materials Supported</p>
        <Layers className="h-4 w-4 text-zinc-400" />
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {materials.length > 0 ? (
          materials.map((m) => (
            <span
              key={m}
              className="rounded-md bg-zinc-800 px-2 py-1 font-mono text-[11px] text-zinc-300"
            >
              {m}
            </span>
          ))
        ) : (
          <p className="text-xs text-zinc-600">None set — add materials in your printer profile</p>
        )}
      </div>
    </div>
  );
}

function MetricsBar({ stats }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard icon={Briefcase} label="Active Jobs" value={stats.activeCount} accent sublabel="In progress now" />
      <StatCard
        icon={IndianRupee}
        label="Total Earnings"
        value={formatINR(stats.totalEarnings)}
        sublabel="From paid, completed jobs"
      />
      <StatCard icon={CheckCircle2} label="Dispatched Jobs" value={stats.completedCount} sublabel="Includes delivered orders" />
      <MaterialInventoryCard materials={stats.materials} />
    </div>
  );
}

/* ----------------------------------------------------------------------
 * INCOMING ORDERS QUEUE
 * -------------------------------------------------------------------- */

function IncomingOrderRow({ order, onAccept, onDecline, busy }) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -12 }}
      transition={{ duration: 0.25 }}
      className="flex flex-col gap-4 border-b border-zinc-800 p-4 last:border-b-0 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <MiniModelThumb model={order.model} />
        <div className="min-w-0">
          <p className="text-sm font-medium text-zinc-100">{order.modelTitle}</p>
          {order.model?.id && <PreviewButton model={order.model} className="product-preview-link" path={"/models/" + order.model.id} />}
          <p className="text-xs text-zinc-500">
            for <span className="text-zinc-400">{order.buyer}</span> · qty {order.quantity}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-zinc-500">
            {order.distanceLabel && (
              <span className="flex items-center gap-1">
                <MapPin className="h-3 w-3 text-teal-400" />
                {order.distanceLabel}
              </span>
            )}
            <span className="flex items-center gap-1">
              <Box className="h-3 w-3" />
              {order.material}
            </span>
            {order.estimatedPrintTime && (
              <span className="flex items-center gap-1">
                <Sparkles className="h-3 w-3 text-teal-400" />
                Estimated print time <span className="font-mono text-zinc-400">{order.estimatedPrintTime}</span>
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 sm:justify-end">
        <span className="font-mono text-sm font-semibold text-teal-300">
          {order.simulated ? "Simulated job" : order.payout != null ? formatINR(order.payout) : "Allocation unavailable"}
        </span>
        <div className="flex gap-2">
          <button
            onClick={() => onDecline(order.id)}
            disabled={busy}
            className="flex items-center gap-1 rounded-md border border-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:border-red-500/30 hover:text-red-400 disabled:opacity-50"
          >
            <X className="h-3.5 w-3.5" />
            Decline
          </button>
          <button
            onClick={() => onAccept(order.id)}
            disabled={busy}
            className="flex items-center gap-1 rounded-md bg-teal-400 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-teal-300 disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            Accept Order
          </button>
        </div>
      </div>
    </motion.div>
  );
}

function IncomingOrdersQueue({ orders, onAccept, onDecline, busyId }) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/20">
      <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
        <h2 className="text-sm font-semibold text-zinc-100">Incoming Orders</h2>
        <span className="rounded-md bg-zinc-800 px-2 py-0.5 font-mono text-[11px] text-zinc-400">
          {orders.length} pending
        </span>
      </div>

      <AnimatePresence mode="popLayout">
        {orders.length > 0 ? (
          orders.map((order) => (
            <IncomingOrderRow
              key={order.id}
              order={order}
              onAccept={onAccept}
              onDecline={onDecline}
              busy={busyId === order.id}
            />
          ))
        ) : (
          <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
            <PackageCheck className="h-6 w-6 text-zinc-600" />
            <p className="text-sm text-zinc-500">No incoming orders right now</p>
            <p className="text-xs text-zinc-600">New requests will appear here as buyers find your fleet</p>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ----------------------------------------------------------------------
 * ACTIVE PRINTING STEPPER
 * -------------------------------------------------------------------- */

function StageStepper({ stageIndex }) {
  return (
    <div className="flex items-center">
      {STEPPER_STAGES.map((stage, i) => {
        const Icon = stage.icon;
        const isComplete = i < stageIndex;
        const isCurrent = i === stageIndex;

        return (
          <React.Fragment key={stage.id}>
            <div className="flex flex-col items-center gap-1.5">
              <motion.div
                initial={false}
                animate={{ scale: isCurrent ? 1.08 : 1 }}
                className={`flex h-9 w-9 items-center justify-center rounded-full border-2 transition-colors ${
                  isComplete
                    ? "border-teal-400 bg-teal-400 text-zinc-950"
                    : isCurrent
                    ? "border-teal-400 bg-teal-400/10 text-teal-300"
                    : "border-zinc-700 bg-zinc-900 text-zinc-600"
                }`}
              >
                {isComplete ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
              </motion.div>
              <span
                className={`max-w-[80px] text-center text-[10px] leading-tight ${
                  isCurrent ? "font-medium text-teal-300" : isComplete ? "text-zinc-400" : "text-zinc-600"
                }`}
              >
                {stage.label}
              </span>
            </div>

            {i < STEPPER_STAGES.length - 1 && (
              <div className="relative mx-1 h-0.5 flex-1 overflow-hidden rounded-full bg-zinc-800 sm:mx-2">
                <motion.div
                  initial={false}
                  animate={{ width: i < stageIndex ? "100%" : "0%" }}
                  transition={{ duration: 0.3 }}
                  className="absolute inset-y-0 left-0 bg-teal-400"
                />
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

function ActiveJobCard({ job, onAction, busy }) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <MiniModelThumb model={job.model} />
          <div>
            <p className="text-sm font-medium text-zinc-100">{job.modelTitle}</p>
            {job.model?.id && <PreviewButton model={job.model} className="product-preview-link" path={"/models/" + job.model.id} />}
            <p className="text-xs text-zinc-500">
              for <span className="text-zinc-400">{job.buyer}</span> · {job.material} ·{" "}
              <span className="font-mono text-zinc-600">{job.orderId?.slice(0, 8)}</span>
            </p>
          </div>
        </div>

        <span className="rounded-md bg-teal-400/10 px-3 py-1.5 text-xs font-medium text-teal-300">
          {job.stageIndex === 0 ? "Accepted" : orderStatusLabel(job.orderStatus)}
        </span>
      </div>

      <div className="mt-5">
        <StageStepper stageIndex={job.stageIndex} />
      </div>
      {job.printSettings && <p className="mt-3 text-xs text-zinc-400">
        {job.printSettings.scalePercent}% scale · {job.printSettings.infillPercent}% infill · {job.printSettings.layerMicrons / 1000} mm layers
        {job.printSettings.dimensions && " · " + Object.values(job.printSettings.dimensions).map(value => value / 1000).join(" × ") + " mm"}
      </p>}
      <div className="mt-5 border-t border-zinc-800 pt-4">
        <PrinterFulfillmentActions job={job} busy={busy} onAction={(action, data) => onAction(job.id, action, data)} />
      </div>
    </div>
  );
}

function ActivePrintingSection({ jobs, onAction, busyId }) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/20">
      <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
        <h2 className="text-sm font-semibold text-zinc-100">Active Fulfillment</h2>
        <span className="rounded-md bg-zinc-800 px-2 py-0.5 font-mono text-[11px] text-zinc-400">
          {jobs.length} in progress
        </span>
      </div>

      {jobs.length > 0 ? (
        <div className="space-y-4 p-5">
          {jobs.map((job) => (
            <ActiveJobCard key={job.id} job={job} onAction={onAction} busy={busyId === job.id} />
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
          <Printer className="h-6 w-6 text-zinc-600" />
          <p className="text-sm text-zinc-500">No active print jobs</p>
          <p className="text-xs text-zinc-600">Accept an incoming order to start tracking it here</p>
        </div>
      )}
    </div>
  );
}

function JobHistoryRow({ job }) {
  const label = job.qualityResult === "FAILED" ? "Inspection failed" :
    job.orderStatus === "SHIPPED" && !job.shipment ? "Shipped" : orderStatusLabel(job.orderStatus);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 py-3">
      <div className="min-w-0">
        <p className="font-medium text-zinc-200">{job.modelTitle}</p>
        {job.model?.id && <PreviewButton model={job.model} className="product-preview-link" path={"/models/" + job.model.id} />}
        <p className="break-all text-xs text-zinc-500">Order {job.orderId} · Quantity {job.quantity}</p>
        {job.historyAt && (
          <time dateTime={job.historyAt} className="text-xs text-zinc-500">{new Date(job.historyAt).toLocaleString("en-IN")}</time>
        )}
        {job.failureReason && <p className="break-words text-xs text-red-300">{job.failureReason}</p>}
        {job.shipment && <p className="break-words text-xs text-zinc-400">{job.shipment.courierName} · {job.shipment.trackingNumber}</p>}
      </div>
      <div className="text-sm">
        <p className={job.orderStatus === "DISPUTED" ? "text-red-300" : "text-teal-300"}>{label}</p>
        {job.payout != null && <p className="text-xs text-zinc-400">{formatINR(job.payout)}</p>}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------------
 * PAGE ROOT
 * -------------------------------------------------------------------- */

export default function PolyHubPrinterDashboard() {
  const { user } = useAuth();
  const {
    profile,
    incomingJobs,
    activeJobs,
    jobHistory,
    refresh,
    updateProfile,
    loading,
    error,
    actionError,
    runAction,
    stats: rawStats,
  } = usePrinterDashboard(user);

  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState("");

  const stats = useMemo(
    () => ({ ...rawStats, materials: profile?.materialsSupported || [] }),
    [rawStats, profile]
  );

  const handleAction = async (jobId, action, data) => {
    setBusyId(jobId);
    try {
      await runAction(jobId, action, data);
      setNotice("Manufacturing job updated.");
    } catch {
      // The hook exposes the API error in actionError.
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="site-width py-12"><StatusPanel kind="loading" title="Loading your Printer workspace…" /></div>
    );
  }

  if (error) {
    return (
      <div className="site-width py-12"><StatusPanel kind="error" title="Could not load the Printer workspace" detail={error} action={refresh} /></div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 px-4 py-10 font-sans text-zinc-100 antialiased sm:px-6 lg:px-10">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-zinc-50 sm:text-2xl">Printer Dashboard</h1>
            <p className="mt-1 text-sm text-zinc-500">
              Manage incoming orders and track jobs across your printer fleet
            </p>
          </div>
          <span className="flex items-center gap-1.5 text-xs text-zinc-500">
            <TrendingUp className="h-3.5 w-3.5 text-teal-400" />
            <span className="font-mono text-teal-300">{activeJobs.length}</span> active jobs
          </span>
        </div>

        <nav aria-label="Printer sections" className="flex flex-wrap gap-2">
          <a href="#printer-jobs" className="button-secondary">Jobs</a>
          <a href="#printer-profile" className="button-secondary">Specifications</a>
          <a href="#printer-verification" className="button-secondary">Verification</a>
          <a href="#printer-rates" className="button-secondary">Rates and measurements</a>
        </nav>
        <div id="printer-profile" className="scroll-mt-28"><PrinterProfilePanel profile={profile} onSave={updateProfile} /></div>
        <div id="printer-verification" className="scroll-mt-28">
          <PrinterVerificationPanel key={profile?.isVerified ? "verified" : "unverified"} profile={profile} onProfileRefresh={refresh} />
        </div>
        <div id="printer-rates" className="scroll-mt-28"><ManufacturingSettings profile={profile} /></div>
        <div id="printer-jobs" className="flex scroll-mt-28 justify-end">
          <button type="button" onClick={refresh} className="rounded-md border border-zinc-700 px-3 py-2 text-sm text-teal-300 hover:border-teal-400">Refresh jobs</button>
        </div>
        {notice && <p role="status" className="text-sm text-teal-300">{notice}</p>}

        {actionError && (
          <div role="alert" className="flex items-center gap-2.5 rounded-lg border border-red-500/20 bg-red-500/[0.05] px-4 py-3 text-xs text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {actionError}
          </div>
        )}

        <MetricsBar stats={stats} />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <IncomingOrdersQueue
            orders={incomingJobs}
            onAccept={jobId => handleAction(jobId, "accept")}
            onDecline={jobId => handleAction(jobId, "decline")}
            busyId={busyId}
          />
          <ActivePrintingSection jobs={activeJobs} onAction={handleAction} busyId={busyId} />
        </div>
        <section className="rounded-xl border border-zinc-800 bg-zinc-900/20 p-5">
          <h2 className="mb-4 text-sm font-semibold text-zinc-100">Job History</h2>
          {jobHistory.length === 0 ? (
            <p className="text-sm text-zinc-500">Dispatched, disputed and declined jobs appear here.</p>
          ) : jobHistory.map(job => <JobHistoryRow key={job.id} job={job} />)}
        </section>
      </div>
    </div>
  );
}
