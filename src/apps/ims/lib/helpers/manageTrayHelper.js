import { isStoreInTrayPendingSource } from "@/apps/ims/lib/helpers/storeInSource";

/** Store In blocked until OEM-tray packing is registered in Manage Tray. */
export const isManageTraySourceBlocked = (row) => isStoreInTrayPendingSource(row);

export function isManageTrayApproved(row) {
  return row?.approved === true || row?.approved === "true" || row?.approved === 1;
}

export function isManageTrayInUse(row) {
  return (Number(row?.used_count) || 0) > 0;
}

export function manageTrayLinkProgress(row) {
  const linked = Number(row?.link_count) || 0;
  const required = Number(row?.box_count) || 0;
  return { linked, required, complete: required > 0 && linked >= required };
}

export function manageTrayProgressLabel(row) {
  const { linked, required } = manageTrayLinkProgress(row);
  if (!required && !linked) return null;
  return `${linked}/${required || "?"}`;
}

export const MANAGE_TRAY_OP_LABELS = {
  assign: "Assign",
  link: "Assign",
  submit: "Assign",
  reassign: "Reassign",
  receive: "Receive",
};

export function manageTrayEntryTypeLabel(entryType) {
  const key = String(entryType ?? "").trim().toLowerCase();
  if (!key || key === "link" || key === "submit") return "Assign";
  return MANAGE_TRAY_OP_LABELS[key] || key.charAt(0).toUpperCase() + key.slice(1);
}

/** Same accents as ManageTrayStartModal: Assign sky · Reassign indigo · Receive emerald */
export function manageTrayEntryTypeTone(entryType) {
  const key = String(entryType ?? "").trim().toLowerCase();
  if (key === "reassign") return "text-indigo-800 bg-indigo-50 border-indigo-200";
  if (key === "receive") return "text-emerald-800 bg-emerald-50 border-emerald-200";
  // assign / link / submit / default
  return "text-sky-900 bg-sky-50 border-sky-200";
}

export function manageTrayRegisterHint(data) {
  const reg = data?.register_id ?? data?.id;
  const head = reg != null ? `#${reg}` : "Register";
  const n = Number(data?.link_count) || 0;
  const type = String(data?.type ?? data?.entry_type ?? "").trim().toLowerCase();

  if (type === "reassign") {
    return `${head} — ${n} tray move${n === 1 ? "" : "s"} logged.`;
  }
  if (type === "receive") {
    return n > 1 ? `${head} — ${n} trays logged in one entry.` : `${head} — tray received.`;
  }
  if (data?.approved) return `${head} — all on trays. Store In allowed.`;
  if (n > 0) return `${head} — ${n} assigned this save (packing may still be partial).`;
  return `${head} saved.`;
}

export function manageTrayStatusMeta(row) {
  if (isManageTrayApproved(row)) {
    return {
      label: "REGISTERED",
      className: "bg-emerald-50 text-emerald-600 border-emerald-100",
      progress: manageTrayProgressLabel(row),
    };
  }
  const linked = Number(row?.link_count) || 0;
  return {
    label: "PENDING",
    className: linked > 0 ? "bg-amber-50 text-amber-800 border-amber-200" : "bg-violet-50 text-violet-700 border-violet-100",
    progress: manageTrayProgressLabel(row),
  };
}

export function manageTrayPendingOpenCount(row) {
  return Number(row?.open_in_hand) || Number(row?.open_count) || 0;
}
