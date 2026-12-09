import { useId } from "react";

export default function ConfirmDialog({ title, detail, confirmLabel, onConfirm, onClose, busy }) {
  const titleId = useId();
  return <dialog
    ref={element => { if (element && !element.open) element.showModal(); }}
    aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
    className="m-auto w-[min(92vw,28rem)] rounded-xl border border-zinc-700 bg-zinc-950 p-5 text-zinc-100 backdrop:bg-black/75"
  >
    <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
    <p className="mt-2 text-sm leading-relaxed text-zinc-300">{detail}</p>
    <div className="mt-5 flex flex-wrap justify-end gap-2">
      <button type="button" className="button-secondary" onClick={onClose} disabled={busy}>Go back</button>
      <button type="button" className="button-primary" onClick={onConfirm} disabled={busy}>{busy ? "Working…" : confirmLabel}</button>
    </div>
  </dialog>;
}
