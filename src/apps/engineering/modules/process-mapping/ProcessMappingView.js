"use client";

import { ArrowDown } from "lucide-react";
import { asList, normalizeRmItems } from "@/apps/engineering/modules/process-mapping/ProcessStagesBlock";

/**
 * Read-only mapping view — shows DB / API values only (no Item RM Master fill).
 * Columns: Process (Process Master name) | Machines (Machine Master labels) | RM (saved dcodes).
 */
export default function ProcessMappingView({
  stages = [],
  accent = "indigo",
  emptyHint = "No mapping yet.",
  title = null,
  connectingName,
  connectingLabel = "Connecting Stage",
  connectingBadge = "C",
}) {
  const list = asList(stages).filter((st) => asList(st.processes).length > 0);
  const isEmerald = accent === "emerald";
  const border = isEmerald ? "border-emerald-200" : "border-indigo-200";
  const head = isEmerald ? "bg-emerald-50 text-emerald-800" : "bg-indigo-50 text-indigo-800";
  const badge = isEmerald ? "bg-emerald-600" : "bg-indigo-600";
  const showConnecting = connectingName !== undefined;

  if (!list.length && !showConnecting) {
    return <p className="text-[11px] text-slate-500">{emptyHint}</p>;
  }

  return (
    <div className="space-y-2">
      {title ? (
        <p className="text-[10px] font-black uppercase tracking-wide text-slate-500">{title}</p>
      ) : null}

      {list.map((stage, sIdx) => (
        <div key={stage.key || `s-${sIdx}`}>
          {sIdx > 0 && (
            <div className="flex justify-center py-1 text-slate-400">
              <ArrowDown size={16} strokeWidth={2.25} />
            </div>
          )}

          <div className={`rounded-lg border bg-white ${border}`}>
            <div className={`flex items-center gap-2 rounded-t-lg border-b px-3 py-2 ${border} ${head}`}>
              <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white ${badge}`}>
                {sIdx + 1}
              </span>
              <span className="text-[11px] font-black uppercase tracking-wide">Stage {sIdx + 1}</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-left">
                <thead>
                  <tr className="border-b border-slate-100 text-[9px] font-bold uppercase tracking-wide text-slate-400">
                    <th className="px-3 py-1.5 font-bold">Process</th>
                    <th className="px-3 py-1.5 font-bold">Machines</th>
                    <th className="px-3 py-1.5 font-bold">RM</th>
                  </tr>
                </thead>
                <tbody>
                  {asList(stage.processes).map((proc, pIdx) => {
                    const machines = asList(proc.machines);
                    /** DB truth only — empty saved RM shows "—", never Item RM Master defaults. */
                    const rms = proc.rm_wire === false ? [] : normalizeRmItems(proc.rm_items);
                    const machineText = proc.all_mc
                      ? "All"
                      : machines.length
                        ? machines
                            .map((m) => m.machine_label || [m.macno, m.macname].filter(Boolean).join(" — ") || `Machine ${m.machine_id}`)
                            .join(", ")
                        : "—";
                    return (
                      <tr key={proc.process_id || pIdx} className="border-b border-slate-50 last:border-0">
                        <td className="px-3 py-2 align-top">
                          <span className="text-[12px] font-bold text-slate-800">
                            {proc.process_name || `Process ${proc.process_id}`}
                          </span>
                        </td>
                        <td className="px-3 py-2 align-top text-[11px] text-slate-600">{machineText}</td>
                        <td className="px-3 py-2 align-top text-[11px] text-slate-600">
                          {rms.length ? rms.map((r) => r.rm_item_desc || r.rm_item_code).join(", ") : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ))}

      {showConnecting ? (
        <div>
          {list.length > 0 && (
            <div className="flex justify-center py-1 text-slate-400">
              <ArrowDown size={16} strokeWidth={2.25} />
            </div>
          )}
          <div className={`rounded-lg border bg-white ${border}`}>
            <div className={`flex items-center gap-2 rounded-t-lg border-b px-3 py-2 ${border} ${head}`}>
              <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white ${badge}`}>
                {connectingBadge}
              </span>
              <span className="text-[11px] font-black uppercase tracking-wide">{connectingLabel}</span>
            </div>
            <div className="px-3 py-2.5">
              <p className="text-[12px] font-bold text-slate-800">{connectingName || "—"}</p>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
