// PolyHub stores monetary values in rupees. No FX conversion.
const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatINR(amount) {
  if (amount == null || amount === "") return "Unavailable";
  const value = Number(amount);
  return Number.isFinite(value) ? inrFormatter.format(value) : "Unavailable";
}

export function orderTotalINR({ fulfillmentQuote, quote, finalCost, estimatedCost }) {
  const totalPaise = fulfillmentQuote?.totalPaise ?? quote?.totalPaise;
  return totalPaise == null ? finalCost ?? estimatedCost : totalPaise / 100;
}
