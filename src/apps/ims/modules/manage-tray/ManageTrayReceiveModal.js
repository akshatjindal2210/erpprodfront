"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CameraOff, Inbox, Layers, Loader2, Package, QrCode, ScanLine, Trash2 } from "lucide-react";
import Snackbar from "@/ui/primitives/Snackbar";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import LaserScanField from "@/ui/common/scan/LaserScanField";
import ScanEnterInput from "@/ui/common/scan/ScanEnterInput";
import QrScannerOverlay from "@/ui/common/scan/QrScannerOverlay";
import { manageTrayService } from "@/apps/ims/lib/services/manageTray";
import { parseTrayScanForApi } from "@/apps/ims/lib/helpers/trayHelper";
import { useDeviceScanSettings } from "@/platform/hooks/scan/useDeviceScanSettings";
import { useHtml5QrScanner } from "@/platform/hooks/scan/useHtml5QrScanner";
import { isLaserScanEnabled } from "@/platform/utils/device/deviceScanSettings";
import { playScanSuccessBeep, prepareQrScanSession } from "@/platform/utils/global/scanFeedback";
import { SCAN_SNACK_MSG, useScanSnackbarActions } from "@/platform/utils/global";

const SCANNER_ID = "manage-tray-receive-scanner";
const INITIAL_SNACK = { open: false, variant: "info", title: "", message: "", duration: 4000 };

function poolBadgeClass(label) {
  const s = String(label || "").toUpperCase();
  if (s === "CUSTOMER END") return "bg-indigo-50 text-indigo-700 border-indigo-100";
  return "bg-slate-50 text-slate-600 border-slate-200";
}

