export default function StatusPanel({ title, detail, action, children, kind = "empty" }) {
  const loading = kind === "loading";
  return <div role={kind === "error" ? "alert" : "status"} className="status-panel">
    {loading && <span className="loading-ring" aria-hidden="true" />}
    <p className={kind === "error" ? "font-medium text-rose-200" : "font-medium text-zinc-100"}>{title}</p>
    {detail && <p className="max-w-prose text-sm text-zinc-400">{detail}</p>}
    {action && <button type="button" className="button-secondary mt-2" onClick={action}>Try again</button>}
    {children}
  </div>;
}
