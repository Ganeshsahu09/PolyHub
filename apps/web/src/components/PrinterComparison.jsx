import { formatPaise } from "../lib/manufacturingUnits";

export default function PrinterComparison({ rows, selected, onChoose, busy }) {
  if (!rows?.length) return <p className="text-sm text-zinc-400">No verified printers are available to compare.</p>;
  return <ul className="space-y-3" aria-label="Printer comparison">
    {rows.map(row => <li key={row.printerId} className={"rounded-lg border p-3 " +
      (selected === row.printerId ? "border-teal-400/70 bg-teal-400/5" : "border-zinc-800 bg-zinc-950/40")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><p className="font-medium text-zinc-100">{row.name}</p>{row.printerModel && <p className="text-xs text-zinc-400">{row.printerModel}</p>}</div>
        {row.recommended && <span className="text-xs font-medium text-teal-300">Recommended</span>}
      </div>
      <dl className="my-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
        <div><dt className="text-zinc-500">Quoted total</dt><dd className="text-teal-300">{row.totalPaise == null ? "Quote Required" : formatPaise(row.totalPaise)}</dd></div>
        <div><dt className="text-zinc-500">Approx. distance</dt><dd>{row.distanceKm == null ? "Unavailable" : row.distanceKm === 0 ? "Under 1 km" : row.distanceKm + " km"}</dd></div>
        <div><dt className="text-zinc-500">Owner turnaround</dt><dd>{row.turnaroundDays == null ? "Unavailable" : row.turnaroundDays + " days"}</dd></div>
        <div><dt className="text-zinc-500">Active jobs</dt><dd>{row.activeJobs}{row.maxActiveJobs != null && " / " + row.maxActiveJobs}</dd></div>
        <div><dt className="text-zinc-500">Delivered-order rating</dt><dd>{row.rating == null ? "No ratings yet" : row.rating.toFixed(1) + " / 5 (" + row.ratingCount + ")"}</dd></div>
      </dl>
      <ul className={"space-y-1 text-xs " + (row.eligible ? "text-zinc-400" : "text-amber-300")}>
        {row.reasons.map(reason => <li key={reason}>{reason}</li>)}
      </ul>
      {row.eligible && <button type="button" disabled={busy} onClick={() => onChoose(row.printerId)}
        className="mt-3 rounded-md border border-teal-400/50 px-3 py-1.5 text-xs text-teal-300 disabled:opacity-40">
        {selected === row.printerId ? "Refresh this quote" : "Get this printer’s quote"}
      </button>}
    </li>)}
  </ul>;
}
