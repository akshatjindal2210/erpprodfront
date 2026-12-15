import { PROCESS_STAGE } from "@/apps/engineering/modules/process-master/processStages";
import { resolveInAppScanValue } from "@/platform/utils/global/publicQrScanValue";
import { normalizeScanInput } from "@/apps/ims/lib/helpers/qrScan";
import { machineMasterService } from "@/apps/engineering/lib/services/machineMaster";

/**
 * Bin scan from process stage → live tray / bin_flow (log → prod_bin_transaction_log):
 * - START → Output bin(s)  → end_bin (+OK assign)
 * - MID   → Input + Output → start_bin + end_bin (transfer)
 * - END   → Input bin(s)   → start_bin (−OK relieve)
 * UI names: Input = start_bin · Output = end_bin (multi allowed).
 */
export function binModeForStage(stage) {
  const s = Number(stage);
  if (s === PROCESS_STAGE.START) return "assign";
  if (s === PROCESS_STAGE.END) return "relieve";
  return "transfer"; // MID (or unknown)
}

/** Short UI label for which bin(s) this stage needs. */
export function binModeLabel(mode) {
  if (mode === "assign") return "Output bin(s)";
  if (mode === "relieve") return "Input bin(s)";
  return "Input + Output bin(s)";
}

/** Next scan field label. */
export function binScanFieldLabel(mode, target) {
  if (mode === "assign") return "Output bin";
  if (mode === "relieve") return "Input bin";
  return target === "end_bin" ? "Output bin" : "Input bin";
}

/** Strip public machine QR URL → plain macno. */
export function resolveMachineScanValue(raw) {
  const normalized = normalizeScanInput(raw);
  return String(resolveInAppScanValue(normalized) || normalized || "")
    .trim()
    .toUpperCase();
}

/** Resolve approved machine by scanned macno (or maccode if numeric id). */
export async function resolveMachineFromScan(raw, perms = {}) {
  const key = resolveMachineScanValue(raw);
  if (!key) throw new Error("Empty machine scan.");

  // Direct maccode id (digits only) — try helper by id first.
  if (/^\d+$/.test(key)) {
    try {
      const byId = await machineMasterService.getViewById(Number(key), perms);
      const row = byId?.data;
      if (row?.maccode) return row;
    } catch {
      /* fall through to macno search */
    }
  }

  const res = await machineMasterService.getViews({
    page: 1,
    limit: 20,
    search: key,
    ...perms,
  });
  const rows = Array.isArray(res?.data) ? res.data : [];
  const exact =
    rows.find((r) => String(r?.macno || "").trim().toUpperCase() === key) ||
    rows.find((r) => String(r?.maccode) === key) ||
    null;
  if (!exact?.maccode) throw new Error(`Machine not found: ${key}`);
  return exact;
}

export function qtyOrZero(v) {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Same target formula as desktop EntryModal.applyQty. */
export function calcTargetQty({ cavity, cycle, shiftHours }) {
  const cav = Number(String(cavity ?? "").replace(/,/g, ""));
  const cyc = Number(cycle);
  const hrs = Number(shiftHours);
  if (!(cav > 0 && cyc > 0 && hrs > 0)) return 0;
  return Math.floor((hrs * 3600) / cyc) * cav;
}

export function deriveQtyFields({ target_qty, prd_qty, rej_qty }) {
  const target = Number(target_qty) || 0;
  const prdBlank = prd_qty === "" || prd_qty == null;
  const rejBlank = rej_qty === "" || rej_qty == null;
  const produce = Math.min(Math.max(0, qtyOrZero(prd_qty) ?? 0), target || Infinity);
  const reject = Math.min(Math.max(0, qtyOrZero(rej_qty) ?? 0), produce);
  return {
    target_qty: target || "",
    prd_qty: prdBlank ? "" : produce,
    lose_qty: prdBlank ? "" : Math.max(0, target - produce),
    rej_qty: rejBlank ? "" : reject,
    ok_qty: prdBlank && rejBlank ? "" : Math.max(0, produce - reject),
  };
}
