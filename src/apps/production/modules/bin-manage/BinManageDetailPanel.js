"use client";

import { useMemo } from "react";
import {
  binManageTransferModeLabel,
  binManageTypeLabel,
  binManageTypeTone,
} from "@/apps/production/lib/helpers/binManageHelper";
import { stageMeta } from "@/apps/engineering/modules/process-master/processStages";

function dash(v) {
  if (v == null || v === "") return "—";
  return String(v);
}

/** Flatten register / live row → one row per bin (IMS list style). */
export function buildBinRows(d, { kind = "register" } = {}) {
  if (!d) return [];
  const data = d?.data && typeof d.data === "object" ? d.data : {};
  const lines = Array.isArray(data.lines) ? data.lines : [];
  const type = String(d?.type || "").toLowerCase();
  const setup = data.setup === true;
  const isLive = kind === "pending" || kind === "bins";

  if (isLive) {
    return [
      {
        key: "live",
        bin: d.code || null,
        from: null,
        to: null,
        location: d.location_no || null,
        qty: d.qty != null ? Number(d.qty) : null,
      },
    ];
  }

  if (lines.length > 0) {
    return lines.map((L, idx) => {
      const isTransfer = type === "transfer" || (L.start_code && L.end_code && !L.location_no);
      const isLocation = type === "location" || Boolean(L.location_no);
      const bin =
        isLocation || type === "assign" || type === "relieve"
          ? L.code || L.end_code || L.start_code || null
          : L.end_code || L.code || L.start_code || null;
      const qty =
        setup && !(Number(L.qty) > 0)
          ? "Setup"
          : L.qty != null && L.qty !== ""
            ? Number(L.qty)
            : null;
      return {
        key: `${L.end_bin || ""}-${L.start_bin || ""}-${L.lid || ""}-${idx}`,
        bin: isTransfer ? null : bin,
        from: isTransfer ? L.start_code || null : null,
        to: isTransfer ? L.end_code || null : null,
        location: L.location_no || null,
        qty,
      };
    });
  }

  const role = String(data.bin_role || "").trim().toLowerCase() || null;
  const code = data.code || data.end_code || data.start_code || null;
  const startCode = data.start_code || null;
  const endCode = data.end_code || data.code || null;
  const qty =
    setup && !(Number(d.qty) > 0) ? "Setup" : d.qty != null && d.qty !== "" ? Number(d.qty) : null;
  const loc = d.location_no || data.location_no || null;

  if (type === "transfer" && (startCode || endCode)) {
    return [{ key: "head", bin: null, from: startCode, to: endCode, location: loc, qty }];
  }
  if (type === "location") {
    return [{ key: "head", bin: code || endCode, from: null, to: null, location: loc, qty }];
  }
  const bin =
    role === "end"
      ? startCode || code
      : endCode ||
        code ||
        (d.end_bin != null ? String(d.end_bin) : null) ||
        (d.start_bin != null ? String(d.start_bin) : null);
  return [{ key: "head", bin, from: null, to: null, location: loc, qty }];
}

/**
 * Shared IMS body for View (and read-only inside Add/Edit drawer shell).
 * hideRemark: when Edit provides its own remark field below.
 */
