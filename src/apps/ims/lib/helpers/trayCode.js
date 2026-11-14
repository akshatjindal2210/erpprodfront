/**
 * Tray QR codes — align with backend `trayCode.js` (FG | RM | PRD only; not PLASTIC/IRON/BIN/TOTE).
 */

/** Legacy `FG1` / `PRD5` or segmented `FG_A_001` / `PRD_A_1`. */
export const TRAY_CODE_RE = /^(?:FG|RM|PRD|PROD)(?:\d+|_[A-Z0-9]{1,10}_\d+)$/i;

export function normalizeTrayLookupCode(code) {
  const c = String(code ?? "").trim().toUpperCase();
  if (!c) return c;

  const segmented = /^(FG|RM|PRD|PROD)_([A-Z0-9]{1,10})_(\d+)$/.exec(c);
  if (segmented) {
    const type = segmented[1];
    const cat = segmented[2];
    const serial = parseInt(segmented[3], 10);
    if (!Number.isFinite(serial)) return c;
    if (type === "FG" || type === "RM") {
      return `${type}_${cat}_${String(serial).padStart(3, "0")}`;
    }
    return `${type}_${cat}_${serial}`;
  }

  const legacy = /^(FG|RM|PRD|PROD)(\d+)$/.exec(c);
  if (!legacy) return c;
  const type = legacy[1];
  const n = parseInt(legacy[2], 10);
  if (!Number.isFinite(n)) return c;
  if (type === "FG" || type === "RM") return `${type}${String(n).padStart(3, "0")}`;
  return `${type}${n}`;
}
