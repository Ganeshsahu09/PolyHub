import { useAdminDashboard } from "../hooks/useAdminDashboard";
import { useState } from "react";
import { label, adminDate } from "../lib/adminFormat";
import StatusPanel from "./StatusPanel";

export default function DesignerActivityPanel() {
  const [revision, setRevision] = useState(0);
  const { data, loading, error } = useAdminDashboard("/me/feed", "", revision);
  const refresh = () => setRevision(value => value + 1);
  return <section className="space-y-4">
    <h2 className="text-xl font-semibold">Activity from designers you follow</h2>
    <p className="text-sm text-zinc-400">Updates appear here. Email notifications are currently unavailable.</p>
    {loading ? <StatusPanel kind="loading" title="Loading activity…" />
      : error ? <StatusPanel kind="error" title="Could not load activity" detail={error} action={refresh} />
        : !data?.length ? <StatusPanel title="No activity yet" detail="Follow designers to see their updates." />
          : <ul className="space-y-2">{data.map(event => <li className="rounded-lg border border-zinc-800 p-3" key={event.id}>
            <p>{event.actor.name} · {label(event.type)}</p>
            {event.model && <p className="text-sm text-zinc-300">{event.model.title}</p>}
            <p className="text-xs text-zinc-400">{adminDate(event.createdAt)}</p>
          </li>)}</ul>}
  </section>;
}