export default function ManageTrayReceiveModal({ open, onClose, onSuccess, embedded = false, onBind }) {
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rows, setRows] = useState([]);
  const [remark, setRemark] = useState("");
  const [cameraOn, setCameraOn] = useState(false);
  const [snackbar, setSnackbar] = useState(INITIAL_SNACK);

  const inputRef = useRef(null);
  const busyRef = useRef(false);
  const scanRef = useRef(async () => {});
  const prevOpen = useRef(false);
  const toastRef = useRef({});

  const closeSnackbar = useCallback(() => setSnackbar((s) => ({ ...s, open: false })), []);
  const { showScanToast, showScanSuccess } = useScanSnackbarActions(setSnackbar, toastRef);
  const { laserScan, keyboardType, showPhoneQr } = useDeviceScanSettings();
  const showLaser = laserScan || isLaserScanEnabled();

  const reset = useCallback(() => {
    setRows([]);
    setRemark("");
  }, []);

  const removeLast = useCallback(() => {
    setRows((p) => (p.length ? p.slice(1) : p));
  }, []);

  useEffect(() => {
    if (open && !prevOpen.current) {
      reset();
      setCameraOn(false);
      busyRef.current = false;
      setSnackbar(INITIAL_SNACK);
    }
    if (!open) setCameraOn(false);
    prevOpen.current = open;
  }, [open, reset]);

  const processScan = useCallback(
    async (rawInput) => {
      const { normalizedRaw, lookupKey: trayKey, valid } = parseTrayScanForApi(rawInput);
      if (!valid || busyRef.current || saving) return;
      busyRef.current = true;
      setScanning(true);
      try {
        const res = await manageTrayService.previewReceive(normalizedRaw);
        if (res?.success === false) throw new Error(res?.message || "Scan failed.");
        const data = res?.data;
        if (!data?.tray_code) throw new Error("Tray not found.");
        const codeKey = String(data.tray_code).trim().toUpperCase();
        if (rows.some((r) => String(r.tray_code).trim().toUpperCase() === codeKey)) {
          showScanToast("error", "dup-tray", "Tray already in list.", 1800);
          return;
        }
        setRows((prev) => [
          {
            clientId: `${Date.now()}-${prev.length}`,
            tray_code: data.tray_code,
            tray_type: data.tray_type,
            packing_number: data.packing_number,
            box_count: data.box_count,
            pool_label: data.pool_label,
            box_no_uid: data.box_no_uid,
          },
          ...prev,
        ]);
        showScanSuccess(`mt-receive-${data.tray_code}`, data.tray_code, 1600);
        void playScanSuccessBeep();
      } catch (err) {
        showScanToast("error", `mt-receive-${trayKey}`, err?.message || "Scan failed.", 2200);
      } finally {
        setScanning(false);
        busyRef.current = false;
      }
    },
    [saving, rows, showScanSuccess, showScanToast]
  );

  useEffect(() => {
    scanRef.current = processScan;
  }, [processScan]);

  const { torchSupported, torchOn, toggleTorch } = useHtml5QrScanner({
    active: cameraOn,
    elementId: SCANNER_ID,
    onDecoded: (raw) => {
      setCameraOn(false);
      void scanRef.current(raw);
    },
    fps: 15,
    qrbox: { width: 250, height: 250 },
    onCameraFailed: () => {
      showScanToast("error", "camera", SCAN_SNACK_MSG.CAMERA, 4000);
      setCameraOn(false);
    },
  });

  const handleSave = useCallback(async () => {
    if (!rows.length) {
      showScanToast("info", "need-tray", "Scan at least one tray.", 2200);
      return;
    }
    const note = remark.trim();
    setSaving(true);
    const queue = [...rows].reverse();
    const ok = new Set();
    try {
      for (const row of queue) {
        const res = await manageTrayService.receiveTray(row.tray_code, note ? { remark: note } : {});
        if (res?.success === false) throw new Error(res?.message || `Failed for ${row.tray_code}.`);
        ok.add(row.clientId);
      }
      showScanSuccess("mt-received-ok", `Received ${queue.length} tray${queue.length === 1 ? "" : "s"}.`, 2200);
      onSuccess?.();
      onClose?.();
    } catch (err) {
      if (ok.size) {
        setRows((prev) => prev.filter((r) => !ok.has(r.clientId)));
        onSuccess?.();
      }
      showScanToast(
        "error",
        "receive-fail",
        ok.size ? `${ok.size} received, then: ${err?.message || "failed"}` : err?.message || "Receive failed.",
        3000
      );
    } finally {
      setSaving(false);
    }
  }, [rows, remark, onSuccess, onClose, showScanSuccess, showScanToast]);

  useEffect(() => {
    if (!embedded) return;
    onBind?.({
      submit: () => void handleSave(),
      saving,
      canSubmit: rows.length > 0 && !saving,
      clear: () => {
        if (rows.length) removeLast();
        else reset();
      },
    });
  }, [embedded, onBind, handleSave, saving, rows.length, removeLast, reset]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "d") return;
      e.preventDefault();
      if (saving || !rows.length) return;
      removeLast();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, saving, rows.length, removeLast]);

  if (!embedded) return null;

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-3">
      <div className="shrink-0 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-4 flex items-center gap-3">
        <div className="w-12 h-12 rounded-xl flex items-center justify-center text-white bg-emerald-600">
          {scanning ? <Loader2 size={22} className="animate-spin" /> : <Inbox size={22} />}
        </div>
        <div className="min-w-0">
          <p className="text-xl font-bold text-emerald-900">Scan trays</p>
          <p className="text-[11px] text-emerald-800/80 mt-0.5">
            Keep scanning — same or different customers, then one submit.
          </p>
        </div>
      </div>

      <div className="shrink-0 flex items-end gap-2">
        <div className="flex-1 space-y-1.5">
          <label className="text-xs font-medium text-slate-600 ml-0.5 block">Tray code</label>
          {showLaser && (
            <LaserScanField active={open && showLaser && !saving} onScanned={(v) => void processScan(v)} keyboardInputRef={inputRef} requireArmButton={false} />
          )}
          {keyboardType && (
            <div className="relative">
              <ScanLine size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-400" />
              <ScanEnterInput
                ref={inputRef}
                placeholder="Scan or type tray code"
                onEnter={(v) => void processScan(v)}
                className="w-full h-11 pl-10 pr-4 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>
          )}
          {!showLaser && !keyboardType && <p className="text-xs text-slate-500">Enable scanner in Settings.</p>}
        </div>
        {showPhoneQr && (
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              if (cameraOn) {
                setCameraOn(false);
                return;
              }
              void (async () => {
                const prep = await prepareQrScanSession();
                if (!prep.cameraOk) {
                  showScanToast("error", "cam", prep.cameraDenied ? SCAN_SNACK_MSG.CAMERA_DENIED : SCAN_SNACK_MSG.CAMERA, 4000);
                  return;
                }
                setCameraOn(true);
              })();
            }}
            className={`w-12 h-11 rounded-xl border flex items-center justify-center ${
              cameraOn ? "bg-rose-50 border-rose-200 text-rose-600" : "bg-emerald-600 border-emerald-700 text-white"
            }`}
          >
            {cameraOn ? <CameraOff size={20} /> : <QrCode size={20} />}
          </button>
        )}
      </div>

      <QrScannerOverlay
        open={cameraOn}
        onClose={() => setCameraOn(false)}
        readerId={SCANNER_ID}
        hint="Scan tray QR"
        torchSupported={torchSupported}
        torchOn={torchOn}
        onToggleTorch={toggleTorch}
      />

      <FormTextarea
        label="Remark (optional)"
        rows={2}
        value={remark}
        onChange={(e) => setRemark(e.target.value)}
        disabled={saving}
        placeholder="Enter remark"
      />

      <div className="flex flex-col flex-1 min-h-0 border border-slate-200 rounded-xl overflow-hidden bg-white">
        <div className="shrink-0 flex items-center justify-between px-3 py-2 border-b border-slate-100 bg-slate-50">
          <p className="text-[10px] font-medium text-slate-500 uppercase">Queued ({rows.length})</p>
          {rows.length > 0 && !saving ? (
            <button type="button" onClick={removeLast} className="text-[10px] font-semibold text-rose-500">
              Remove last
            </button>
          ) : null}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-2 py-1.5 space-y-1">
          {rows.length === 0 ? (
            <div className="text-center py-10">
              <Package size={22} className="mx-auto text-slate-200 mb-2" />
              <p className="text-[11px] text-slate-400">No trays yet — scan customer-end trays</p>
            </div>
          ) : (
            rows.map((row, idx) => (
              <div key={row.clientId} className="flex items-center gap-2 py-1.5 px-2 rounded-lg bg-slate-50 border border-slate-100">
                <span className="text-[10px] text-slate-400 shrink-0">{rows.length - idx}.</span>
                <Layers size={12} className="text-emerald-600 shrink-0" />
                <span className="font-mono text-[11px] font-semibold text-slate-800 shrink-0">{row.tray_code}</span>
                <span className={`px-1.5 py-0.5 text-[8px] font-black uppercase border shrink-0 ${poolBadgeClass(row.pool_label)}`}>
                  {row.pool_label || "CUSTOMER END"}
                </span>
                <span className="text-[10px] text-slate-500 truncate min-w-0">
                  Packing {row.packing_number || "—"}
                </span>
                {!saving ? (
                  <button
                    type="button"
                    onClick={() => setRows((p) => p.filter((r) => r.clientId !== row.clientId))}
                    className="ml-auto text-slate-300 hover:text-rose-500 p-0.5 shrink-0"
                  >
                    <Trash2 size={13} />
                  </button>
                ) : null}
              </div>
            ))
          )}
        </div>
      </div>

      <Snackbar open={snackbar.open} onClose={closeSnackbar} variant={snackbar.variant} title={snackbar.title} message={snackbar.message} duration={snackbar.duration} />
    </div>
  );
}
