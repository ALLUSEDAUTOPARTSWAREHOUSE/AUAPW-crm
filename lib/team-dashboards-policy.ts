import type { StaffAccessLevel, StaffDepartmentRole } from "@/lib/staff-access"

/** The four team dashboards an administrator can open. Pure: no database or session. */
export const TEAM_IDS = ["sales", "billing", "buying", "support"] as const
export type TeamId = (typeof TEAM_IDS)[number]

export type TeamDefinition = {
  id: TeamId
  label: string
  blurb: string
  /** Staff department role whose members belong to this team. */
  role: StaffDepartmentRole
  /** Where a limited member of this team lands, and what the admin can open to see the same work. */
  memberHome: string
  adminTools: { href: string; label: string }[]
}

export const TEAMS: Record<TeamId, TeamDefinition> = {
  sales: { id: "sales", label: "Sales", role: "sales_agent", blurb: "Capture new inquiries, send quotes and turn leads into orders.", memberHome: "/staff/sales", adminTools: [{ href: "/admin/leads", label: "Lead pipeline" }, { href: "/admin/quotes", label: "Leads & quotes" }, { href: "/admin/live-calls", label: "Live calls" }] },
  billing: { id: "billing", label: "Billing", role: "finance_team", blurb: "Track invoices and confirm payments before orders move to fulfilment.", memberHome: "/staff/operations", adminTools: [{ href: "/admin/payments", label: "Payments" }, { href: "/admin/orders", label: "Orders" }] },
  buying: { id: "buying", label: "Buying & Shipping", role: "buying_team", blurb: "Source the right parts, prepare shipments and add tracking details.", memberHome: "/staff/operations", adminTools: [{ href: "/admin/order-operations", label: "Order desk & buying" }, { href: "/admin/fulfillment", label: "Fulfilment & tracking" }] },
  support: { id: "support", label: "Support", role: "support_team", blurb: "Follow up after shipping, record resolutions and close out orders.", memberHome: "/staff/support", adminTools: [{ href: "/admin/chats", label: "Customer chats" }, { href: "/admin/customers", label: "Customers" }] },
}

export const isTeamId = (value: unknown): value is TeamId => typeof value === "string" && (TEAM_IDS as readonly string[]).includes(value)

/** Picks the requested team, falling back to Sales for a missing or unknown value. */
export const resolveTeam = (value: string | string[] | undefined): TeamId => {
  const one = Array.isArray(value) ? value[0] : value
  return isTeamId(one) ? one : "sales"
}

/** Plain-words access label. Managers get "All access"; everyone else stays "Limited access". */
export const accessBadge = (level: StaffAccessLevel) => (level === "all" ? "All access" : "Limited access")

/** Splits members into the team's limited staff and the all-access managers who can see every team. */
export function groupMembers<T extends { role: string; accessLevel: StaffAccessLevel }>(members: T[], team: TeamId) {
  const role = TEAMS[team].role
  return {
    team: members.filter(m => m.role === role && m.accessLevel !== "all"),
    managers: members.filter(m => m.accessLevel === "all"),
  }
}
