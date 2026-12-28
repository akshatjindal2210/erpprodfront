/**
 * Shortage status (UI). Mirrors backend shortageStatus.js.
 * Row has `statuscode` (number) + `status` (text):
 * 0 pending · 1 approved · 2 accepted · 3 reject · 4 cancel · 5 complete
 */

export const SHORTAGE_STATUS = {
  PENDING: 0,
  APPROVED: 1,
  ACCEPTED: 2,
  REJECTED: 3,
  CANCELLED: 4,
  COMPLETE: 5,
};

export const SHORTAGE_STATUS_LABEL = {
  [SHORTAGE_STATUS.PENDING]: "Pending",
  [SHORTAGE_STATUS.APPROVED]: "Approved",
  [SHORTAGE_STATUS.ACCEPTED]: "Accepted",
  [SHORTAGE_STATUS.REJECTED]: "Rejected",
  [SHORTAGE_STATUS.CANCELLED]: "Cancelled",
  [SHORTAGE_STATUS.COMPLETE]: "Complete",
};

/** Row → statuscode. Example: { statuscode: 2 } → 2. Missing → 0 (Pending). */
export function shortageStatusOf(row) {
  const code = Number(row?.statuscode);
  if (Number.isFinite(code)) return code;
  return SHORTAGE_STATUS.PENDING;
}

/** IMS can cancel Pending / Approved / Rejected. Not Accepted, Cancelled or Complete. */
export function canCancelShortage(row) {
  const code = shortageStatusOf(row);
  return code === SHORTAGE_STATUS.PENDING || code === SHORTAGE_STATUS.APPROVED || code === SHORTAGE_STATUS.REJECTED;
}

/** IMS can Complete Approved or Accepted entries. Example: { statuscode: 2 } → true · { statuscode: 0 } → false */
export function canCompleteShortage(row) {
  const code = shortageStatusOf(row);
  return code === SHORTAGE_STATUS.APPROVED || code === SHORTAGE_STATUS.ACCEPTED;
}

/** Accepted / Complete = Production (job card) or Purchase (schedule) has the line → locked in IMS (no edit / delete). */
export function isShortageLocked(row) {
  const code = shortageStatusOf(row);
  return code === SHORTAGE_STATUS.ACCEPTED || code === SHORTAGE_STATUS.COMPLETE;
}

/**
 * Message for a locked line (same text as the backend).
 * Example: (Accepted row, "delete") → "Cannot delete: this entry is already Accepted. Reject it or …"
 */
export function shortageLockedMessage(row, action = "edit") {
  return `Cannot ${action}: this entry is already ${shortageStatusLabel(row)}. Reject it or remove it from its job card / schedule first.`;
}

/** "Authorized" badge (Production / Purchase lists): Approved, Accepted or Complete. */
export function isShortageAuthorized(row) {
  const code = shortageStatusOf(row);
  return code === SHORTAGE_STATUS.APPROVED || code === SHORTAGE_STATUS.ACCEPTED || code === SHORTAGE_STATUS.COMPLETE;
}

/**
 * IMS approve is no longer needed. Pending, Rejected and Cancelled can be approved
 * (Cancelled → Approved puts the line back in the normal flow, no need to delete it).
 */
export function isShortageApprovalDone(row) {
  const code = shortageStatusOf(row);
  if (code === SHORTAGE_STATUS.PENDING) return false;
  if (code === SHORTAGE_STATUS.REJECTED) return false;
  if (code === SHORTAGE_STATUS.CANCELLED) return false;
  return true;
}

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

/* ─── Open entries from earlier months — shown in Pending yellow on IMS, Purchase, BOP and Maintain Job Card ─── */

/** Pending yellow, also used for open entries from an earlier month. */
export const PENDING_TONE = "[&_td]:bg-amber-50 [&_td:first-child]:shadow-[inset_3px_0_0_0_#f59e0b]";

/**
 * true when the server flagged the row as Old Month (`old_month`): still open and from a month before this one.
 * The rule lives in the backend (shortageStatus.isOpenOldLine / openOldMonthSql) — the page only reads the flag.
 */
export function isOldMonthRow(row) {
  return Boolean(row?.old_month);
}

/** Footer legend items shared by the shortage pages. */
export const PENDING_LEGEND = { label: "Pending", barColor: "#f59e0b" };
export const CURRENT_MONTH_LEGEND = { label: "Current Month", barColor: "#ffffff" };
export const CANCELLED_LEGEND = { label: "Cancelled", barColor: "#f43f5e" }; // Production / Purchase rejected = Cancelled
