"use client";

import { formatActivityLogValue } from "@/platform/utils/core/activityLogDisplay";
import { IMS_TABLE_CELL_TEXT } from "@/ui/common/list/listPageShellClasses";

/** Activity-log style expandable details: title + View details + SUMMARY pills. */
export default function ActivityLogDetailPills({
  title,
  pills = null,
  open = false,
  onToggle = null,
  emptyHint = "No extra details",
}) {
  const entries =
    pills && typeof pills === "object" && !Array.isArray(pills)
      ? Object.entries(pills).filter(([, v]) => v != null && String(v).trim() !== "")
      : [];
  const hasDetails = entries.length > 0;

  return (
    <div className="flex flex-col gap-1 py-1">
      <span className={`${IMS_TABLE_CELL_TEXT} whitespace-pre-wrap`}>{title || "—"}</span>
      {hasDetails && onToggle ? (
        <button
          type="button"
          onClick={onToggle}
          className="self-start text-[10px] font-bold text-indigo-600 hover:text-indigo-800 uppercase tracking-wide"
        >
          {open ? "Hide details" : "View details"}
        </button>
      ) : !hasDetails ? (
        <span className="text-[10px] text-slate-400 italic">{emptyHint}</span>
      ) : null}
      {open && hasDetails ? (
        <div className="flex flex-col gap-1 mt-1">
          <span className="text-[8px] font-black uppercase tracking-widest text-indigo-500">Summary</span>
          <div className="flex flex-wrap gap-1">
            {entries.map(([key, value]) => (
              <div
                key={key}
                className="flex flex-col bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded-sm min-w-[60px] max-w-full"
              >
                <span className="text-[7px] text-slate-400 uppercase font-black leading-none mb-0.5">{key}</span>
                <span className="text-[9px] text-slate-700 font-bold break-words whitespace-pre-wrap">
                  {formatActivityLogValue(value)}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Build entry-log pills from compact detail / changes (readable labels). */
export function entryLogPills(row = {}) {
  const out = {};
  const changes = row.changes;
  if (changes && typeof changes === "object" && !Array.isArray(changes) && Object.keys(changes).length) {
    for (const [label, value] of Object.entries(changes)) {
      if (value == null || value === "") continue;
      out[label] = value;
    }
    return out;
  }
  if (Array.isArray(changes) && changes.length) {
    for (const c of changes) {
      const label = String(c.label || c.field || "Field").trim();
      if (!label) continue;
      out[label] = `${c.from ?? "—"} → ${c.to ?? "—"}`;
    }
    return out;
  }

  const d = row.detail && typeof row.detail === "object" ? row.detail : {};
  const snap = d.snap && typeof d.snap === "object" ? d.snap : {};
  const add = (label, value) => {
    if (value == null || value === "") return;
    out[label] = value;
  };
  add("JC", row.pjobcardno || d.jc || snap.pjobcardno);
  add("Machine", row.machine_label || row.machine_no || d.machine || snap.machine);
  add("Shift", d.shift ?? snap.shift ?? row.shift);
  add("Prd", d.prd ?? d.prdqty ?? snap.prdqty ?? row.prdqty);
  add("OK", d.ok ?? d.okqty ?? snap.okqty ?? row.okqty);
  add("Rej", d.rej ?? d.rejqty ?? snap.rejqty ?? row.rejqty);
  add("Loss", d.lose ?? d.loseqty ?? snap.loseqty ?? row.loseqty);
  add("In bin", row.inbin_label || d.inbin || snap.inbin || row.inbin);
  add("Out bin", row.outbin_label || d.outbin || snap.outbin || row.outbin);
  add("Remark", d.remark || snap.remark || row.remark);
  add("Process", row.run_proc_name);
  return out;
}

export function entryLogTitle(row = {}) {
  const type = String(row.type || "").toLowerCase();
  const id = row.entrydoc != null ? String(row.entrydoc) : null;
  const verb = type === "create" ? "Created" : type === "delete" ? "Deleted" : type === "update" ? "Updated" : "Entry";
  // Always short IMS title — never dump long "Created · JC JC-…" prose here
  if (id) return `${verb} entry, id ${id}`;
  const s = String(row.summary || "").trim();
  if (s && !s.includes(" · ")) return s;
  return `${verb} entry`;
}
