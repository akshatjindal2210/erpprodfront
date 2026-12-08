"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import SmartSelectInput from "@/ui/common/forms/SmartSelectInput";
import { entryService } from "@/apps/production/lib/services/entry";
import { useInputSettings } from "@/platform/hooks/input/useInputSettings";

function coilKey(row) {
  return String(row?.coil_no_uid || "").trim().toLowerCase();
}

function heatKey(row) {
  return String(row?.heat_no || "").trim().toLowerCase() || `__uid:${coilKey(row)}`;
}

/** Same heat → same lot (this form, or lot already on the coil from saved PE). New heat → next. */
function nextLotFor(existing, row, nextLotStart) {
  const heat = heatKey(row);
  const same = (existing || []).find((c) => heatKey(c) === heat && Number(c.lot) > 0);
  if (same) return Number(same.lot);
  if (Number(row?.lot) > 0) return Math.floor(Number(row.lot));
  const maxSel = Math.max(0, ...(existing || []).map((c) => Number(c.lot) || 0));
  const start = Number(nextLotStart) > 0 ? Number(nextLotStart) : 1;
  return Math.max(start, maxSel + 1);
}

function CoilChipList({ coils, saving, onChange, onRemove, onClear }) {
  if (!coils?.length) return null;
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-2 py-1">
        <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">
          Selected · {coils.length}
        </p>
        {onClear ? (
          <button
            type="button"
            disabled={saving}
            onClick={onClear}
            className="text-[9px] font-bold uppercase text-rose-500 disabled:opacity-40"
          >
            Clear all
          </button>
        ) : null}
      </div>
      <div className="divide-y divide-slate-100">
        {coils.map((c) => {
          const avail = c.available_qty != null ? Number(c.available_qty) : null;
          return (
            <div key={c.coil_no_uid} className="space-y-1 px-2 py-1.5">
              <div className="flex items-center gap-1.5">
                <p className="min-w-0 flex-1 truncate font-mono text-[11px] font-bold text-indigo-600">
                  {c.coil_no_uid}
                  {c.heat_no ? (
                    <span className="ml-1 font-sans text-[10px] font-semibold text-slate-400">
                      heat {c.heat_no}
                    </span>
                  ) : null}
                </p>
                <span className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                  Lot {c.lot || "—"}
                </span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => onRemove?.(c.coil_no_uid)}
                  className="flex h-6 w-6 shrink-0 items-center justify-center text-[10px] font-bold text-rose-400 hover:text-rose-600 disabled:opacity-40"
                >
                  ✕
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                  Qty
                  <input
                    type="number"
                    min={0}
                    step="any"
                    disabled={saving}
                    className="h-7 w-20 rounded border border-slate-200 px-1.5 text-[11px] font-bold"
                    value={c.qty ?? ""}
                    max={avail != null ? avail : undefined}
                    onChange={(e) =>
                      onChange?.(c.coil_no_uid, {
                        qty: e.target.value === "" ? "" : Number(e.target.value),
                      })
                    }
                  />
                  {avail != null ? (
                    <span className="text-[9px] text-slate-400">/ {avail}</span>
                  ) : null}
                </label>
                <label className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                  <input
                    type="checkbox"
                    disabled={saving}
                    checked={Boolean(c.consume)}
                    onChange={(e) => onChange?.(c.coil_no_uid, { consume: e.target.checked })}
                  />
                  Consume
                </label>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function EntryCoilPickPanel({
  open,
  saving,
  jc,
  docno = null,
  coils = [],
  onCoilsChange,
  cameraOn,
  onToggleCamera,
  onScanSuccess,
  onScanError,
  onRegisterScanHandler,
}) {
  const input = useInputSettings({ enabled: open });
  const [scanning, setScanning] = useState(false);
  const nextLotRef = useRef(1);

  const setNextLot = (n) => {
    if (Number(n) > 0) nextLotRef.current = Number(n);
  };

  useEffect(() => {
    if (!open || !jc) return;
    let alive = true;
    entryService
      .getCoilOptions({ jc, limit: 1, exclude_docno: docno })
      .then((res) => {
        if (alive) setNextLot(res?.next_lot);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open, jc, docno]);

  const patchCoil = useCallback(
    (uid, patch) => {
      const key = String(uid || "").trim().toLowerCase();
      onCoilsChange?.((coils || []).map((c) => (coilKey(c) === key ? { ...c, ...patch } : c)));
    },
    [coils, onCoilsChange]
  );

  const addCoil = useCallback(
    (row) => {
      const uid = String(row?.coil_no_uid || "").trim();
      if (!uid) return false;
      if ((coils || []).some((c) => coilKey(c) === uid.toLowerCase())) {
        toast.info(`${uid} already added.`);
        return false;
      }
      const avail = Number(row.available_qty ?? row.qty);
      onCoilsChange?.([
        ...(coils || []),
        {
          coil_no_uid: uid,
          qty: Number.isFinite(avail) && avail > 0 ? avail : "",
          available_qty: Number.isFinite(avail) ? avail : null,
          lot: nextLotFor(coils, row, nextLotRef.current),
          consume: false,
          heat_no: row.heat_no || null,
          label: row.label || uid,
        },
      ]);
      return true;
    },
    [coils, onCoilsChange]
  );

  const removeCoil = useCallback(
    (uid) => {
      const key = String(uid || "").trim().toLowerCase();
      onCoilsChange?.((coils || []).filter((c) => coilKey(c) !== key));
    },
    [coils, onCoilsChange]
  );

  const fetchCoils = useCallback(
    async ({ search = "" } = {}) => {
      if (!jc) return { data: [], total: 0 };
      const res = await entryService.getCoilOptions({
        jc,
        search,
        limit: 80,
        exclude_docno: docno,
      });
      setNextLot(res?.next_lot);
      const taken = new Set((coils || []).map(coilKey));
      const data = (Array.isArray(res?.data) ? res.data : []).filter((r) => !taken.has(coilKey(r)));
      return { data, total: data.length };
    },
    [jc, docno, coils]
  );

  const reportCoilError = useCallback(
    (msg) => {
      const text = String(msg || "").trim() || "Coil scan failed.";
      if (onScanError) onScanError(text);
      else toast.error(text, { autoClose: 5000, position: "top-center" });
    },
    [onScanError]
  );

  const resolveCoil = useCallback(
    async (code) => {
      const raw = String(code || "").trim();
      if (!raw || !jc || saving) return;
      setScanning(true);
      try {
        const res = await entryService.scanCoil({ code: raw, jc, exclude_docno: docno });
        if (res?.success === false) {
          reportCoilError(res?.message || "Coil scan failed.");
          return;
        }
        setNextLot(res?.next_lot);
        const row = res?.data;
        if (!row?.coil_no_uid) {
          reportCoilError("Coil not found.");
          return;
        }
        if (addCoil(row)) onScanSuccess?.(row.coil_no_uid, row.label || row.coil_no_uid);
      } catch (err) {
        reportCoilError(err?.message || err?.payload?.message || "Coil scan failed.");
      } finally {
        setScanning(false);
      }
    },
    [jc, docno, saving, addCoil, onScanSuccess, reportCoilError]
  );

  useEffect(() => {
    onRegisterScanHandler?.(resolveCoil);
    return () => onRegisterScanHandler?.(null);
  }, [resolveCoil, onRegisterScanHandler]);

  if (!jc) return null;

  return (
    <div className="w-full min-w-0 space-y-1.5" data-field="coil">
      <SmartSelectInput
        label="RM Coil"
        disabled={saving}
        scanning={scanning}
        placeholder={input.enableDropdown ? "Select or scan coil…" : "Scan or type coil UID…"}
        value={null}
        dataKey="coil_no_uid"
        labelKey="label"
        enableDropdown={input.enableDropdown}
        enableType={input.enableType}
        enableLaser={input.enableLaser}
        enableQr={input.enableQr}
        laserActive={open && input.enableLaser}
        qrOn={cameraOn}
        onToggleQr={onToggleCamera}
        preserveApiOrder
        fetchService={fetchCoils}
        getByIdService={async (id) => ({ coil_no_uid: id, label: String(id) })}
        onSelect={(_id, row) => {
          if (row?.coil_no_uid) void resolveCoil(row.coil_no_uid);
        }}
        onEnterCode={(code) => void resolveCoil(code)}
      />
      <CoilChipList
        coils={coils}
        saving={saving}
        onChange={patchCoil}
        onRemove={removeCoil}
        onClear={coils?.length ? () => onCoilsChange?.([]) : undefined}
      />
    </div>
  );
}
