/** Labels for append-only prod_bin_transaction_log (PE + Bin Manage history). One row per bin: aqty (in) / mqty (out). */

export const BIN_TX_TYPES = {
  ASSIGN: "assign",
  TRANSFER: "transfer",
  RELIEVE: "relieve",
  LOCATION: "location",
  DELETE: "delete",
};

export const BIN_TX_SOURCES = {
  BIN_MANAGE: "bin_manage",
  PRODUCTION_ENTRY: "production_entry",
};

export const BIN_TX_TYPE_LABELS = {
  [BIN_TX_TYPES.ASSIGN]: "Assign",
  [BIN_TX_TYPES.TRANSFER]: "Transfer",
  [BIN_TX_TYPES.RELIEVE]: "Relieve",
  [BIN_TX_TYPES.LOCATION]: "Location",
  [BIN_TX_TYPES.DELETE]: "Delete",
};

export const BIN_TX_TYPE_BADGE = {
  [BIN_TX_TYPES.ASSIGN]: "bg-emerald-50 text-emerald-800 border-emerald-200",
  [BIN_TX_TYPES.TRANSFER]: "bg-sky-50 text-sky-800 border-sky-200",
  [BIN_TX_TYPES.RELIEVE]: "bg-amber-50 text-amber-900 border-amber-200",
  [BIN_TX_TYPES.LOCATION]: "bg-slate-50 text-slate-700 border-slate-200",
  [BIN_TX_TYPES.DELETE]: "bg-rose-50 text-rose-800 border-rose-200",
};

export function resolveBinTxTypeLabel(type) {
  const key = String(type || "").toLowerCase().trim();
  return BIN_TX_TYPE_LABELS[key] || key || "—";
}

export function getBinTxTypeBadgeClass(type) {
  const key = String(type || "").toLowerCase().trim();
  return BIN_TX_TYPE_BADGE[key] || "bg-slate-50 text-slate-600 border-slate-200";
}

/** Ref label from columns only — no note parsing. */
export function binTxSourceLabel(row) {
  const src = String(row?.source || "").toLowerCase();
  const ref = Number(row?.sourceref ?? row?.source_ref) > 0 ? Number(row.sourceref ?? row.source_ref) : null;

  if (src === BIN_TX_SOURCES.PRODUCTION_ENTRY) {
    return ref ? `Production Entry · #${ref}` : "Production Entry";
  }
  if (String(row?.type || "").toLowerCase() === BIN_TX_TYPES.DELETE) {
    return ref ? `Material Handling · delete #${ref}` : "Material Handling · delete";
  }
  return ref ? `Material Handling · #${ref}` : "Bin Manage";
}

/** Legacy encoded notes (PE#…|action=apply|in=…|out=…) — hide; not user remarks. */
function isLegacyEncodedNote(note) {
  const n = String(note || "");
  return /(?:^|\|)action=(?:apply|reverse)\b/i.test(n) || /\|(?:in|out)=/i.test(n);
}

/** Plain note / remark — display only, no parse / no apply·reverse. */
export function binTxNoteText(row) {
  const n = String(row?.note || "").trim();
  if (!n || isLegacyEncodedNote(n)) return "—";
  return n;
}

export function binTxJcText(row) {
  return String(row?.pjobcardno || "").trim() || "—";
}

/** Bin path from columns only (startcode / endcode / bincode). */
export function binTxBinText(row) {
  const start = String(
    row?.startcode || row?.data?.startcode || row?.data?.start_code || row?.start_bin_code || ""
  ).trim();
  const end = String(
    row?.endcode || row?.data?.endcode || row?.data?.end_code || row?.end_bin_code || ""
  ).trim();
  const code = String(row?.bincode || row?.data?.bincode || "").trim();
  if (start && end && start !== end) return `${start} → ${end}`;
  if (end) return end;
  if (start) return start;
  if (code) return code;
  return "—";
}

/** Combined JC + bin (search / export helpers). */
export function binTxDetailText(row) {
  const jc = binTxJcText(row);
  const bin = binTxBinText(row);
  const parts = [];
  if (jc !== "—") parts.push(jc);
  if (bin !== "—") parts.push(bin);
  return parts.join(" · ") || "—";
}
