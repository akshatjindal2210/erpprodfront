"use client";

/**
 * Maintain Job Card → Activity Log (IMS style — same layout as QC Hold "Transaction log").
 * Data: POST /production/jc/activity (backend jobCardActivity.service.js → mst_activity_logs):
 *   Job Card entries (create / update / delete with field changes) + this prime item's Shortage decisions.
 */
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "react-toastify";

import Drawer from "@/ui/primitives/Drawer";
import { jobCardService } from "@/apps/production/lib/services/jobCard";
import { formatDateTime } from "@/platform/utils/core/utilHelper";
import { formatActivityLogActionLabel, getActivityLogActionBadgeClass } from "@/platform/utils/core/activityLogDisplay";

/** Timeline dot colour per action (same as IMS QC Hold log). */
const DOT = {
  CREATE: "bg-indigo-500 border-indigo-200",
  UPDATE: "bg-blue-500 border-blue-200",
  APPROVE: "bg-emerald-500 border-emerald-200",
  MERGE: "bg-violet-500 border-violet-200",
  DELETE: "bg-rose-500 border-rose-200",
  REJECT: "bg-rose-500 border-rose-200",
  UNAPPROVE: "bg-amber-500 border-amber-200",
};
const MERGE_BADGE = "bg-violet-50 text-violet-700 border-violet-100";

/** Commas only for quantities — IDs / numbers like 1558 stay as they are. */
const show = (field, v) =>
  v == null || v === "" ? "—" : /qty/i.test(field) && /^-?\d+(\.\d+)?$/.test(String(v)) ? Number(v).toLocaleString() : String(v);

/** IMS field chip: tiny label + bold value (old → new only when old value exists). */
function FieldChip({ change }) {
  const hasFrom = change.from != null && change.from !== "";
  const wide = String(change.to ?? "").length > 24 || (hasFrom && String(change.from).length > 24);
  return (
    <div className={`bg-slate-50 border border-slate-100 px-1.5 py-1 min-w-0 ${wide ? "col-span-2" : ""}`}>
      <div className="text-[7px] text-slate-400 uppercase font-black tracking-wide leading-none mb-0.5">{change.field}</div>
      <div className="text-[10px] text-slate-800 font-bold break-words leading-snug">
        {hasFrom ? <span className="text-slate-400 font-semibold">{show(change.field, change.from)} → </span> : null}
        {show(change.field, change.to)}
      </div>
    </div>
  );
}

/**
 * Optional (reused by Purchase → Shortage schedule):
 *   load(docno) → Promise<{ data: rows }>  (default: job card activity)
 *   subtitle    → drawer description       (default: "Job Card …")
 */
export default function JobCardActivityDrawer({ card, onClose, load = null, subtitle = null }) {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState([]);
  const docno = Number(card?.docno ?? card?.job_card_docno);

  useEffect(() => {
    let live = true;
    const loader = load || jobCardService.getActivity;
    loader(docno)
      .then((res) => live && setRows(Array.isArray(res?.data) ? res.data : []))
      .catch((err) => live && toast.error(err?.message || "Failed to load activity log."))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [docno, load]);

  const titleNo = card?.job_card_no || card?.pjobcardno || "";

  return (
    <Drawer
      isOpen
      onClose={onClose}
      onSubmit={onClose}
      title="Activity Log"
      description={subtitle || (titleNo ? `Job Card ${titleNo}` : "Job card history")}
      maxWidth="max-w-lg"
      closeOnOutside
      footer={
        <div className="text-[10px] text-slate-500 font-medium">
          {loading ? "Loading…" : rows.length ? `${rows.length} event${rows.length === 1 ? "" : "s"}` : "No events"}
        </div>
      }
    >
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-slate-500 text-xs font-bold uppercase">
          <Loader2 size={14} className="animate-spin" /> Loading
        </div>
      ) : !rows.length ? (
        <p className="py-8 text-center text-xs text-slate-500 font-semibold px-4">
          {load || titleNo
            ? "No activity recorded yet."
            : "No activity yet for this job card. New Accepts log here; it may stay empty until you save the job card."}
        </p>
      ) : (
        <>
          <div className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-2">Events</div>
          <ol className="relative ml-2 border-l-2 border-slate-200 pl-5">
            {rows.map((row, idx) => (
              <li key={row.id} className={`relative ${idx === rows.length - 1 ? "pb-1" : "pb-5"}`}>
                <span
                  className={`absolute -left-[1.55rem] top-1.5 h-3 w-3 rounded-full border-2 ${DOT[row.action] || "bg-slate-400 border-slate-200"}`}
                  aria-hidden
                />
                <div className="bg-white border border-slate-200">
                  <div className="px-3 py-2.5 border-b border-slate-100 flex items-start justify-between gap-2">
                    <div className="min-w-0 flex flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-1.5 py-0.5 border text-[8px] font-black uppercase tracking-widest ${
                            row.action === "MERGE" ? MERGE_BADGE : getActivityLogActionBadgeClass(row.action)
                          }`}
                        >
                          {row.action === "MERGE" ? "Merge" : formatActivityLogActionLabel(row.action)}
                        </span>
                        <span className="text-[8px] font-black uppercase tracking-widest text-slate-400">{row.source}</span>
                        <span className="text-[10px] text-slate-400 font-medium">{formatDateTime(row.at)}</span>
                      </div>
                      <p className="text-[12px] text-slate-900 font-bold leading-snug">{row.title}</p>
                      <p className="text-[10px] text-slate-500 font-semibold uppercase tracking-wide">
                        By {row.user}
                        {row.status ? ` · ${row.status}` : ""}
                      </p>
                    </div>
                    <span className="text-[9px] text-slate-400 font-mono shrink-0">#{rows.length - idx}</span>
                  </div>
                  {row.changes?.length ? (
                    <div className="px-3 py-2 grid grid-cols-2 gap-1.5">
                      {row.changes.map((c) => (
                        <FieldChip key={c.field} change={c} />
                      ))}
                    </div>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </Drawer>
  );
}
