import React, { useEffect, useState } from "react";
import LocationPointFields from "./LocationPointFields";
import { parsePoint } from "../lib/deliveryPoint";

const fields = [
  ["printerModel", "Printer model", "text"],
  ["buildVolumeXMm", "Build width (mm)", "number"],
  ["buildVolumeYMm", "Build depth (mm)", "number"],
  ["buildVolumeZMm", "Build height (mm)", "number"],
  ["avgTurnaroundDays", "Average turnaround (days)", "number"],
  ["serviceRadiusKm", "Service radius (km)", "number"],
  ["maxActiveJobs", "Active job limit", "number"],
];
const optionalFields = new Set(["avgTurnaroundDays", "serviceRadiusKm", "maxActiveJobs"]);
function fromProfile(profile) {
  return {
    ...Object.fromEntries(fields.map(([key]) => [key, String(profile?.[key] ?? "")])),
    materials: (profile?.materialsSupported || []).join(", "),
    acceptingOrders: profile?.acceptingOrders ?? true,
    point: { latitude: String(profile?.latitude ?? ""), longitude: String(profile?.longitude ?? "") },
  };
}
export default function PrinterProfilePanel({ profile, onSave }) {
  const [form, setForm] = useState(() => fromProfile(profile));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { setForm(fromProfile(profile)); }, [profile]);
  const inputClass = "mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-teal-400";
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setError(""); setMessage("");
    const materialsSupported = [...new Set(form.materials.split(",").map(v => v.trim().toUpperCase()).filter(Boolean))];
    const point = parsePoint(form.point);
    if (!point && (form.point.latitude.trim() || form.point.longitude.trim())) {
      setError("Enter a valid latitude and longitude together.");
      return;
    }
    const patch = {
      printerModel: form.printerModel.trim(), materialsSupported, acceptingOrders: form.acceptingOrders,
      latitude: point?.latitude ?? null, longitude: point?.longitude ?? null,
    };
    if (!patch.printerModel || !materialsSupported.length) { setError("Enter a printer model and at least one material."); return; }
    for (const [key, label, type] of fields) {
      if (type !== "number") continue;
      if (!form[key].trim() && optionalFields.has(key)) { patch[key] = null; continue; }
      const number = Number(form[key]);
      if (!form[key].trim() || !Number.isFinite(number) || number <= 0) { setError(label + " must be greater than zero."); return; }
      patch[key] = number;
    }
    setBusy(true);
    try { await onSave(patch); setMessage("Printer profile saved."); }
    catch (err) { setError(err.message || "Unable to save profile."); }
    finally { setBusy(false); }
  }
  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-zinc-100">Printer Profile & Specifications</h2>
        <span className={profile?.isVerified ? "text-xs text-teal-300" : "text-xs text-amber-300"}>{profile?.isVerified ? "Verified printer" : "Awaiting verification"}</span>
      </div>
      <p className="mt-2 text-xs text-zinc-400">Configure your equipment. Only verified printers are eligible for matching; saving this form does not grant verification.</p>
      <form onSubmit={submit} className="mt-4 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {fields.map(([key, label, type]) => (
            <label key={key} className="text-xs text-zinc-400">{label}
              <input className={inputClass} type={type} required={!optionalFields.has(key)}
                step={key === "maxActiveJobs" ? 1 : key === "serviceRadiusKm" ? "0.01" : type === "number" ? "any" : undefined}
                min={key === "maxActiveJobs" ? 1 : key === "serviceRadiusKm" ? 0.1 : type === "number" ? 0.01 : undefined}
                max={key === "maxActiveJobs" ? 100 : key === "serviceRadiusKm" ? 1000 : undefined}
                value={form[key]} onChange={e => setForm(old => ({...old, [key]: e.target.value}))} />
            </label>
          ))}
          <label className="text-xs text-zinc-400">Materials (comma separated)
            <input className={inputClass} required placeholder="PLA, PETG, ABS" value={form.materials} onChange={e => setForm(old => ({...old, materials: e.target.value}))} />
          </label>
        </div>
        <LocationPointFields label="Printer service location" point={form.point} disabled={busy}
          onChange={point => setForm(old => ({ ...old, point }))} />
        <p className="text-xs text-zinc-400">The point is used for radius checks. Buyers see an approximate distance.</p>
        <label className="flex items-center gap-2 text-sm text-zinc-300">
          <input type="checkbox" checked={form.acceptingOrders} onChange={event => setForm(old => ({ ...old, acceptingOrders: event.target.checked }))} />
          Accepting new orders
        </label>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        {message && <p role="status" className="text-sm text-teal-300">{message}</p>}
        <button disabled={busy} type="submit" className="rounded-lg bg-teal-400 px-4 py-2 text-sm font-semibold text-zinc-950 disabled:opacity-50">{busy ? "Saving..." : "Save Printer Profile"}</button>
      </form>
    </section>
  );
}
