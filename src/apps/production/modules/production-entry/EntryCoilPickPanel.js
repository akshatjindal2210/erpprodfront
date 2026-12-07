"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import SmartSelectInput from "@/ui/common/forms/SmartSelectInput";
import { entryService } from "@/apps/production/lib/services/entry";
import { useInputSettings } from "@/platform/hooks/input/useInputSettings";

function coilKey(row) {
  return String(row?.coil_no_uid || "").trim().toLowerCase();
}

function CoilChipList({ coils, saving, onRemove, onClear }) {
  if (!coils?.length) return null;
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-2 py-1">
        <p className="min-w-0 truncate text-[9px] font-bold uppercase tracking-wide text-slate-400">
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
        {coils.map((c) => (
          <div key={c.coil_no_uid} className="flex items-center gap-1.5 px-2 py-1.5 hover:bg-slate-50/80">
            <p
              className={`min-w-0 flex-1 truncate font-mono text-[11px] font-bold ${
                c.pe_status === "consumed" ? "text-amber-800" : "text-indigo-600"
              }`}
            >
              {c.label || c.coil_no_uid}
            </p>
            {onRemove ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => onRemove(c.coil_no_uid)}
                className="flex h-6 w-6 shrink-0 items-center justify-center text-[10px] font-bold text-rose-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                title="Remove"
              >
                ✕
              </button>
            ) : null}
          </div>
        ))}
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

  const addCoil = useCallback(
    (row) => {
      const uid = String(row?.coil_no_uid || "").trim();
      if (!uid) return false;
      const key = uid.toLowerCase();
      const taken = new Set((coils || []).map(coilKey));
      if (taken.has(key)) {
        toast.info(`${uid} already added.`);
        return false;
      }
      const next = [...(coils || []), row];
      onCoilsChange?.(next);
      return true;
    },
    [coils, onCoilsChange]
  );

  const removeCoil = useCallback(
    (uid) => {
      const key = String(uid || "").trim().toLowerCase();
      if (!key) return;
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
        pe_status: "pending",
        exclude_docno: docno,
      });
      const raw = Array.isArray(res?.data) ? res.data : [];
      const taken = new Set((coils || []).map(coilKey));
      const data = raw.filter((r) => !taken.has(coilKey(r)));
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
      if (!String(jc || "").trim()) {
        reportCoilError("Select job card first.");
        return;
      }
      setScanning(true);
      try {
        const res = await entryService.scanCoil({ code: raw, jc, exclude_docno: docno });
        if (res?.success === false) {
          reportCoilError(res?.message || "Coil scan failed.");
          return;
        }
        const row = res?.data;
        if (!row?.coil_no_uid) {
          reportCoilError("Coil not found or not available for this job card.");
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
        onSelect={(_id, row) => {
          if (row?.coil_no_uid) void resolveCoil(row.coil_no_uid);
        }}
        onEnterCode={(code) => void resolveCoil(code)}
      />
      <CoilChipList
        coils={coils}
        saving={saving}
        onRemove={removeCoil}
        onClear={coils?.length ? () => onCoilsChange?.([]) : undefined}
      />
    </div>
  );
}