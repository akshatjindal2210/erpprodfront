"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CameraOff, Layers, Loader2, QrCode, ScanLine, Trash2 } from "lucide-react";
import Snackbar from "@/ui/primitives/Snackbar";
import LaserScanField from "@/ui/common/scan/LaserScanField";
import ScanEnterInput from "@/ui/common/scan/ScanEnterInput";
import QrScannerOverlay from "@/ui/common/scan/QrScannerOverlay";
import { manageTrayService } from "@/apps/ims/lib/services/manageTray";
import { manageTrayRegisterHint } from "@/apps/ims/lib/helpers/manageTrayHelper";
import { normalizeScanInput } from "@/apps/ims/lib/helpers/qrScan";
import { parseTrayScanForApi } from "@/apps/ims/lib/helpers/trayHelper";
import { useDeviceScanSettings } from "@/platform/hooks/scan/useDeviceScanSettings";
import { useHtml5QrScanner } from "@/platform/hooks/scan/useHtml5QrScanner";
import { isLaserScanEnabled } from "@/platform/utils/device/deviceScanSettings";
import { playScanSuccessBeep, prepareQrScanSession } from "@/platform/utils/global/scanFeedback";
import { SCAN_SNACK_MSG, useScanSnackbarActions } from "@/platform/utils/global";

const SCANNER_ID = "manage-tray-reassign-scanner";
const INITIAL_SNACK = { open: false, variant: "info", title: "", message: "", duration: 4000 };

