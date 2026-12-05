/** Labels for append-only prod_bin_tx_log (PE + Bin Manage history). Event log — not a running ledger. */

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

/** PE notes: PE#123|action=apply · Bin Manage delete: action=delete|reg#… */
export function parseBinTxNote(note) {
  const raw = String(note || "").trim();
  if (!raw) return { pe: null, action: null, reg: null };
  const pe = (raw.match(/PE#(\d+)/i) || [])[1] || null;
  const action = (raw.match(/action=([a-z_]+)/i) || [])[1]?.toLowerCase() || null;
  const reg = (raw.match(/reg#(\d+)/i) || [])[1] || null;
  return {
    pe: pe ? Number(pe) : null,
    action,
    reg: reg ? Number(reg) : null,
  };
}

export function binTxSourceLabel(row) {
  const src = String(row?.source || "").toLowerCase();
  const meta = parseBinTxNote(row?.note);
  const ref = Number(row?.sourceref ?? row?.source_ref) > 0 ? Number(row.sourceref ?? row.source_ref) : null;
  const pe = meta.pe || (src === BIN_TX_SOURCES.PRODUCTION_ENTRY ? ref : null);

  if (src === BIN_TX_SOURCES.PRODUCTION_ENTRY || pe) {
    const act = meta.action === "reverse" ? "reverse" : meta.action || "apply";
    return pe ? `PE #${pe} · ${act}` : `PE · ${act}`;
  }

  if (String(row?.type || "").toLowerCase() === "delete" || meta.action === "delete") {
    const reg = meta.reg || ref;
    return reg ? `Bin Manage · delete #${reg}` : "Bin Manage · delete";
  }

  return ref ? `Bin Manage · #${ref}` : "Bin Manage";
}

/**
 * Event direction for log qty (add / minus / move).
 * assign apply → +add · assign reverse → −minus
 * relieve apply → −minus · relieve reverse → +add
 * transfer → move · delete → minus
 */
export function binTxQtyDirection(row) {
  const type = String(row?.type || "").toLowerCase().trim();
  const action = parseBinTxNote(row?.note).action;
  const isReverse = action === "reverse";

  if (type === BIN_TX_TYPES.ASSIGN) return isReverse ? "minus" : "add";
  if (type === BIN_TX_TYPES.RELIEVE) return isReverse ? "add" : "minus";
  if (type === BIN_TX_TYPES.DELETE) return "minus";
  if (type === BIN_TX_TYPES.TRANSFER) return "move";
  return null;
}

export function binTxQtyDisplay(row) {
  const raw = row?.qty;
  const qty = raw != null && Number.isFinite(Number(raw)) ? Number(raw) : null;
  if (qty == null) {
    return { text: "—", dir: null, className: "text-slate-400 tabular-nums text-[11px]" };
  }
  const dir = binTxQtyDirection(row);
  if (dir === "add") {
    return {
      text: `+${qty}`,
      dir,
      className: "text-emerald-700 font-bold tabular-nums text-[11px]",
    };
  }
  if (dir === "minus") {
    return {
      text: `−${qty}`,
      dir,
      className: "text-rose-700 font-bold tabular-nums text-[11px]",
    };
  }
  return {
    text: String(qty),
    dir: dir || null,
    className: "text-slate-800 tabular-nums text-[11px] font-semibold",
  };
}

/** Job card no as stored — e.g. JC-14322. */
export function binTxJcText(row) {
  return String(row?.pjobcardno || "").trim() || "—";
}

/** Bin path only: transfer shows start → end; assign/relieve shows the tray code. */
export function binTxBinText(row) {
  const note = String(row?.note || "");
  const noteIn = (note.match(/(?:^|\|)in=([^|]+)/i) || [])[1]?.trim() || "";
  const noteOut = (note.match(/(?:^|\|)out=([^|]+)/i) || [])[1]?.trim() || "";
  const start = String(
    row?.startcode || row?.data?.startcode || row?.data?.start_code || row?.start_bin_code || noteIn || ""
  ).trim();
  const end = String(
    row?.endcode || row?.data?.endcode || row?.data?.end_code || row?.end_bin_code || noteOut || ""
  ).trim();
  if (start && end && start !== end) return `${start} → ${end}`;
  if (end) return end;
  if (start) return start;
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
