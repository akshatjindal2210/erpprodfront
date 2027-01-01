export const BIN_MANAGE_TYPE_LABELS = {
  assign: "Assign",
  handover: "Handover",
  complete: "Complete",
  transfer: "Transfer",
  relieve: "Relieve",
  location: "Location",
};

/** Live tray `entrytype` — where last qty/JC came from. */
export const BIN_LIVE_ENTRY_LABELS = {
  create: "Create",
  handover: "Handover",
  complete: "Complete",
  production: "Production",
  assign: "Assign",
  transfer: "Transfer",
  relieve: "Relieve",
  location: "Location",
  closed: "Relieved",
};

/** Short details of a scanned Root Card. */
export function rootCardMeta(bin) {
  if (!bin) return null;
  return [
    bin.bincode ? `Bin ${bin.bincode}` : bin.rootcode ? "No bin" : null,
    bin.pjobcardno,
    bin.lot != null ? `Lot ${bin.lot}` : null,
    Number(bin.qty) > 0 ? `Qty ${Number(bin.qty)}` : null,
    bin.run_proc_name ? `${bin.run_proc_name} → ${bin.next_proc_name || "End"}` : null,
    bin.location_no ? `Loc ${bin.location_no}` : null,
  ].filter(Boolean).join(" · ") || null;
}

export function binManageTypeLabel(type) {
  const key = String(type ?? "").trim().toLowerCase();
  return BIN_MANAGE_TYPE_LABELS[key] || (key ? key.charAt(0).toUpperCase() + key.slice(1) : "—");
}

export function binLiveEntryTypeLabel(entrytype) {
  const key = String(entrytype ?? "").trim().toLowerCase();
  return BIN_LIVE_ENTRY_LABELS[key] || (key ? key.charAt(0).toUpperCase() + key.slice(1) : "—");
}

/** Assign sky · Transfer indigo · Relieve emerald · Location amber · Production rose */
export function binManageTypeTone(type) {
  const key = String(type ?? "").trim().toLowerCase();
  if (key === "production") return "text-rose-800 bg-rose-50 border-rose-200";
  if (key === "transfer") return "text-indigo-800 bg-indigo-50 border-indigo-200";
  if (key === "relieve") return "text-emerald-800 bg-emerald-50 border-emerald-200";
  if (key === "location") return "text-amber-900 bg-amber-50 border-amber-200";
  return "text-sky-900 bg-sky-50 border-sky-200";
}

/** Ref docno — production entry in red. */
export function binLiveRefClass(entrytype) {
  return String(entrytype || "").toLowerCase() === "production"
    ? "font-mono font-bold text-rose-600"
    : "font-mono font-bold text-slate-700";
}

/**
 * Process stage stored as bin_role:
 * START → End column · END → Start column · MID → both
 */
export function binManageBinRole(row) {
  return String(row?.data?.bin_role || "").trim().toLowerCase();
}

function uniqJoin(parts) {
  const list = [];
  const seen = new Set();
  for (const p of parts) {
    const s = String(p || "").trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    list.push(s);
  }
  return list.length ? list.join(", ") : null;
}

function batchLines(row) {
  return Array.isArray(row?.data?.lines) ? row.data.lines : [];
}

export function binManageStartDisplay(row) {
  const lines = batchLines(row);
  if (lines.length > 1) {
    const fromLines = uniqJoin(
      lines.map((L) => {
        if (L.start_code && L.end_code) return L.start_code;
        return L.start_code || null;
      })
    );
    if (fromLines) return fromLines;
  }

  const role = binManageBinRole(row);
  // Assign shows the Root Card that was attached to the bin.
  if (row?.type === "assign" && /^RC_/i.test(row?.data?.start_code || "")) return row.data.start_code;
  // Process START = destination in End column only
  if (role === "start") return null;
  if (role === "end") {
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
  const lines = batchLines(row);
  const type = String(row?.type || "").toLowerCase();
  if (lines.length > 1) {
    return uniqJoin(
      lines.map((L) => {
        // Location type: bin codes only (location has its own column)
        if (type === "location") return L.code || L.end_code || null;
        if (L.start_code && L.end_code) return `${L.start_code} → ${L.end_code}`;
        return L.end_code || L.code || L.start_code || null;
      })
    );
  }

  const role = binManageBinRole(row);
  // Process END = last source in Start column only
  if (role === "end") return null;
  if (role === "start") {
    const code = row?.data?.end_code || row?.data?.code;
    if (code) return String(code).trim();
    const id = row?.end_bin ?? row?.start_bin;
    return id != null ? String(id) : null;
  }
  const code = row?.data?.end_code || row?.data?.code;
  if (code) return String(code).trim();
  return row?.end_bin != null ? String(row.end_bin) : null;
}

/** Prefer location_no — batch lines listed comma-separated (no +1 / ×n). */
export function binManageLocationDisplay(row) {
  const lines = batchLines(row);
  if (lines.length > 0) {
    const nos = uniqJoin(lines.map((L) => L.location_no));
    if (nos) return nos;
  }
  const no = row?.location_no || row?.data?.location_no;
  if (no != null && String(no).trim() !== "") return String(no).trim();
  return null;
}

/** All bin codes in one cell — comma-separated (IMS list style). */
export function binManageBinsDisplay(row) {
  const lines = batchLines(row);
  if (lines.length > 0) {
    const codes = [];
    for (const L of lines) {
      if (L.start_code) codes.push(L.start_code);
      if (L.end_code) codes.push(L.end_code);
      else if (L.code) codes.push(L.code);
    }
    const joined = uniqJoin(codes);
    if (joined) return joined;
  }
  return uniqJoin([binManageStartDisplay(row), binManageEndDisplay(row)]);
}

/**
 * Qty at bin level:
 * - multi lines → `BIN (qty), BIN (qty)`
 * - setup 0 → Setup
 * - else head qty
 */
export function binManageQtyDisplay(row) {
  const lines = batchLines(row);
  const setup = row?.data?.setup === true;
  if (lines.length > 1) {
    const parts = lines.map((L) => {
      const code = String(L.code || L.end_code || L.start_code || "").trim();
      if (!code) return null;
      const q = L.qty;
      if (setup && !(Number(q) > 0)) return `${code} (Setup)`;
      if (q != null && q !== "") return `${code} (${Number(q)})`;
      return `${code} (—)`;
    });
    return uniqJoin(parts);
  }
  if (setup && !(Number(row?.qty) > 0)) return "Setup";
  if (row?.qty != null && row.qty !== "") return String(Number(row.qty));
  return null;
}
