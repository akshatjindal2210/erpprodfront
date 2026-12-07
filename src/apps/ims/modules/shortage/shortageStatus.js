/**
 * Shortage status (UI). Mirrors backend codes.
 * 0 Pending · 1 Approved · 2 Rejected · 3 Cancelled · 4 Accepted
 */

export const SHORTAGE_STATUS = {
  PENDING: 0,
  APPROVED: 1,
  REJECTED: 2,
  CANCELLED: 3,
  ACCEPTED: 4,
};

export const SHORTAGE_STATUS_LABEL = {
  [SHORTAGE_STATUS.PENDING]: "Pending",
  [SHORTAGE_STATUS.APPROVED]: "Approved",
  [SHORTAGE_STATUS.REJECTED]: "Rejected",
  [SHORTAGE_STATUS.CANCELLED]: "Cancelled",
  [SHORTAGE_STATUS.ACCEPTED]: "Accepted",
};

export function shortageStatusOf(row) {
  if (row?.status != null && row.status !== "" && Number.isFinite(Number(row.status))) {
    return Number(row.status);
  }
  return row?.approved ? SHORTAGE_STATUS.APPROVED : SHORTAGE_STATUS.PENDING;
}

/** IMS can cancel Pending / Approved / Rejected (status ≤ 2). Not Cancelled or Accepted. */
export const canCancelShortage = (row) => shortageStatusOf(row) <= SHORTAGE_STATUS.REJECTED;

export function shortageStatusLabel(rowOrStatus) {
  const code = typeof rowOrStatus === "object" && rowOrStatus != null
    ? shortageStatusOf(rowOrStatus)
    : Number(rowOrStatus);
  return SHORTAGE_STATUS_LABEL[code] || "Pending";
}

/** Latest remark text from JSON array (or plain string). */
export function latestShortageRemark(remarks) {
  if (remarks == null || remarks === "") return "";
  if (Array.isArray(remarks)) {
    if (!remarks.length) return "";
    const last = remarks[remarks.length - 1];
    return String(last?.remark ?? last?.text ?? "").trim();
  }
  if (typeof remarks === "string") {
    const t = remarks.trim();
    if (!t) return "";
    if (t.startsWith("[")) {
      try {
        const arr = JSON.parse(t);
        if (Array.isArray(arr) && arr.length) {
          const last = arr[arr.length - 1];
          return String(last?.remark ?? last?.text ?? "").trim();
        }
      } catch {
        return t;
      }
    }
    return t;
  }
  if (typeof remarks === "object" && remarks.remark != null) {
    return String(remarks.remark).trim();
  }
  return "";
}
