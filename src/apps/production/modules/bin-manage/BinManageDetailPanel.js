"use client";

import { binLiveEntryTypeLabel, binLiveRefClass, binManageTypeLabel, binManageTypeTone } from "@/apps/production/lib/helpers/binManageHelper";
import FormTextarea from "@/ui/common/forms/FormTextarea";

function hasVal(v) {
  return v != null && String(v).trim() !== "";
}

function qtyText(v) {
  return hasVal(v) ? (Number(v) || 0).toLocaleString() : "—";
}

function kgText(v) {
  return Number(v) > 0 ? `${Number(v)} kg` : "—";
}

/** One label / value cell in the field grid. */
function Field({ label, value, mono = false, tone = "text-slate-800" }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</p>
      <p className={`text-sm font-semibold truncate mt-0.5 ${mono ? "font-mono" : ""} ${tone}`} title={hasVal(value) ? String(value) : undefined}>
        {hasVal(value) ? value : "—"}
      </p>
    </div>
  );
}

const CARD = "rounded-xl border border-slate-200 bg-white px-4 py-3";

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

  /* ---------- Live bin (Pending / Report → By Bin) ---------- */
  if (isLive) {
    const status = d.pending ? "Awaiting qty" : d.occupied ? "Occupied" : "Vacant";
    const statusTone =
      d.pending || d.occupied
        ? "bg-amber-50 text-amber-800 border-amber-200"
        : "bg-emerald-50 text-emerald-700 border-emerald-100";
    return (
      <div className="space-y-3 pb-1">
        <div className={`${CARD} flex items-center justify-between gap-3`}>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Bin</p>
            <p className="font-mono text-xl font-black text-slate-900 truncate">{d.code || "—"}</p>
          </div>
          <span className={`shrink-0 px-2 py-0.5 text-[10px] font-black uppercase border ${statusTone}`}>{status}</span>
        </div>

        <div className={`${CARD} grid grid-cols-2 gap-x-4 gap-y-3`}>
          <Field label="Job Card" value={d.pjobcardno} mono />
          <Field label="Item Code" value={d.item_code} mono />
          <Field label="Qty" value={qtyText(d.qty)} tone="text-emerald-700" />
          <Field label="Qty (kg)" value={kgText(d.kg)} tone="text-indigo-600" />
          <Field label="Entry Type" value={d.entrytype ? binLiveEntryTypeLabel(d.entrytype) : null} />
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Ref</p>
            <p className={`text-sm truncate mt-0.5 ${binLiveRefClass(d.entrytype)}`}>{d.ref || "—"}</p>
          </div>
          <Field label="Location" value={d.location_no} mono />
          <Field label="Run / Next Process" value={[d.run_proc_name || d.run_proc, d.next_proc_name || d.next_proc].filter(hasVal).join(" → ") || null} />
        </div>
      </div>
    );
  }

  /* ---------- Register row (prod_bin_transaction) — IMS Manage Tray "Linked" list style ---------- */
  const type = String(d?.type || "").toLowerCase();
  const inCode = data.start_code || d.inbin || null;
  const outCode = data.end_code || d.outbin || null;
  const locationNo = d.location_no || data.location_no || null;
  const kg = Number(d.kg) > 0 ? Number(d.kg) : null;

  return (
    <div className="flex flex-col gap-3">
      {!hideRemark ? (
        <FormTextarea label="Remark (optional)" rows={2} value={d.remark || ""} readOnly disabled placeholder="—" />
      ) : null}
      <div className="flex flex-col border border-slate-200 rounded-xl overflow-hidden bg-white">
        <div className="shrink-0 flex items-center justify-between px-3 py-2 border-b border-slate-100 bg-slate-50">
          <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wide">Linked (1)</p>
          <span className={`px-1.5 py-0.5 text-[9px] font-black uppercase border ${binManageTypeTone(type)}`}>
            {binManageTypeLabel(type)}
          </span>
        </div>
        <div className="px-2 py-1.5">
          <div className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-lg bg-slate-50 border border-slate-100">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span className="text-[9px] font-semibold text-slate-400 shrink-0">1.</span>
              {d.pjobcardno ? (
                <span className="text-[9px] font-bold text-violet-600 shrink-0">{d.pjobcardno}</span>
              ) : null}
              {inCode && outCode && String(inCode) !== String(outCode) ? (
                <>
                  <span className="font-mono text-[11px] font-semibold text-slate-800 truncate">{inCode}</span>
                  <span className="text-slate-300 shrink-0">→</span>
                  <span className="font-mono text-[11px] font-semibold text-sky-700 truncate">{outCode}</span>
                </>
              ) : (
                <span className="font-mono text-[11px] font-semibold text-slate-800 truncate">{outCode || inCode || "—"}</span>
              )}
              {type === "location" && hasVal(locationNo) ? (
                <>
                  <span className="text-slate-300 shrink-0">→</span>
                  <span className="font-mono text-[11px] font-semibold text-amber-700 truncate">{locationNo}</span>
                </>
              ) : null}
            </div>
            <div className="flex items-center gap-2 shrink-0 text-[10px] tabular-nums">
              {hasVal(d.qty) ? (
                <span className="text-slate-600">
                  Qty <span className="font-semibold text-slate-800">{qtyText(d.qty)}</span>
                </span>
              ) : null}
              {kg != null ? <span className="font-semibold text-indigo-600">{kg} kg</span> : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
