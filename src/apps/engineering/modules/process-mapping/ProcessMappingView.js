"use client";

import { useState } from "react";
import { ArrowDown, ChevronDown, ChevronRight } from "lucide-react";
import { asList, normalizeRmItems, hasEndProcess } from "@/apps/engineering/modules/process-mapping/ProcessStagesBlock";

function stageSummary(stage) {
  const n = asList(stage.processes).map((p) => p.process_name || `Process ${p.process_id}`).filter(Boolean);
  if (!n.length) return "Empty";
  const Or = <span className="font-black text-slate-700"> Or </span>;
  return <>{n[0]}{n[1] ? <>{Or}{n[1]}</> : null}{n.length > 2 ? ` +${n.length - 2}` : null}</>;
}

/**
 * Read-only mapping view — shows DB / API values only (no Item RM Master fill).
 * Columns: Process | Machines | RM.
 * `collapsible` (FG prime source): stage headers toggle; default collapsed to save scroll space.
 */
export default function ProcessMappingView({
  stages = [],
  accent = "indigo",
  emptyHint = "No mapping yet.",
  title = null,
  connectingName,
  connectingLabel = "Connecting Stage",
  connectingBadge = "C",
  collapsible = false,
  defaultCollapsed = false,
}) {
  const list = asList(stages).filter((st) => asList(st.processes).length > 0);
  const isEmerald = accent === "emerald";
  const border = isEmerald ? "border-emerald-200" : "border-indigo-200";
  const head = isEmerald ? "bg-emerald-50 text-emerald-800" : "bg-indigo-50 text-indigo-800";
  const badge = isEmerald ? "bg-emerald-600" : "bg-indigo-600";
  // FG: end already in stages → hide legacy trailing End block (avoid duplicate).
  const showConnecting = connectingName !== undefined && !(isEmerald && hasEndProcess(list) && connectingLabel === "End Stage");
  const endStageIdx = isEmerald && list.length && hasEndProcess([list[list.length - 1]]) ? list.length - 1 : -1;

  /** Keys open when expanded. Start empty if defaultCollapsed. */
  const [open, setOpen] = useState(() => {
    if (!collapsible || defaultCollapsed) return new Set();
    const keys = list.map((_, i) => `s-${i}`);
    if (showConnecting) keys.push("connecting");
    return new Set(keys);
  });

  const isOpen = (key) => !collapsible || open.has(key);
  const toggle = (key) => {
    if (!collapsible) return;
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  if (!list.length && !showConnecting) {
    return <p className="text-[11px] text-slate-500">{emptyHint}</p>;
  }

  return (
    <div className="space-y-2">
      {title ? (
        <p className="text-[10px] font-black uppercase tracking-wide text-slate-500">{title}</p>
      ) : null}

      {list.map((stage, sIdx) => {
        const key = `s-${sIdx}`;
        const expanded = isOpen(key);
        const isEndStage = endStageIdx === sIdx;
        return (
          <div key={stage.key || key}>
            {sIdx > 0 && (
              <div className="flex justify-center py-1 text-slate-400">
                <ArrowDown size={16} strokeWidth={2.25} />
              </div>
            )}

            <div className={`rounded-lg border bg-white ${border}`}>
              <button
                type="button"
                className={`flex w-full items-center gap-2 rounded-t-lg border-b px-3 py-2 text-left ${border} ${head} ${
                  collapsible ? "cursor-pointer hover:opacity-90" : "cursor-default"
                } ${!expanded && collapsible ? "rounded-b-lg border-b-0" : ""}`}
                onClick={() => toggle(key)}
                disabled={!collapsible}
                aria-expanded={expanded}
              >
                <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${badge}`}>
                  {isEndStage ? "E" : sIdx + 1}
                </span>
                <span className="min-w-0 flex-1 truncate text-[11px] font-black uppercase tracking-wide">
                  {isEndStage ? "End Stage" : `Stage ${sIdx + 1}`}
                  {collapsible && !expanded ? (
                    <span className="ml-2 font-semibold normal-case tracking-normal text-slate-500">
                      · {stageSummary(stage)}
                    </span>
                  ) : null}
                </span>
                {collapsible ? (
                  expanded ? <ChevronDown size={16} className="shrink-0 opacity-70" /> : <ChevronRight size={16} className="shrink-0 opacity-70" />
                ) : null}
              </button>

              {expanded ? (
                <div className="overflow-x-auto px-3 py-2">
                  <table className="w-full table-fixed border-collapse text-left">
                    <colgroup>
                      <col className="w-[22%]" />
                      <col className="w-[39%]" />
                      <col className="w-[39%]" />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-slate-100 text-[9px] font-bold uppercase tracking-wide text-slate-400">
                        <th className="pb-1.5 pr-2 font-bold">Process</th>
                        <th className="pb-1.5 pr-2 font-bold">Machines</th>
                        <th className="pb-1.5 font-bold">RM</th>
                      </tr>
                    </thead>
                    <tbody>
                      {asList(stage.processes).map((proc, pIdx) => {
                        const machines = asList(proc.machines);
                        const rms = proc.rm_wire === false ? [] : normalizeRmItems(proc.rm_items);
                        // Match editor: Machine (inhouse) OFF → no machines
                        const machineText =
                          proc.inhouse === false
                            ? "—"
                            : proc.all_mc
                              ? "All"
                              : machines.length
                                ? machines
                                    .map((m) => m.machine_label || [m.macno, m.macname].filter(Boolean).join(" — ") || `Machine ${m.machine_id}`)
                                    .join(", ")
                                : "—";
                        return (
                          <tr key={proc.process_id || pIdx} className="border-b border-slate-50 last:border-0">
                            <td className="py-2 pr-2 align-top">
                              <span className="break-words text-[12px] font-bold text-slate-800">
                                {proc.process_name || `Process ${proc.process_id}`}
                              </span>
                            </td>
                            <td className="py-2 pr-2 align-top text-[11px] leading-snug text-slate-600 break-words">
                              {machineText}
                            </td>
                            <td className="py-2 align-top text-[11px] leading-snug text-slate-600 break-words">
                              {rms.length ? rms.map((r) => r.rm_item_desc || r.rm_item_code).join(", ") : "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          </div>
        );
      })}

      {showConnecting ? (
        <div>
          {list.length > 0 && (
            <div className="flex justify-center py-1 text-slate-400">
              <ArrowDown size={16} strokeWidth={2.25} />
            </div>
          )}
          <div className={`rounded-lg border bg-white ${border}`}>
            <button
              type="button"
              className={`flex w-full items-center gap-2 rounded-t-lg border-b px-3 py-2 text-left ${border} ${head} ${
                collapsible ? "cursor-pointer hover:opacity-90" : "cursor-default"
              } ${!isOpen("connecting") && collapsible ? "rounded-b-lg border-b-0" : ""}`}
              onClick={() => toggle("connecting")}
              disabled={!collapsible}
              aria-expanded={isOpen("connecting")}
            >
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${badge}`}>
                {connectingBadge}
              </span>
              <span className="min-w-0 flex-1 truncate text-[11px] font-black uppercase tracking-wide">
                {connectingLabel}
                {collapsible && !isOpen("connecting") ? (
                  <span className="ml-2 font-semibold normal-case tracking-normal text-slate-500">
                    · {connectingName || "—"}
                  </span>
                ) : null}
              </span>
              {collapsible ? (
                isOpen("connecting") ? <ChevronDown size={16} className="shrink-0 opacity-70" /> : <ChevronRight size={16} className="shrink-0 opacity-70" />
              ) : null}
            </button>
            {isOpen("connecting") ? (
              <div className="px-3 py-2.5">
                <p className="text-[12px] font-bold text-slate-800">{connectingName || "—"}</p>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
