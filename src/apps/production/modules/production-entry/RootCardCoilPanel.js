"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { toast } from "react-toastify";
import SmartSelectInput from "@/ui/common/forms/SmartSelectInput";
import { entryService } from "@/apps/production/lib/services/entry";

const coilKey = (c) => String(c?.coil_no_uid || "").trim().toLowerCase();
const heatKey = (c) => String(c?.heat_no || "").trim().toLowerCase() || `__uid:${coilKey(c)}`;
const isConsumed = (c) => c?.locked === true || String(c?.status || "").toLowerCase() === "consumed";

/** One selected coil. Consumed coils stay locked and are never consumed again. */
function coilItem(c, lot) {
  const locked = isConsumed(c);
  return {
    coil_no_uid: String(c.coil_no_uid).trim(),
    qty: Number(c.qty) > 0 ? Number(c.qty) : 0,
    lot,
    consume: locked || c.consume === true,
    locked,
    heat_no: c.heat_no || null,
  };
}

/** Add a picked or scanned coil. Returns null when it cannot be added. */
export function appendCoil(coils, row, nextLot) {
  const uid = String(row?.coil_no_uid || "").trim();
  if (!uid) return null;
  if (coils.some((c) => coilKey(c) === coilKey(row))) {
    toast.info(`${uid} is already added.`);
    return null;
  }
  const qty = Number(row.available_qty ?? row.qty) || Number(row.qty) || 0;
  if (!isConsumed(row) && !(qty > 0)) {
    toast.error(`${uid} has no quantity available.`);
    return null;
  }
  // Coils of the same heat share a lot; a new heat gets the next lot number.
  const same = coils.find((c) => heatKey(c) === heatKey(row) && Number(c.lot) > 0);
  const lot = Number(same?.lot) || Number(row.lot)
    || Math.max(Number(nextLot) || 1, Math.max(0, ...coils.map((c) => Number(c.lot) || 0)) + 1);
  return [...coils, coilItem({ ...row, qty, consume: false }, lot)];
}

/** Converts saved coil lines into an editable list. */
export const savedCoils = (lines = []) => lines.map((c) => coilItem({ ...c, locked: c.consume === true }, c.lot ?? null));

export default function RootCardCoilPanel({ saving, jc, rootId, required, coils, onChange, input, cameraOn, onToggleCamera }) {
  const [scanning, setScanning] = useState(false);
  const nextLot = useRef(1);
  const latest = useRef(coils);
  useEffect(() => { latest.current = coils; }, [coils]);

  const fetchCoils = useCallback(async ({ search = "", limit = 50 } = {}) => {
    if (!jc) return { data: [], total: 0 };
    const res = await entryService.getRootCardCoils({ jc, search, limit: Math.min(80, Number(limit) || 50), exclude_root: rootId });
    if (Number(res?.next_lot) > 0) nextLot.current = Number(res.next_lot);
    const data = (res?.data || []).filter((r) => !latest.current.some((c) => coilKey(c) === coilKey(r)));
    return { data, total: data.length };
  }, [jc, rootId]);

  const add = (row) => {
    const next = appendCoil(latest.current, row, nextLot.current);
    if (!next) return;
    latest.current = next;
    onChange(next);
  };

  const resolve = async (code) => {
    if (!String(code || "").trim() || !jc || saving) return;
    setScanning(true);
    try {
      const res = await entryService.scanRootCardCoil({ code, jc, exclude_root: rootId });
      if (Number(res?.next_lot) > 0) nextLot.current = Number(res.next_lot);
      add(res?.data);
    } catch (err) {
      toast.error(err?.message || "Coil scan failed.");
    } finally {
      setScanning(false);
    }
  };

  const patch = (uid, change) => onChange(coils.map((c) => (c.coil_no_uid === uid ? { ...c, ...change } : c)));

  return (
    <div className="w-full min-w-0 space-y-2">
      <SmartSelectInput
        label="RM Coil"
        required={required}
        disabled={saving || !jc}
        scanning={scanning}
        placeholder={!jc ? "Select job card first" : input.enableDropdown ? "Select or scan coil…" : "Scan or type coil UID…"}
        value={null}
        dataKey="coil_no_uid"
        labelKey="label"
        enableDropdown={input.enableDropdown}
        enableType={input.enableType}
        enableLaser={input.enableLaser}
        enableQr={input.enableQr}
        qrOn={cameraOn}
        onToggleQr={onToggleCamera}
        preserveApiOrder
        fetchService={fetchCoils}
        getByIdService={async (id) => ({ coil_no_uid: id, label: String(id) })}
        getOptionClassName={(row) => (isConsumed(row) ? "bg-emerald-50 text-emerald-800" : "")}
        getOptionBadges={(row) => (isConsumed(row)
          ? [{ label: "Consumed", className: "rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-700" }]
          : [])}
        onSelect={(_id, row) => {
          if (!row?.coil_no_uid) return;
          if (isConsumed(row)) add(row);
          else void resolve(row.coil_no_uid);
        }}
        onEnterCode={(code) => void resolve(code)}
      />
      {coils.map((c) => (
        <div
          key={c.coil_no_uid}
          className={`flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border px-3 py-2 ${
            c.locked ? "border-emerald-200 bg-emerald-50" : "border-slate-200 bg-slate-50/60"
          }`}
        >
          <div className="min-w-[180px] flex-1">
            <p className={`truncate font-mono text-xs font-bold ${c.locked ? "text-emerald-800" : "text-slate-800"}`}>{c.coil_no_uid}</p>
            <p className="mt-0.5 truncate text-[11px] text-slate-500">
              {c.heat_no ? `Heat ${c.heat_no} · ` : ""}Qty {c.qty || "—"}{c.locked ? " · Consumed" : ""}
            </p>
          </div>
          <label className="flex shrink-0 items-center gap-1.5 text-[11px] font-semibold text-slate-500">
            Lot
            <input
              type="number"
              min={1}
              step={1}
              disabled={saving}
              className="h-8 w-16 rounded-md border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 focus:border-indigo-400 focus:outline-none"
              value={c.lot ?? ""}
              onChange={(e) => patch(c.coil_no_uid, { lot: e.target.value === "" ? "" : Math.max(1, Math.floor(Number(e.target.value) || 0)) })}
            />
          </label>
          <label className={`flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] font-semibold ${c.locked ? "text-emerald-700 opacity-70" : "text-slate-600"}`}>
            <input
              type="checkbox"
              disabled={saving || c.locked}
              checked={!c.locked && c.consume}
              onChange={(e) => patch(c.coil_no_uid, { consume: e.target.checked })}
            />
            Consume
          </label>
          <button
            type="button"
            disabled={saving}
            onClick={() => onChange(coils.filter((x) => x.coil_no_uid !== c.coil_no_uid))}
            className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
            aria-label="Remove"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
