import { useState } from "react";
import { ArrowRight, Plus } from "lucide-react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { enabledWorkspaces, marketplaceWorkspaces, workspaceContains } from "../lib/workspaces";

const cardClass = "flex h-full flex-col gap-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 sm:p-6";

export default function WorkspaceSelection() {
  const { user, activateRole } = useAuth();
  const { state } = useLocation();
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const enabled = enabledWorkspaces(user);
  if (user.roles.includes("ADMIN")) return <Navigate to="/admin" replace />;
  const available = user.isDemo ? [] : marketplaceWorkspaces.filter(workspace => !user.roles.includes(workspace.role));

  async function enable(workspace) {
    setError("");
    setNotice("");
    setPending(workspace.role);
    try {
      await activateRole(workspace.role);
      setNotice(workspace.role === "PRINTER_OWNER"
        ? "Printer Owner is ready to set up. Submit printer details and evidence for Admin approval before taking jobs."
        : `${workspace.label} workspace is ready.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setPending("");
    }
  }

  return (
    <main className="site-width max-w-6xl py-10 text-zinc-100 sm:py-16">
      <div className="mb-8 max-w-2xl">
        <h1 className="page-title">Choose a workspace</h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-300 sm:text-base">
          Use your PolyHub account to buy models, publish designs or run a print service.
        </p>
      </div>
      {notice && <p role="status" className="mb-4 rounded-lg border border-teal-400/25 bg-teal-400/10 p-3 text-sm text-teal-100">{notice}</p>}
      {error && <p role="alert" className="mb-4 rounded-lg border border-rose-400/25 bg-rose-400/10 p-3 text-sm text-rose-200">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {enabled.map(({ icon: Icon, ...workspace }) => (
          <Link key={workspace.role}
            className={cardClass + " transition-colors hover:border-teal-400/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-300"}
            to={workspaceContains(workspace, state?.from) ? state.from : workspace.path}
            replace={Boolean(state?.from)}>
            <Icon size={24} className="text-teal-300" aria-hidden="true" />
            <div><h2 className="text-lg font-semibold">{workspace.label}</h2>
              <p className="mt-1 text-sm text-zinc-400">{workspace.description}</p></div>
            <span className="mt-auto inline-flex items-center gap-2 text-sm font-medium text-teal-200">Open workspace <ArrowRight size={16} /></span>
          </Link>
        ))}
      </div>
      {available.length > 0 && <section className="mt-10">
        <h2 className="mb-4 text-lg font-semibold">Add a workspace</h2>
        {!user.emailVerified && <p className="mb-4 text-sm text-zinc-300">
          <Link className="text-teal-300 underline" to="/verify-email" state={{ from: "/workspaces" }}>Verify your email</Link> to enable more workspaces.
        </p>}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {available.map(({ icon: Icon, ...workspace }) => (
            <article className={cardClass} key={workspace.role}>
              <Icon size={24} className="text-zinc-400" aria-hidden="true" />
              <div><h3 className="font-semibold">{workspace.label}</h3>
                <p className="mt-1 text-sm text-zinc-400">{workspace.description}</p></div>
              <button className="button-secondary mt-auto self-start disabled:opacity-50" type="button"
                disabled={Boolean(pending) || !user.emailVerified} onClick={() => enable(workspace)}>
                <Plus size={16} aria-hidden="true" /> {pending === workspace.role ? "Enabling…" : `Enable ${workspace.label}`}
              </button>
            </article>
          ))}
        </div>
      </section>}
    </main>
  );
}
