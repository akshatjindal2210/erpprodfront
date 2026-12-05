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
