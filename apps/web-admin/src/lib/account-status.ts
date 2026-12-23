/** Friendly labels + badge tones for admin-created account statuses. */

export type AccountStatusBadgeTone =
  | "success"
  | "info"
  | "warning"
  | "danger"
  | "outline";

export function accountStatusLabel(status?: string | null): string {
  switch ((status || "").toUpperCase()) {
    case "INVITED":
      return "Created – Email Pending";
    case "EMAIL_SENT":
      return "Email Sent";
    case "ACTIVE":
      return "Active";
    case "INACTIVE":
    case "SUSPENDED":
      return "Suspended";
    default:
      return (status || "").trim() || "-";
  }
}

export function accountStatusBadgeVariant(
  status?: string | null
): AccountStatusBadgeTone {
  switch ((status || "").toUpperCase()) {
    case "ACTIVE":
      return "success";
    case "EMAIL_SENT":
      return "info";
    case "INVITED":
      return "warning";
    case "INACTIVE":
    case "SUSPENDED":
      return "danger";
    default:
      return "outline";
  }
}
