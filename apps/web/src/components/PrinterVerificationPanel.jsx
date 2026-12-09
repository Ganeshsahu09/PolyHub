import { useState } from "react";
import { api } from "../lib/api";
import { useAdminDashboard } from "../hooks/useAdminDashboard";

const allowedTypes = ["image/png", "image/jpeg", "application/pdf"];

export default function PrinterVerificationPanel({ profile, onProfileRefresh }) {
  const [revision, setRevision] = useState(0);
  const result = useAdminDashboard(profile ? "/printers/me/verification" : null, "", `${revision}:${profile?.isVerified}`);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const latest = result.data?.[0];
  const refresh = () => setRevision((previous) => previous + 1);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const body = new FormData(form);
    const file = body.get("evidence");
    if (!file?.size || file.size > 3 * 1024 * 1024 || !allowedTypes.includes(file.type)) {
      setError("Choose a PNG, JPEG or PDF file up to 3 MB.");
      return;
    }
    setBusy(true);
    setError("");
    setSubmitted(false);
    try {
      await api.postForm("/printers/me/verification", body);
      form.reset();
      setNote("");
      setSubmitted(true);
      refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  if (!profile) return null;
  const approved = profile.isVerified;
  const hasSpecifications = Boolean(profile.printerModel?.trim() && profile.materialsSupported?.length &&
    [profile.buildVolumeXMm, profile.buildVolumeYMm, profile.buildVolumeZMm].every(value => value > 0) &&
    Number.isFinite(profile.latitude) && Number.isFinite(profile.longitude));
  return <section className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold text-zinc-100">Printer verification</h2>
      <button type="button" className="text-sm text-teal-300 hover:underline" onClick={() => { refresh(); onProfileRefresh(); }}>Refresh verification</button>
    </div>
    {result.loading && <p role="status" className="text-sm text-zinc-400">Loading verification status…</p>}
    {submitted && <p role="status" className="text-sm text-teal-300">Evidence submitted for Admin review.</p>}
    {(error || result.error) && <p role="alert" className="text-sm text-rose-300">{error || result.error}</p>}
    {!result.loading && !result.error && <>
      <p className="text-sm text-teal-300">{approved ? "Verified" : ({
        PENDING: "Awaiting review", REJECTED: "Request rejected", REVOKED: "Verification revoked",
      }[latest?.status] ?? "Unverified")}</p>
      {latest?.reviewReason && <p className="whitespace-pre-wrap text-sm text-zinc-400">Review · {latest.reviewReason}</p>}
      {latest?.revocationReason && <p className="whitespace-pre-wrap text-sm text-zinc-400">Revocation · {latest.revocationReason}</p>}
      {!approved && latest?.status !== "PENDING" && !hasSpecifications &&
        <p className="text-sm text-zinc-400">Save the printer model, build dimensions, materials and service location to submit evidence.</p>}
      {!approved && latest?.status !== "PENDING" && hasSpecifications && <form onSubmit={submit} className="max-w-2xl space-y-3 text-sm">
        <p className="text-zinc-400">Attach proof of the equipment or its documented specifications.</p>
        <label className="block">What does your evidence show?
          <textarea name="note" rows={3} value={note} onChange={(event) => setNote(event.target.value)} required maxLength={500}
            className="mt-1 block w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2" />
        </label>
        <label className="block">Evidence file (PNG, JPEG or PDF, up to 3 MB)
          <input name="evidence" type="file" accept="image/png,image/jpeg,application/pdf" required
            className="mt-1 block max-w-full text-zinc-300 file:mr-2 file:rounded file:border-0 file:bg-zinc-800 file:px-3 file:py-1 file:text-zinc-100" />
        </label>
        <button className="rounded-md border border-teal-500/50 px-3 py-2 font-medium text-teal-200 disabled:opacity-50"
          disabled={busy || !note.trim()}>{busy ? "Submitting…" : "Request verification"}</button>
      </form>}
    </>}
  </section>;
}
