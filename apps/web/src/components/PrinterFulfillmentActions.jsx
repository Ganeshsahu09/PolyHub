import { useState } from "react";
import { api } from "../lib/api";

const fieldClass = "w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100";
const actionClass = "rounded-md bg-teal-400 px-3 py-2 text-xs font-semibold text-zinc-950 hover:bg-teal-300 disabled:opacity-50";

function ReportPrintFailure({ busy, onAction }) {
  const [failureReason, setFailureReason] = useState("");
  return (
    <details className="text-xs text-zinc-400">
      <summary className="cursor-pointer text-red-300">Report print failure</summary>
      <form className="mt-2 space-y-2" onSubmit={event => {
        event.preventDefault();
        onAction("fail", { failureReason: failureReason.trim() });
      }}>
        <label className="block">Failure reason
          <textarea className={fieldClass} maxLength={500} required value={failureReason} onChange={event => setFailureReason(event.target.value)} />
        </label>
        <button className="rounded-md border border-red-500/40 px-3 py-2 text-red-300 disabled:opacity-50" disabled={busy || !failureReason.trim()}>
          Record failure
        </button>
      </form>
    </details>
  );
}

function InspectionForm({ busy, onAction }) {
  const [result, setResult] = useState("");
  const [notes, setNotes] = useState("");
  const [failureReason, setFailureReason] = useState("");
  const failed = result === "FAILED";
  return (
    <form className="space-y-3 text-xs text-zinc-400" onSubmit={event => {
      event.preventDefault();
      onAction("inspect", {
        result, notes: notes.trim(),
        ...(failed ? { failureReason: failureReason.trim() } : {}),
      });
    }}>
      <label className="block">Inspection result
        <select className={fieldClass} required value={result} onChange={event => setResult(event.target.value)}>
          <option value="">Select a result</option>
          <option value="PASSED">Passed</option>
          <option value="FAILED">Failed</option>
        </select>
      </label>
      {failed && <label className="block">Failure reason
        <textarea className={fieldClass} maxLength={500} required value={failureReason} onChange={event => setFailureReason(event.target.value)} />
      </label>}
      <label className="block">Inspection notes (optional)
        <textarea className={fieldClass} maxLength={500} value={notes} onChange={event => setNotes(event.target.value)} />
      </label>
      <button className={actionClass} disabled={busy || !result || (failed && !failureReason.trim())}>
        Record inspection
      </button>
    </form>
  );
}

function DispatchForm({ jobId, busy, onAction }) {
  const [courierName, setCourierName] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [address, setAddress] = useState(null);
  const [addressError, setAddressError] = useState("");
  const [loadingAddress, setLoadingAddress] = useState(false);

  async function showAddress() {
    setLoadingAddress(true);
    setAddressError("");
    try {
      const destination = await api.get(`/printers/me/jobs/${jobId}/shipping-address`);
      setAddress(Object.values(destination));
    } catch (error) {
      setAddressError(error.message);
    } finally {
      setLoadingAddress(false);
    }
  }

  return (
    <form className="space-y-3 text-xs text-zinc-400" onSubmit={event => {
      event.preventDefault();
      onAction("dispatch", { courierName: courierName.trim(), trackingNumber: trackingNumber.trim() });
    }}>
      {address
        ? <p className="break-words text-zinc-300">{address.length ? address.join(", ") : "Shipping address unavailable."}</p>
        : <button type="button" disabled={busy || loadingAddress} onClick={showAddress} className="text-teal-300 hover:underline disabled:opacity-50">
          {loadingAddress ? "Loading address…" : "Show shipping address"}
        </button>}
      {addressError && <p role="alert" className="text-red-300">{addressError}</p>}
      <label className="block">Courier name
        <input className={fieldClass} required maxLength={100} value={courierName} onChange={event => setCourierName(event.target.value)} />
      </label>
      <label className="block">Tracking number
        <input className={fieldClass} required maxLength={100} value={trackingNumber} onChange={event => setTrackingNumber(event.target.value)} />
      </label>
      <button className={actionClass} disabled={busy || !courierName.trim() || !trackingNumber.trim()}>
        Record dispatch
      </button>
    </form>
  );
}

const simpleActions = {
  MATCHED: { action: "start", label: "Start printing" },
  PRINTING: { action: "complete", label: "Complete print" },
  QUALITY_PASSED: { action: "pack", label: "Mark packaged" },
};

export default function PrinterFulfillmentActions({ job, busy, onAction }) {
  if (job.orderStatus === "PRINT_COMPLETED") return <InspectionForm busy={busy} onAction={onAction} />;
  if (job.orderStatus === "PACKAGED") return <DispatchForm jobId={job.id} busy={busy} onAction={onAction} />;
  const stage = simpleActions[job.orderStatus];
  if (!stage) return null;
  return (
    <div className="space-y-3">
      <button type="button" className={actionClass} disabled={busy} onClick={() => onAction(stage.action)}>
        {stage.label}
      </button>
      {job.orderStatus !== "QUALITY_PASSED" && <ReportPrintFailure busy={busy} onAction={onAction} />}
    </div>
  );
}
