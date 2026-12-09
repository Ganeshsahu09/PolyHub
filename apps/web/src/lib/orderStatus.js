export const orderStatusLabels = {
  PENDING: "Awaiting printer assignment",
  MATCHED: "Printer assigned",
  PRINTING: "Printing",
  PRINT_COMPLETED: "Print completed",
  QUALITY_PASSED: "Inspection passed",
  PACKAGED: "Packaged",
  SHIPPED: "Dispatched",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  DISPUTED: "Disputed",
};

export function orderStatusLabel(status) {
  if (status === "DECLINED") return "Assignment declined";
  return orderStatusLabels[status] ?? status;
}
