import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";

const fulfillmentStages = ["MATCHED", "PRINTING", "PRINT_COMPLETED", "QUALITY_PASSED", "PACKAGED"];

function formatMinutes(min) {
  if (min == null) return null;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function shapeJob(job) {
  const order = job.order;

  return {
    id: job.id,
    orderId: order?.id,
    orderStatus: job.declinedAt ? "DECLINED" : order?.status,
    model: order?.model,
    simulated: order?.payment?.status === "SIMULATED_PAID",
    modelTitle: (order?.model?.title || "Untitled model") + (order?.payment?.status === "SIMULATED_PAID" ? " [LOCAL TEST]" : ""),
    buyer: order?.buyer?.name || "Buyer",
    material: order?.quote?.material || order?.variant?.material || "—",
    printSettings: order?.quote ? {
      infillPercent: order.quote.infillPercent,
      layerMicrons: order.quote.layerMicrons,
      scalePercent: order.quote.scalePercent,
      dimensions: order.quote.dimensions,
    } : null,
    quantity: order?.quantity ?? 1,
    distanceLabel: job.distanceKm == null ? null : job.distanceKm === 0 ? "Under 1 km away" : "Approx. " + job.distanceKm + " km away",
    estimatedPrintTime: formatMinutes(order?.estimatedPrintTimeMin),
    // Payout only exists once a Payment row has been created for the order.
    // Before that (or if it hasn't been marked PAID yet) we're honest that
    // it isn't settled rather than inventing a number.
    payout: order?.payment?.status === "PAID" && order.payment.printerPayout != null
      ? Number(order.payment.printerPayout)
      : null,
    acceptedAt: job.acceptedAt,
    qualityResult: job.qualityResult,
    shipment: job.shipment,
    failureReason: job.failureReason,
    historyAt: order?.deliveredAt || job.shipment?.dispatchedAt || job.declinedAt ||
      job.inspectedAt || job.completedAt,
    stageIndex: fulfillmentStages.indexOf(order?.status),
  };
}

export function usePrinterDashboard(user) {
  const [profile, setProfile] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);

  const refresh = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [myProfile, myJobs] = await Promise.all([
        api.get("/printers/me"),
        api.get("/printers/me/jobs"),
      ]);
      setProfile(myProfile);
      setJobs(myJobs.map(shapeJob));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function runAction(jobId, action, data) {
    setActionError(null);
    try {
      const path = `/printers/me/jobs/${jobId}`;
      if (action === "inspect") await api.post(`${path}/inspection`, data);
      else if (action === "dispatch") await api.post(`${path}/dispatch`, data);
      else await api.post(`${path}/status`, { action, ...data });
      await refresh();
    } catch (err) {
      setActionError(err.message);
      throw err;
    }
  }

  const incomingJobs = jobs.filter(j => !j.acceptedAt && j.orderStatus === "MATCHED");
  const activeJobs = jobs.filter(j => j.acceptedAt && j.stageIndex >= 0 && !j.failureReason);
  const completedJobs = jobs.filter(j => ["SHIPPED", "DELIVERED"].includes(j.orderStatus));
  const jobHistory = jobs.filter(j => ["SHIPPED", "DELIVERED", "DISPUTED", "DECLINED"].includes(j.orderStatus))
    .sort((a, b) => (Date.parse(b.historyAt) || 0) - (Date.parse(a.historyAt) || 0));

  const totalEarnings = completedJobs.reduce((sum, j) => sum + (j.payout || 0), 0);

  return {
    profile,
    incomingJobs,
    activeJobs,
    jobHistory,
    loading,
    error,
    actionError,
    refresh,
    updateProfile: async (patch) => {
      const updated = await api.patch("/printers/me", patch);
      setProfile(updated);
      return updated;
    },
    runAction,
    stats: {
      activeCount: activeJobs.length,
      completedCount: completedJobs.length,
      totalEarnings,
    },
  };
}