export default function BinManageDetailPanel({ row, kind = "register", hideRemark = false }) {
  const d = row;
  const data = d?.data && typeof d.data === "object" ? d.data : {};
  const type = String(d?.type || "").toLowerCase();
  const stage = Number(data.stage) > 0 ? Number(data.stage) : null;
  const setup = data.setup === true;
  const isLive = kind === "pending" || kind === "bins";
  const isTransfer = type === "transfer";

  const binRows = useMemo(() => buildBinRows(d, { kind }), [d, kind]);

  if (!d) {
    return <p className="text-sm text-slate-400 py-8 text-center">No row selected.</p>;
  }

  return (
    <div className="space-y-3 pb-1">
      <div className="flex flex-wrap items-center gap-1.5">
        {!isLive ? (
          <span className={`px-2 py-0.5 text-[10px] font-black uppercase border ${binManageTypeTone(type)}`}>
            {binManageTypeLabel(type)}
          </span>
        ) : null}
        {setup ? (
          <span className="px-2 py-0.5 text-[9px] font-black uppercase border bg-amber-50 text-amber-800 border-amber-200">
            Setup
          </span>
        ) : null}
        {stage != null ? (
          <span className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${stageMeta(stage).tone}`}>
            {stageMeta(stage).label}
          </span>
        ) : null}
        {type === "transfer" && d.mode ? (
          <span className="px-2 py-0.5 text-[10px] font-bold uppercase border border-slate-200 bg-white text-slate-700">
            {binManageTransferModeLabel(d.mode)}
          </span>
        ) : null}
        {d.pjobcardno ? (
          <span className="px-2 py-0.5 text-[10px] font-mono font-bold border border-slate-200 bg-white text-slate-800">
            {d.pjobcardno}
          </span>
        ) : null}
        {data.machine != null ? (
          <span className="px-2 py-0.5 text-[10px] font-bold border border-slate-200 bg-white text-slate-600">
            Machine {data.machine}
          </span>
        ) : null}
        {data.docno != null ? (
          <span className="px-2 py-0.5 text-[10px] font-bold border border-slate-200 bg-white text-slate-600">
            Entry #{data.docno}
          </span>
        ) : null}
        {isLive ? (
          <span className="px-2 py-0.5 text-[10px] font-bold uppercase border border-slate-200 bg-white text-slate-600">
            {d.pending ? "Awaiting qty" : d.occupied ? "Occupied" : "Vacant"}
          </span>
        ) : null}
      </div>

      <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              {isTransfer ? (
                <>
                  <th className="px-3 py-2">From</th>
                  <th className="px-3 py-2">To</th>
                </>
              ) : (
                <th className="px-3 py-2">Bin</th>
              )}
              <th className="px-3 py-2">Location</th>
              <th className="px-3 py-2 text-right">Qty</th>
            </tr>
          </thead>
          <tbody>
            {binRows.map((r) => (
              <tr key={r.key} className="border-b border-slate-100 last:border-0">
                {isTransfer ? (
                  <>
                    <td className="px-3 py-2.5 font-mono text-[11px] font-bold text-slate-800">{dash(r.from)}</td>
                    <td className="px-3 py-2.5 font-mono text-[11px] font-bold text-slate-800">{dash(r.to)}</td>
                  </>
                ) : (
                  <td className="px-3 py-2.5 font-mono text-[11px] font-bold text-slate-800">{dash(r.bin)}</td>
                )}
                <td className="px-3 py-2.5 font-mono text-[11px] font-bold text-slate-700">{dash(r.location)}</td>
                <td className="px-3 py-2.5 text-right text-[11px] font-bold tabular-nums text-slate-800">
                  {r.qty == null || r.qty === "" ? "—" : r.qty}
                </td>
              </tr>
            ))}
            {!binRows.length ? (
              <tr>
                <td colSpan={isTransfer ? 4 : 3} className="px-3 py-6 text-center text-sm text-slate-400">
                  No bins
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {!hideRemark ? (
        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 space-y-2">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Remark</p>
            <p className="text-sm text-slate-700 whitespace-pre-wrap break-words mt-0.5">{d.remark || "—"}</p>
          </div>
          {!isLive ? (
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 text-[10px] text-slate-500">
              <div>
                <p className="font-bold uppercase text-slate-400">Created</p>
                <p className="text-slate-700">{d.created_by || "—"}</p>
                <p>{d.created_at ? String(d.created_at).replace("T", " ").slice(0, 19) : "—"}</p>
              </div>
              <div>
                <p className="font-bold uppercase text-slate-400">Updated</p>
                <p className="text-slate-700">{d.updated_by || "—"}</p>
                <p>{d.updated_at ? String(d.updated_at).replace("T", " ").slice(0, 19) : "—"}</p>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