export default function ManageTrayReassignModal({ open, onClose, onSuccess, embedded = false, onBind }) {
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState("from");
  const [pending, setPending] = useState(null);
  const [links, setLinks] = useState([]);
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
  const toTrayStep = step === "to" && Boolean(pending);

  const reset = useCallback(() => {
    setStep("from");
    setPending(null);
    setLinks([]);
  }, []);

  const removeLast = useCallback(() => {
    setLinks((p) => (p.length ? p.slice(1) : p));
    setPending(null);
    setStep("from");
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
      const raw = normalizeScanInput(rawInput);
      if (!raw || busyRef.current || saving) return;
      busyRef.current = true;
      setScanning(true);
      try {
        if (step === "from") {
          const { normalizedRaw, valid } = parseTrayScanForApi(rawInput);
          if (!valid) {
            showScanToast("error", "bad-tray", "Invalid tray scan.", 2000);
            return;
          }
          const res = await manageTrayService.scanReassignFromTray(normalizedRaw);
          if (res?.success === false) throw new Error(res?.message || "Scan failed.");
          const data = res?.data;
          if (!data?.tray_id || !data?.box_no_uid) throw new Error("Tray not ready to move.");
          setPending(data);
          setStep("to");
          const cust = data?.acc_name ? ` · ${data.acc_name}` : "";
          showScanSuccess(`mt-re-from-${data.tray_code}`, `${data.tray_code} — scan target tray${cust}`, 2800);
          void playScanSuccessBeep();
          return;
        }

        if (!pending?.tray_id || !pending?.box_no_uid) {
          setStep("from");
          showScanToast("error", "need-from", "Scan source tray first.", 2000);
          return;
        }

        const { normalizedRaw, valid } = parseTrayScanForApi(rawInput);
        if (!valid) {
          showScanToast("error", "bad-tray", "Invalid tray scan.", 2000);
          return;
        }
        const res = await manageTrayService.scanReassignTray(normalizedRaw, {
          from_tray_id: pending.tray_id,
          box_no_uid: pending.box_no_uid,
        });
        if (res?.success === false) throw new Error(res?.message || "Scan failed.");
        const tray = res?.data;
        if (!tray?.tray_id) throw new Error("Tray not found.");
        if (String(tray.tray_code || "").trim().toUpperCase() === String(pending.tray_code || "").trim().toUpperCase()) {
          showScanToast("error", "same-tray", "Target tray must be different.", 2000);
          return;
        }
        if (links.some((l) => String(l.tray_code).trim().toUpperCase() === String(tray.tray_code).trim().toUpperCase())) {
          showScanToast("error", "dup-tray", "Target tray already in list.", 1800);
          return;
        }

        setLinks((prev) => [
          {
            clientId: `${Date.now()}-${prev.length}`,
            box_no_uid: pending.box_no_uid,
            packing_number: pending.packing_number,
            from_tray_code: pending.tray_code,
            tray_id: tray.tray_id,
            tray_code: tray.tray_code,
          },
          ...prev,
        ]);
        setPending(null);
        setStep("from");
        showScanSuccess(`mt-re-to-${tray.tray_code}`, `${pending.tray_code} → ${tray.tray_code}`, 2000);
        void playScanSuccessBeep();
      } catch (err) {
        showScanToast("error", "mt-reassign-scan", err?.message || "Scan failed.", 2200);
      } finally {
        setScanning(false);
        busyRef.current = false;
      }
    },
    [saving, step, pending, links, showScanSuccess, showScanToast]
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
    if (!links.length) {
      showScanToast("info", "need-links", "Scan at least one source tray and target tray.", 2200);
      return;
    }
    setSaving(true);
    const queue = [...links].reverse();
    try {
      const res = await manageTrayService.reassignTrayBatch(
        queue.map((row) => ({
          box_no_uid: row.box_no_uid,
          tray_id: row.tray_id,
          tray_code: row.tray_code,
          from_tray_code: row.from_tray_code ?? row.from_tray ?? null,
        }))
      );
      if (res?.success === false) throw new Error(res?.message || "Reassign failed.");
      const hint = manageTrayRegisterHint(res?.data);
      showScanSuccess("mt-reassigned-ok", `Reassigned ${queue.length}. ${hint}`, 3200);
      onSuccess?.();
      onClose?.();
    } catch (err) {
      showScanToast("error", "reassign-fail", err?.message || "Reassign failed.", 3000);
    } finally {
      setSaving(false);
    }
  }, [links, onSuccess, onClose, showScanSuccess, showScanToast]);

  useEffect(() => {
    if (!embedded) return;
    onBind?.({
      submit: () => void handleSave(),
      saving,
      canSubmit: links.length > 0 && !saving,
      clear: () => {
        if (pending) {
          setPending(null);
          setStep("from");
          return;
        }
        removeLast();
      },
    });
  }, [embedded, onBind, handleSave, saving, links.length, pending, removeLast]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "d") return;
      e.preventDefault();
      if (saving) return;
      if (pending) {
        setPending(null);
        setStep("from");
        return;
      }
      if (links.length) removeLast();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, saving, pending, links.length, removeLast]);

  if (!embedded) return null;

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-3">
      <div
        className={`shrink-0 rounded-xl border px-4 py-4 flex items-center gap-3 ${
          toTrayStep ? "border-indigo-200 bg-indigo-50/80" : "border-slate-200 bg-slate-50"
        }`}
      >
        <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-white ${toTrayStep ? "bg-indigo-600" : "bg-slate-800"}`}>
          {scanning ? <Loader2 size={22} className="animate-spin" /> : <Layers size={22} />}
        </div>
        <p className={`text-xl font-bold ${toTrayStep ? "text-indigo-900" : "text-slate-900"}`}>
          {toTrayStep ? "Scan target tray" : "Scan source tray"}
        </p>
      </div>

      <div className="shrink-0 grid grid-cols-2 gap-2.5">
        <div className={`rounded-xl border p-3 ${pending ? "border-slate-200 bg-white" : !toTrayStep ? "border-slate-300 bg-white" : "border-slate-200 bg-slate-50"}`}>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1">
              <Layers size={13} /> From tray
            </span>
            {pending ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setPending(null);
                  setStep("from");
                }}
                className="text-[10px] font-semibold text-slate-400 hover:text-rose-600"
              >
                Clear
              </button>
            ) : (
              <span className={`text-[9px] font-semibold uppercase ${!toTrayStep ? "text-slate-700" : "text-slate-400"}`}>
                {!toTrayStep ? "Active" : "Waiting"}
              </span>
            )}
          </div>
          {pending ? (
            <>
              <p className="text-sm font-bold font-mono text-slate-900">{pending.tray_code || "—"}</p>
              <p className="text-[11px] text-slate-600 mt-1">
                Packing <span className="font-mono font-semibold">{pending.packing_number || "—"}</span>
                {pending.acc_name ? (
                  <>
                    <span className="text-slate-300 mx-1">·</span>
                    Customer <span className="font-semibold">{pending.acc_name}</span>
                  </>
                ) : null}
              </p>
            </>
          ) : (
            <p className="text-[11px] text-slate-400">{!toTrayStep ? "Waiting for scan" : "No source tray"}</p>
          )}
        </div>

        <div className={`rounded-xl border p-3 ${toTrayStep ? "border-indigo-300 bg-white" : "border-slate-200 bg-slate-50"}`}>
          <div className="flex items-center justify-between mb-1.5">
            <span className={`text-[11px] font-semibold inline-flex items-center gap-1 ${toTrayStep ? "text-indigo-800" : "text-slate-500"}`}>
              <Layers size={13} /> To tray
            </span>
            <span className={`text-[9px] font-semibold uppercase ${toTrayStep ? "text-indigo-700" : "text-slate-400"}`}>
              {toTrayStep ? "Active" : "Next"}
            </span>
          </div>
          {toTrayStep ? (
            <p className="text-[11px] text-slate-600">
              Move <span className="font-mono font-semibold text-slate-800">{pending?.tray_code}</span> sticker to vacant tray
            </p>
          ) : (
            <p className="text-[11px] text-slate-400">Scan source tray first</p>
          )}
        </div>
      </div>

      <div className="shrink-0 flex items-end gap-2">
        <div className="flex-1 space-y-1.5">
          <label className="text-xs font-medium text-slate-600 ml-0.5 block">{toTrayStep ? "Target tray" : "Source tray"}</label>
          {showLaser && (
            <LaserScanField active={open && showLaser && !saving} onScanned={(v) => void processScan(v)} keyboardInputRef={inputRef} requireArmButton={false} />
          )}
          {keyboardType && (
            <div className="relative">
              <ScanLine size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-indigo-400" />
              <ScanEnterInput
                ref={inputRef}
                placeholder={toTrayStep ? "Scan or type target tray" : "Scan or type source tray"}
                onEnter={(v) => void processScan(v)}
                className="w-full h-11 pl-10 pr-4 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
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
              cameraOn ? "bg-rose-50 border-rose-200 text-rose-600" : "bg-indigo-600 border-indigo-700 text-white"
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
        hint={toTrayStep ? "Scan target tray QR" : "Scan source tray QR"}
        torchSupported={torchSupported}
        torchOn={torchOn}
        onToggleTorch={toggleTorch}
      />

      <div className="flex flex-col flex-1 min-h-0 border border-slate-200 rounded-xl overflow-hidden bg-white">
        <div className="shrink-0 flex items-center justify-between px-3 py-2 border-b border-slate-100 bg-slate-50">
          <p className="text-[10px] font-medium text-slate-500 uppercase">Queued ({links.length})</p>
          {links.length > 0 && !saving ? (
            <button type="button" onClick={removeLast} className="text-[10px] font-semibold text-rose-500">
              Remove last
            </button>
          ) : null}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-2 py-1.5 space-y-1">
          {links.length === 0 ? (
            <p className="text-[11px] text-slate-400 text-center py-8">No moves yet</p>
          ) : (
            links.map((row, idx) => (
              <div key={row.clientId} className="flex items-center justify-between py-1.5 px-2 rounded-lg bg-slate-50 border border-slate-100">
                <div className="flex items-center gap-1.5 min-w-0 flex-1 font-mono text-[11px] font-semibold">
                  <span className="text-slate-400 shrink-0">{links.length - idx}.</span>
                  <span className="text-slate-600 truncate">{row.from_tray_code || "?"}</span>
                  <span className="text-slate-300 shrink-0">→</span>
                  <span className="text-indigo-700 truncate">{row.tray_code}</span>
                </div>
                {!saving ? (
                  <button
                    type="button"
                    onClick={() => setLinks((p) => p.filter((r) => r.clientId !== row.clientId))}
                    className="text-slate-300 hover:text-rose-500 p-0.5"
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
