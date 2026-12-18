import type { OrderStatus } from "./types";

/** Order statuses in lifecycle order, with their label and chart colour. */
export const ORDER_STATUSES: { status: OrderStatus; label: string; color: string }[] = [
  { status: "PENDING", label: "Pending", color: "#f79009" },
  { status: "APPROVED", label: "Approved", color: "#2e90fa" },
  { status: "SHIPPED", label: "Shipped", color: "#7a5af8" },
  { status: "DELIVERED", label: "Delivered", color: "#17b26a" },
  { status: "CANCELLED", label: "Cancelled", color: "#98a2b3" },
];

/** French VAT rates as [value, label]. */
export const VAT_RATES: [string, string][] = [
  ["0.2", "20% standard"], ["0.1", "10% intermediate"], ["0.055", "5.5% food & drink"], ["0.021", "2.1% special"], ["0", "0% exempt"],
];
