import { normalizeScanInput, parseBinScan, resolveBinScanCode } from "@/apps/ims/lib/helpers/qrScan";
import { resolveInAppScanValue } from "@/platform/utils/global/publicQrScanValue";
import { normalizeBinViewRow, pickBinFromViewsResponse } from "@/apps/production/lib/helpers/binViewsLookup";
import { binService } from "@/apps/production/lib/services/bin";
import { helperPerms } from "@/apps/ims/lib/helpers/helperPerms";

const STATUS_META = {
  pending: { label: "Pending", badgeClass: "bg-amber-50 text-amber-700 border-amber-100", actionLabel: "Pending", buttonClass: "bg-amber-600 hover:bg-amber-700" },
  active: { label: "Active", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-100", actionLabel: "Activate", buttonClass: "bg-emerald-600 hover:bg-emerald-700" },
  inactive: { label: "Inactive", badgeClass: "bg-slate-100 text-slate-600 border-slate-200", actionLabel: "Mark Inactive", buttonClass: "bg-slate-700 hover:bg-slate-800" },
  discard: { label: "Discard", badgeClass: "bg-orange-50 text-orange-700 border-orange-100", actionLabel: "Discard", buttonClass: "bg-orange-600 hover:bg-orange-700" },
  deleted: { label: "Deleted", badgeClass: "bg-rose-50 text-rose-700 border-rose-100", actionLabel: "Delete", buttonClass: "bg-rose-600 hover:bg-rose-700" },
};

export function normalizeBinStatus(value) {
  const raw = String(value ?? "").trim().toLowerCase();
  if (!raw) return "active";
  if (raw === "discarded") return "discard";
  if (raw === "deactivate" || raw === "deactive") return "inactive";
  return raw;
}

export function getBinStatusMeta(status) {
  return STATUS_META[normalizeBinStatus(status)] || STATUS_META.active;
}

export function isBinApproved(row) {
  if (row == null) return false;
  const value = row.approved;
  return value === true || value === 1 || String(value).toLowerCase() === "true";
}

export function isBinUsable(row) {
  return normalizeBinStatus(row?.status) === "active" && isBinApproved(row);
}

export function isBinHeld(row) {
  const status = normalizeBinStatus(row?.status);
  return status === "inactive" || status === "discard";
}

export function isBinInUse(row) {
  if (row?.box_uid) return true;
  const pool = String(row?.pool_status || "").trim().toLowerCase();
  return Boolean(pool) && pool !== "vacant";
}

export function isBinDeleted(row) {
  return normalizeBinStatus(row?.status) === "deleted";
}

export function getBinEffectiveStatus(row) {
  const status = normalizeBinStatus(row?.status);
  if (status === "inactive" || status === "discard" || status === "deleted") return status;
  if (!isBinApproved(row)) return "pending";
  return "active";
}

export function isBinPrintable(row) {
  return isBinUsable(row) && isBinApproved(row);
}

/** FG1, FG2, … FG10 — type then serial, not lexicographic code. */
export function sortBinsAsc(rows = []) {
  return [...(Array.isArray(rows) ? rows : [])].sort((a, b) => {
    const typeCmp = String(a?.type || "").localeCompare(String(b?.type || ""), undefined, { sensitivity: "base" });
    if (typeCmp) return typeCmp;
    const sa = Number(a?.serial_number);
    const sb = Number(b?.serial_number);
    if (Number.isFinite(sa) && Number.isFinite(sb) && sa !== sb) return sa - sb;
    return String(a?.code || "").localeCompare(String(b?.code || ""), undefined, { numeric: true, sensitivity: "base" });
  });
}

export function getBatchPendingCount(batch, Bins = []) {
  const fromBatch = Number(batch?.pending_count);
  if (Number.isFinite(fromBatch) && fromBatch >= 0) return fromBatch;
  if (isBinApproved(batch) || (Bins.length && isBinApproved(Bins[0]))) return 0;
  return Bins.filter((row) => !isBinHeld(row) && !isBinDeleted(row)).length;
}

export function getBatchHeldCount(batch, Bins = []) {
  const fromBatch = Number(batch?.inactive_count || 0);
  if (fromBatch > 0) return fromBatch;
  return Bins.filter((row) => isBinHeld(row)).length;
}

export function getBatchNonDeletedCount(batch, Bins = []) {
  const deleted = Number(batch?.deleted_count || 0);
  const fromBatch = Number(
    batch?.bin_count ?? batch?.tray_count ?? batch?.active_count ?? batch?.Bin_count ?? 0,
  );
  const total = fromBatch > 0 ? fromBatch : Bins.length;
  if (total > 0) return Math.max(0, total - deleted);
  return Bins.filter((row) => !isBinDeleted(row)).length;
}

/**
 * Bin QR / laser scan — aligned with backend `normalizeBinScanCode` (BinScanParse.js).
 * Send `normalizedRaw` to APIs; use `lookupKey` for UI locks / labels.
 */
export function parseBinScanForApi(rawScan) {
  const normalizedRaw = normalizeScanInput(rawScan);
  const inApp = resolveInAppScanValue(normalizedRaw) || normalizedRaw;
  const lookupKey = resolveBinScanCode(normalizedRaw);
  const preview = parseBinScan(inApp);
  const valid = !!(lookupKey || preview.id || preview.code);
  return { normalizedRaw, inApp, lookupKey, preview, valid };
}

export async function fetchBinByScan(rawScan, pageModule, action = "view") {
  const key = resolveBinScanCode(rawScan);
  if (!key) return null;
  const isId = /^\d+$/.test(key);
  const res = await binService.getViews({
    ...(isId ? { id: key } : { code: key }),
    ...helperPerms(pageModule, action),
  });
  return normalizeBinViewRow(pickBinFromViewsResponse(res));
}

export async function fetchBinViews(pageModule, params = {}, action = "view") {
  const res = await binService.getViews({ page: 1, limit: 5000, sortBy: "serial_number", order: "ASC", ...params, ...helperPerms(pageModule, action) });
  const list = Array.isArray(res?.data) ? res.data : [];
  return { ...res, data: list.map(normalizeBinViewRow).filter(Boolean) };
}

export async function fetchBinById(BinId, pageModule, action = "view") {
  if (BinId == null || String(BinId).trim() === "") return null;
  const res = await binService.getViews({ id: BinId, ...helperPerms(pageModule, action) });
  return normalizeBinViewRow(pickBinFromViewsResponse(res));
}
