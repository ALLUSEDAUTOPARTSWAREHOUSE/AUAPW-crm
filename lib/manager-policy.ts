/** Pure rules for the manager (all-access) workspace. Managers see every team's work but never inventory. */
export const MANAGER_HOME = "/staff/manager"

/** Pages a manager must not open: product and parts inventory. Prefix match. */
export const MANAGER_BLOCKED_PREFIXES = ["/admin/products", "/admin/operations", "/admin/uploads"] as const

export const isManagerBlocked = (pathname: string) => MANAGER_BLOCKED_PREFIXES.some(prefix => pathname === prefix || pathname.startsWith(`${prefix}/`))

export const MANAGER_LINKS = [
  { href: "/admin/order-operations", label: "Order desk & buying", note: "Orders, purchase orders and cases for every team." },
  { href: "/admin/leads", label: "Lead pipeline", note: "All leads and who is working them." },
  { href: "/admin/quotes", label: "Leads & quotes", note: "Quotes and requests." },
  { href: "/admin/payments", label: "Payments", note: "Invoices and payment status." },
  { href: "/admin/fulfillment", label: "Fulfilment & tracking", note: "Shipments and tracking." },
  { href: "/admin/team", label: "Team", note: "Your people and their access." },
] as const
