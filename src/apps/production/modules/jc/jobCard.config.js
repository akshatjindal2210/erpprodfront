/**
 * Production time only (not calendar columns).
 * Calendar shift codes + per-day count come from Settings → Shifts.
 *
 *   SHIFT_HOURS = 8  → hours per shift (est. time / Qty·hours)
 */

export const SHIFT_HOURS = 8;

/**
 * Register list default span when From/To empty and can_view_days is unlimited.
 * Keep in sync with backend/src/apps/production/modules/jc/jobCard.config.js.
 */
export const JC_REGISTER_DEFAULT_DAYS = 90;

/**
 * Required Qty (KG) — same formula as backend `issueQtyKg` (Maintain Job Card + RM Store).
 * Keep ISSUE_QTY_EXTRA_PCT in sync with backend/src/apps/production/modules/jc/jobCard.config.js.
 */
export const ISSUE_QTY_EXTRA_PCT = 10;

export function issueQtyKg(gweight, qty) {
  const baseKg = Number(gweight) * Number(qty);
  if (!(baseKg > 0)) return null;
  const requiredKg = baseKg + (baseKg * ISSUE_QTY_EXTRA_PCT) / 100;
  return +requiredKg.toFixed(3);
}

/** Plan qty for create/edit — number > 0 (decimals allowed). */
export function parsePlanQty(raw) {
  if (raw === "" || raw == null) return { ok: false, message: "Qty is required." };
  const n = Number(raw);
  if (!Number.isFinite(n)) return { ok: false, message: "Qty must be a valid number." };
  if (n <= 0) return { ok: false, message: "Qty must be greater than 0." };
  return { ok: true, value: n };
}

/** Valid shift index: 1…shiftsPerDay (from Settings). If max omitted, any n >= 1. */
export function isValidShift(n, shiftsPerDay) {
  const v = Number(n);
  if (!Number.isFinite(v) || !Number.isInteger(v) || v < 1) return false;
  if (shiftsPerDay == null || shiftsPerDay === "") return true;
  return v <= Math.max(1, Number(shiftsPerDay) || 1);
}
