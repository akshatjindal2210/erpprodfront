export const BIN_MANAGE_TYPE_LABELS = {
  assign: "Assign",
  transfer: "Transfer",
  relieve: "Relieve",
  location: "Location",
};

export function binManageTypeLabel(type) {
  const key = String(type ?? "").trim().toLowerCase();
  return BIN_MANAGE_TYPE_LABELS[key] || (key ? key.charAt(0).toUpperCase() + key.slice(1) : "—");
}

/** Assign sky · Transfer indigo · Relieve emerald · Location amber */
export function binManageTypeTone(type) {
  const key = String(type ?? "").trim().toLowerCase();
  if (key === "transfer") return "text-indigo-800 bg-indigo-50 border-indigo-200";
  if (key === "relieve") return "text-emerald-800 bg-emerald-50 border-emerald-200";
  if (key === "location") return "text-amber-900 bg-amber-50 border-amber-200";
  return "text-sky-900 bg-sky-50 border-sky-200";
}

export function binManageTransferModeLabel(mode) {
  const key = String(mode ?? "").trim().toLowerCase();
  if (key === "full") return "Full";
  if (key === "partial") return "Partial";
  return "—";
}

/** Setup assign: bin_role start|end — which table column shows the bin. */
export function binManageBinRole(row) {
  return String(row?.data?.bin_role || "").trim().toLowerCase();
}

export function binManageStartDisplay(row) {
  const role = binManageBinRole(row);
  if (role === "end") return null;
  if (role === "start") {
    const code = row?.data?.start_code || row?.data?.code;
    if (code) return String(code).trim();
    const id = row?.start_bin ?? row?.end_bin;
    return id != null ? String(id) : null;
  }
  const code = row?.data?.start_code;
  if (code) return String(code).trim();
  return row?.start_bin != null ? String(row.start_bin) : null;
}

export function binManageEndDisplay(row) {
  const role = binManageBinRole(row);
  if (role === "start") return null;
  const code = row?.data?.end_code || row?.data?.code;
  if (code) return String(code).trim();
  return row?.end_bin != null ? String(row.end_bin) : null;
}

/** Prefer location_no — never show raw #id. */
export function binManageLocationDisplay(row) {
  const no = row?.location_no || row?.data?.location_no;
  if (no != null && String(no).trim() !== "") return String(no).trim();
  return null;
}
