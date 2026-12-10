function parseDetails(raw) {
  if (raw == null) return {};
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return typeof raw === "object" ? raw : {};
}

export function resolveCoilTxTypeLabel(type, row, typeLabels = {}) {
  if (!type) return "—";
  const details = parseDetails(row?.details);
  if (type === "store_out" || type === "store_out_revert") {
    const entryType = String(details?.entry_type || "").trim().toLowerCase();
    if (entryType === "rm_rejection") {
      return type === "store_out_revert"
        ? "Store Out Revert — Vendor Return"
        : "Store Out — Vendor Return";
    }
    if (type === "store_out_revert") {
      if (details?.consume_balance_receive) return "Store In — Balance received";
      return typeLabels.store_out_revert || "Store Out Revert — Shop Floor";
    }
    return typeLabels.store_out || "Store Out — Shop Floor";
  }
  if (type === "consume") {
    if (details?.leftover_store_in) return "IPR — Consumed + Balance (Store In)";
    if (details?.consume_balance_receive && details?.incremental) {
      return "IPR — Extra consume on receive";
    }
    if (details?.full_consume) return "IPR — Fully consumed";
    return typeLabels.consume || "IPR — Consumed";
  }
  if (type === "ipr_reassign") {
    return typeLabels.ipr_reassign || "IPR — Reassign";
  }
  return typeLabels[type] || String(type).replace(/_/g, " ");
}

const TYPE_BADGE_CLASSES = {
  sticker_create: "bg-emerald-50 text-emerald-700 border-emerald-100",
  sticker_delete: "bg-rose-50 text-rose-700 border-rose-100",
  inward_link: "bg-emerald-50 text-emerald-700 border-emerald-100",
  inward_unlink: "bg-rose-50 text-rose-700 border-rose-100",
  store_out: "bg-blue-50 text-blue-600 border-blue-100",
  store_out_revert: "bg-orange-50 text-orange-600 border-orange-100",
  qc_check_pass: "bg-emerald-50 text-emerald-700 border-emerald-100",
  qc_check_fail: "bg-rose-50 text-rose-700 border-rose-100",
  qc_reject: "bg-rose-50 text-rose-700 border-rose-100",
  qc_reject_revert: "bg-orange-50 text-orange-600 border-orange-100",
  stock_adjustment_add: "bg-emerald-50 text-emerald-700 border-emerald-100",
  stock_adjustment_minus: "bg-rose-50 text-rose-700 border-rose-100",
  stock_adjustment_add_revert: "bg-rose-50 text-rose-700 border-rose-100",
  stock_adjustment_minus_revert: "bg-emerald-50 text-emerald-700 border-emerald-100",
  consume: "bg-rose-50 text-rose-700 border-rose-100",
  consume_revert: "bg-emerald-50 text-emerald-700 border-emerald-100",
  ipr_reassign: "bg-violet-50 text-violet-800 border-violet-100",
  ipr_reassign_revert: "bg-violet-50 text-violet-700 border-violet-100",
};

export function getCoilTxTypeBadgeClass(type) {
  return TYPE_BADGE_CLASSES[type] || "bg-slate-50 text-slate-600 border-slate-100";
}

export function getCoilStickerChipClass() {
  return "text-slate-700 bg-slate-50 ring-1 ring-inset ring-slate-200";
}

export { parseDetails };
