"use client";

import { binLiveEntryTypeLabel, binManageTypeLabel, binManageTypeTone } from "@/apps/production/lib/helpers/binManageHelper";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import { FormLabel, OK_INPUT } from "@/ui/common/Constants";

function hasVal(v) {
  return v != null && String(v).trim() !== "";
}

function qtyText(v) {
  return hasVal(v) ? (Number(v) || 0).toLocaleString() : "—";
}

function kgText(v) {
  return Number(v) > 0 ? `${Number(v)} kg` : "—";
}

/**
 * Register (prod_bin_transaction) / live bin detail — used by View drawer and Edit drawer.
 * hideRemark: Edit renders its own remark textarea below.
 */
export default function BinManageDetailPanel({ row, kind = "register", hideRemark = false }) {
  const d = row;
  if (!d) {
    return <p className="text-sm text-slate-400 py-8 text-center">No row selected.</p>;
  }

  const data = d?.data && typeof d.data === "object" ? d.data : {};
  const isLive = kind === "pending" || kind === "bins";

  /* ---------- Root Card / bin details — compact disabled fields used by IMS views ---------- */
  if (isLive) {
    const status = d.rootstatus || (d.occupied ? "Occupied" : "Vacant");
    const fields = [
      ["Root Card", d.rootcode],
      ["Bin", d.code],
      ["Job Card", d.pjobcardno],
      ["Item Code", d.item_code],
      ["Machine", d.machine_name],
      ["MRN UID", d.rm_code],
      ["Lot", d.lot],
      ["Status", status],
      ["Qty", qtyText(d.qty)],
      ["Qty (kg)", kgText(d.kg)],
      ["Location", d.location_no],
      ["Run Process", d.run_proc_name || d.run_proc],
      ["Next Process", d.next_proc_name || d.next_proc],
      ["Entry Type", d.entrytype ? binLiveEntryTypeLabel(d.entrytype) : null],
      ["Ref", d.ref],
    ];
    return (
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pb-2">
        {fields.map(([label, value]) => (
          <div key={label} className={`min-w-0 space-y-1 ${label === "Root Card" ? "sm:col-span-2" : ""}`}>
            <FormLabel>{label}</FormLabel>
            <input
              type="text"
              aria-label={label}
              readOnly
              disabled
              value={hasVal(value) ? String(value) : "—"}
              title={hasVal(value) ? String(value) : undefined}
              className={`${OK_INPUT} truncate disabled:bg-slate-50 disabled:text-slate-700 disabled:cursor-default`}
            />
          </div>
        ))}
      </div>
    );
  }

  /* ---------- Register row (prod_bin_transaction) — IMS Manage Tray "Linked" list style ---------- */
  const type = String(d?.type || "").toLowerCase();
  const inCode = data.start_code || d.inbin || null;
  const outCode = data.end_code || d.outbin || null;
  const locationNo = d.location_no || data.location_no || null;
  const kg = Number(d.kg) > 0 ? Number(d.kg) : null;
  const lines = Array.isArray(data.lines) && data.lines.length > 1 ? data.lines : null;

  return (
    <div className="flex flex-col gap-3">
      {!hideRemark ? (
        <FormTextarea label="Remark (optional)" rows={2} value={d.remark || ""} readOnly disabled placeholder="—" />
      ) : null}
      <div className="flex flex-col border border-slate-200 rounded-xl overflow-hidden bg-white">
        <div className="shrink-0 flex items-center justify-between px-3 py-2 border-b border-slate-100 bg-slate-50">
          <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wide">Linked ({lines ? lines.length : 1})</p>
          <span className={`px-1.5 py-0.5 text-[9px] font-black uppercase border ${binManageTypeTone(type)}`}>
            {binManageTypeLabel(type)}
          </span>
        </div>
        <div className="px-2 py-1.5 space-y-1">
          {(lines || [{ start_code: inCode, end_code: outCode, qty: d.qty }]).map((L, idx) => {
            const from = L.start_code || inCode;
            const to = L.end_code || outCode;
            return (
              <div key={idx} className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-lg bg-slate-50 border border-slate-100">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="text-[9px] font-semibold text-slate-400 shrink-0">{idx + 1}.</span>
                  {d.pjobcardno ? (
                    <span className="text-[9px] font-bold text-violet-600 shrink-0">{d.pjobcardno}</span>
                  ) : null}
                  {from && to && String(from) !== String(to) ? (
                    <>
                      <span className="font-mono text-[11px] font-semibold text-slate-800 truncate">{from}</span>
                      <span className="text-slate-300 shrink-0">→</span>
                      <span className="font-mono text-[11px] font-semibold text-sky-700 truncate">{to}</span>
                    </>
                  ) : (
                    <span className="font-mono text-[11px] font-semibold text-slate-800 truncate">{to || from || "—"}</span>
                  )}
                  {type === "location" && hasVal(locationNo) ? (
                    <>
                      <span className="text-slate-300 shrink-0">→</span>
                      <span className="font-mono text-[11px] font-semibold text-amber-700 truncate">{locationNo}</span>
                    </>
                  ) : null}
                </div>
                <div className="flex items-center gap-2 shrink-0 text-[10px] tabular-nums">
                  {hasVal(L.qty) ? (
                    <span className="text-slate-600">
                      Qty <span className="font-semibold text-slate-800">{qtyText(L.qty)}</span>
                    </span>
                  ) : null}
                  {!lines && kg != null ? <span className="font-semibold text-indigo-600">{kg} kg</span> : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
