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

function isConsumedCoil(row) {
  return String(row?.status || "").toLowerCase() === "consumed" || row?.consumeLocked === true;
}

/** Same heat → same lot. Heat change / new heat → max lot + 1. */
function nextLotFor(existing, row, nextLotStart) {
  const heat = heatKey(row);
  const same = (existing || []).find((c) => heatKey(c) === heat && Number(c.lot) > 0);
  if (same) return Number(same.lot);
  if (Number(row?.lot) > 0) return Math.floor(Number(row.lot));
  const maxSel = Math.max(0, ...(existing || []).map((c) => Number(c.lot) || 0));
  const start = Number(nextLotStart) > 0 ? Number(nextLotStart) : 1;
  return Math.max(start, maxSel + 1);
}

function fullQty(row) {
  const n = Number(row?.available_qty ?? row?.qty);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function CoilChipList({ coils, saving, onChange, onRemove }) {
  if (!coils?.length) return null;
  return (
    <div className="space-y-1">
      {coils.map((c) => {
        // Green / consumed → locked (checkbox visible, unchecked, disabled).
        const locked = isConsumedCoil(c);
        return (
          <div
            key={c.coil_no_uid}
            className={`flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-md border px-2 py-1.5 ${
              locked ? "border-emerald-300 bg-emerald-50" : "border-slate-200 bg-white"
            }`}
          >
            <p className="min-w-0 flex-1 truncate text-[11px] font-semibold text-slate-700">
              <span className={`font-mono ${locked ? "text-emerald-800" : ""}`}>
                {c.coil_no_uid}
              </span>
              {c.heat_no ? <span className="font-normal text-slate-500"> | {c.heat_no}</span> : null}
              <span className="font-normal text-slate-500">
                {" "}
                | qty : {fullQty(c) ?? "—"}
              </span>
            </p>
            <input
              type="number"
              min={1}
              step={1}
              disabled={saving}
              className="h-7 w-14 shrink-0 rounded border border-slate-200 px-1.5 text-[11px] font-semibold"
              value={c.lot ?? ""}
              placeholder="Lot"
              title="Lot"
              onChange={(e) => {
                const raw = e.target.value;
                onChange?.(c.coil_no_uid, {
                  lot: raw === "" ? "" : Math.max(1, Math.floor(Number(raw) || 0)),
                });
              }}
            />
            <label className={`flex shrink-0 items-center gap-1 text-[11px] ${locked ? "text-emerald-700 opacity-70" : "text-slate-600"}`}>
              <input
                type="checkbox"
                disabled={saving || locked}
                checked={locked ? false : Boolean(c.consume)}
                onChange={(e) => onChange?.(c.coil_no_uid, { consume: e.target.checked })}
              />
              Consume
            </label>
            <button
              type="button"
              disabled={saving}
              onClick={() => onRemove?.(c.coil_no_uid)}
              className="shrink-0 text-[12px] text-rose-400 hover:text-rose-600 disabled:opacity-40"
              aria-label="Remove"
            >
              ✕
            </button>
          </div>
        );
      })}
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
  const coilsRef = useRef(coils);
  coilsRef.current = coils;

  useEffect(() => {
    if (!open || !jc) return;
    let alive = true;
    entryService
      .getCoilOptions({ jc, limit: 1, exclude_docno: docno })
      .then((res) => {
        if (alive && Number(res?.next_lot) > 0) nextLotRef.current = Number(res.next_lot);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open, jc, docno]);

  const patchCoil = useCallback(
    (uid, patch) => {
      const key = String(uid || "").trim().toLowerCase();
      onCoilsChange?.(
        (coils || []).map((c) => {
          if (coilKey(c) !== key) return c;
          if (isConsumedCoil(c) && "consume" in patch) {
            const { consume: _c, ...rest } = patch;
            return { ...c, ...rest };
          }
          return { ...c, ...patch };
        })
      );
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
      const consumed = isConsumedCoil(row);
      const qty = fullQty(row) ?? (Number(row?.qty) > 0 ? Number(row.qty) : 0);
      // Pending must have qty. Consumed → select OK; no re-consume (locked + IPR skip).
      if (!consumed && !(qty > 0)) {
        toast.error(`${uid} has no qty.`);
        return false;
      }
      onCoilsChange?.([
        ...(coils || []),
        {
          coil_no_uid: uid,
          qty,
          available_qty: qty,
          lot: nextLotFor(coils, row, nextLotRef.current),
          // Consumed keeps flag for soft-hold skip; UI still shows unchecked when locked.
          consume: consumed,
          consumeLocked: consumed,
          status: consumed ? "consumed" : "pending",
          heat_no: row.heat_no || null,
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
    async ({ search = "", limit = 50 } = {}) => {
      if (!jc) return { data: [], total: 0 };
      const res = await entryService.getCoilOptions({
        jc,
        search,
        limit: Math.min(80, Math.max(1, Number(limit) || 50)),
        exclude_docno: docno,
      });
      if (Number(res?.next_lot) > 0) nextLotRef.current = Number(res.next_lot);
      const taken = new Set((coilsRef.current || []).map(coilKey));
      const data = (Array.isArray(res?.data) ? res.data : []).filter((r) => !taken.has(coilKey(r)));
      return { data, total: data.length };
    },
    [jc, docno]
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
        if (Number(res?.next_lot) > 0) nextLotRef.current = Number(res.next_lot);
        const row = res?.data;
        if (!row?.coil_no_uid) {
          reportCoilError("Coil not found.");
          return;
        }
        if (addCoil(row)) {
          onScanSuccess?.(row.coil_no_uid, row.label || row.coil_no_uid);
        }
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
        getOptionClassName={(row) =>
          isConsumedCoil(row) ? "bg-emerald-50 text-emerald-800" : ""
        }
        getOptionBadges={(row) =>
          isConsumedCoil(row)
            ? [
                {
                  label: "Consumed",
                  className:
                    "rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-700",
                },
              ]
            : []
        }
        onSelect={(_id, row) => {
          if (!row?.coil_no_uid) return;
          // Consumed: select into form (green, consume locked). Pending: scan/resolve as usual.
          if (isConsumedCoil(row)) {
            addCoil(row);
            return;
          }
          void resolveCoil(row.coil_no_uid);
        }}
        onEnterCode={(code) => void resolveCoil(code)}
      />
      <CoilChipList coils={coils} saving={saving} onChange={patchCoil} onRemove={removeCoil} />
    </div>
  );
}
