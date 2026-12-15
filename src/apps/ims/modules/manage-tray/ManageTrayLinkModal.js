"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Layers, Loader2, Package, QrCode, ScanLine, Send, Trash2 } from "lucide-react";
import { toast } from "react-toastify";
import Drawer from "@/ui/primitives/Drawer";
import Snackbar from "@/ui/primitives/Snackbar";
import FormPanelLoader from "@/ui/common/system/FormPanelLoader";
import LaserScanField from "@/ui/common/scan/LaserScanField";
import ScanEnterInput from "@/ui/common/scan/ScanEnterInput";
import QrScannerOverlay from "@/ui/common/scan/QrScannerOverlay";
import { SCAN_SNACK_MSG } from "@/ui/common/Constants";
import { manageTrayService } from "@/apps/ims/lib/services/manageTray";
import { manageTrayLinkProgress } from "@/apps/ims/lib/helpers/manageTrayHelper";
import { formatPipeMetaForExport } from "@/apps/ims/lib/helpers/pipeMetaDisplay";
import { boxNoUidDisplayLabel, normalizeScanInput } from "@/apps/ims/lib/helpers/qrScan";
import { parseTrayScanForApi } from "@/apps/ims/lib/helpers/trayHelper";
import { useDeviceScanSettings } from "@/platform/hooks/scan/useDeviceScanSettings";
import { useHtml5QrScanner } from "@/platform/hooks/scan/useHtml5QrScanner";
import { blurActiveElement, isLaserScanEnabled } from "@/platform/utils/device/deviceScanSettings";
import { unlockScanAudio, playScanSuccessBeep } from "@/platform/utils/global/scanFeedback";
import { useScanSnackbarActions } from "@/platform/utils/global";

const MANAGE_TRAY_SCANNER_ID = "manage-tray-scanner-reader";
const INITIAL_SNACK = { open: false, variant: "error", title: "", message: "", duration: 4000 };

export default function ManageTrayLinkModal({ open, onClose, onSuccess, record, readOnly = false }) {
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [links, setLinks] = useState([]);
  const [scanStep, setScanStep] = useState("sticker");
  const [pendingSticker, setPendingSticker] = useState(null);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [snackbar, setSnackbar] = useState(INITIAL_SNACK);

  const scanBusyRef = useRef(false);
  const inputRef = useRef(null);
  const laserBlurRef = useRef(null);
  const processScanRef = useRef(async () => {});
  const prevOpenRef = useRef(false);
  const scanToastRef = useRef({});

  const closeSnackbar = useCallback(() => {
    setSnackbar((s) => ({ ...s, open: false }));
  }, []);

  const { showScanToast, showScanSuccess } = useScanSnackbarActions(setSnackbar, scanToastRef);
  const { laserScan, keyboardType, showPhoneQr } = useDeviceScanSettings();
  const scanBtnCount = (showPhoneQr ? 1 : 0) + (laserScan ? 1 : 0);
  const scanBtnFill = scanBtnCount > 1 ? "flex-1 basis-0 min-w-0 w-full" : "w-full";

  const progress = useMemo(() => manageTrayLinkProgress(record), [record]);
  const required = progress.required;
  const linkedCount = links.length;
  const isComplete = required > 0 ? linkedCount >= required : linkedCount > 0;
  const isTrayStep = scanStep === "tray" && Boolean(pendingSticker);
  const isRegisterEdit = Boolean(record?.editRegister && record?.register_id && !readOnly);
  const registerType = String(record?.type ?? record?.entry_type ?? "").trim().toLowerCase();
  const isReassignEdit = isRegisterEdit && registerType === "reassign";
  const isReceiveEdit = isRegisterEdit && registerType === "receive";

  const loadDetail = useCallback(async () => {
    const registerId = record?.register_id ?? (readOnly ? record?.id : null);
    if (!record?.packing_number && registerId == null && record?.id == null) return;
    setLoading(true);
    try {
      const pn = record.packing_number || record.id;
      const res = await manageTrayService.get(registerId ?? pn, {
        ...(registerId ? { register_id: registerId } : {}),
      });
      const data = res?.data ?? {};
      setLinks(
        (data.links || []).map((row, idx) => ({
          clientId: String(row.id ?? `saved-${idx}`),
          box_no_uid: row.box_no_uid,
          box_uid: row.box_uid,
          tray_id: row.tray_id,
          tray_code: row.tray_code,
          packing_number: row.packing_number ?? data.packing_number,
          qty: row.qty,
          from_tray_code: row.from_tray ?? row.from_tray_code ?? null,
          acc_code: row.acc_code ?? null,
          acc_name: row.acc_name ?? null,
          out_uid: row.out_uid ?? null,
        }))
      );
    } catch (err) {
      toast.error(err?.message || "Failed to load links.");
      setLinks([]);
    } finally {
      setLoading(false);
    }
  }, [record?.id, record?.packing_number, record?.register_id, readOnly, record?.editRegister]);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setScanStep("sticker");
      setPendingSticker(null);
      setIsScannerOpen(false);
      scanBusyRef.current = false;
      setSnackbar(INITIAL_SNACK);
      setLinks([]);
      if (isLaserScanEnabled() && !keyboardType) blurActiveElement();
    }
    prevOpenRef.current = open;
  }, [open, keyboardType]);

  useEffect(() => {
    if (!open || (!record?.packing_number && record?.register_id == null && record?.id == null)) return;
    const registerId = record?.register_id ?? (readOnly ? record?.id : null);
    if (readOnly || registerId || record?.editRegister) {
      void loadDetail();
      return;
    }
    if (record?.replaceOnSave) {
      void loadDetail();
      return;
    }
    setLinks([]);
    setLoading(false);
  }, [open, record?.id, record?.packing_number, record?.register_id, record?.replaceOnSave, readOnly, loadDetail]);

  const removeLink = useCallback((clientId) => {
    setLinks((prev) => prev.filter((row) => row.clientId !== clientId));
  }, []);

  const removeLastLink = useCallback(() => {
    setLinks((prev) => (prev.length ? prev.slice(1) : prev));
    setPendingSticker(null);
    setScanStep("sticker");
  }, []);

  const processScan = useCallback(
    async (rawInput) => {
      const raw = normalizeScanInput(rawInput);
      if (!raw || scanBusyRef.current || saving || loading) return;
      if (!isRegisterEdit && !record?.packing_number && record?.id == null) return;
      scanBusyRef.current = true;
      setScanning(true);

      try {
        // Receive edit: scan customer-end tray (preview only; clear on Save).
        if (isReceiveEdit) {
          const { normalizedRaw, valid } = parseTrayScanForApi(rawInput);
          if (!valid) {
            showScanToast("error", "mt-rcv-invalid", "Invalid tray scan.", 2000);
            return;
          }
          const res = await manageTrayService.previewReceive(normalizedRaw);
          if (res?.success === false) throw new Error(res?.message || "Receive preview failed.");
          const data = res?.data;
          if (!data?.tray_id || !data?.tray_code || !data?.box_no_uid) {
            throw new Error("Tray not ready to receive.");
          }
          if (links.some((l) => l.box_no_uid === data.box_no_uid || l.tray_code === data.tray_code)) {
            showScanToast("error", `mt-dup-rcv-${data.tray_code}`, "This tray is already on the list.", 1800);
            return;
          }
          setLinks((prev) => [
            {
              clientId: `tmp-${Date.now()}-${prev.length}`,
              box_no_uid: data.box_no_uid,
              box_uid: data.box_uid ?? null,
              tray_id: data.tray_id,
              tray_code: data.tray_code,
              packing_number: data.packing_number,
              qty: data.qty,
              acc_code: data.acc_code ?? null,
              acc_name: data.acc_name ?? null,
              out_uid: data.out_uid ?? null,
            },
            ...prev,
          ]);
          void playScanSuccessBeep();
          showScanSuccess(
            `mt-rcv-${data.tray_code}`,
            `${data.tray_code}${data.acc_name ? ` · ${data.acc_name}` : ""}`,
            2000
          );
          if (!keyboardType) blurActiveElement();
          return;
        }

        // Reassign edit: source tray → target tray (box already on a tray).
        if (isReassignEdit) {
          if (scanStep === "sticker") {
            const { normalizedRaw, valid } = parseTrayScanForApi(rawInput);
            if (!valid) {
              showScanToast("error", "mt-re-from-invalid", "Invalid source tray scan.", 2000);
              return;
            }
            const res = await manageTrayService.scanReassignFromTray(normalizedRaw);
            if (res?.success === false) throw new Error(res?.message || "Source tray scan failed.");
            const data = res?.data;
            if (!data?.tray_id || !data?.box_no_uid) throw new Error("Tray not ready to move.");
            if (links.some((l) => l.box_no_uid === data.box_no_uid)) {
              showScanToast("error", `mt-dup-sticker-${data.box_no_uid}`, "This sticker is already on the list.", 1800);
              return;
            }
            setPendingSticker({
              box_no_uid: data.box_no_uid,
              box_uid: data.box_uid ?? null,
              packing_number: data.packing_number,
              qty: data.qty,
              from_tray_id: data.tray_id,
              from_tray_code: data.tray_code,
            });
            setScanStep("tray");
            void playScanSuccessBeep();
            showScanSuccess(
              `mt-re-from-${data.tray_code}`,
              `${data.tray_code} — scan target tray`,
              2800
            );
            if (!keyboardType) blurActiveElement();
            return;
          }

          if (!pendingSticker?.from_tray_id || !pendingSticker?.box_no_uid) {
            setScanStep("sticker");
            showScanToast("error", "mt-re-need-from", "Scan source tray first.", 2000);
            return;
          }
          const { normalizedRaw, valid } = parseTrayScanForApi(rawInput);
          if (!valid) {
            showScanToast("error", "mt-re-to-invalid", "Invalid target tray scan.", 2000);
            return;
          }
          const res = await manageTrayService.scanReassignTray(normalizedRaw, {
            from_tray_id: pendingSticker.from_tray_id,
            box_no_uid: pendingSticker.box_no_uid,
          });
          if (res?.success === false) throw new Error(res?.message || "Target tray scan failed.");
          const tray = res?.data;
          if (!tray?.tray_id || !tray?.tray_code) throw new Error("Tray not found.");
          if (
            String(tray.tray_code).trim().toUpperCase() ===
            String(pendingSticker.from_tray_code || "").trim().toUpperCase()
          ) {
            showScanToast("error", "mt-re-same-tray", "Target tray must be different.", 2000);
            return;
          }
          if (links.some((l) => l.tray_code === tray.tray_code)) {
            showScanToast("error", `mt-dup-tray-${tray.tray_code}`, "This tray is already on the list.", 1800);
            return;
          }

          setLinks((prev) => [
            {
              clientId: `tmp-${Date.now()}-${prev.length}`,
              box_no_uid: pendingSticker.box_no_uid,
              box_uid: pendingSticker.box_uid,
              tray_id: tray.tray_id,
              tray_code: tray.tray_code,
              packing_number: pendingSticker.packing_number,
              qty: pendingSticker.qty,
              from_tray_code: pendingSticker.from_tray_code,
            },
            ...prev,
          ]);
          setPendingSticker(null);
          setScanStep("sticker");
          void playScanSuccessBeep();
          showScanSuccess(
            `mt-re-to-${tray.tray_code}`,
            `${pendingSticker.from_tray_code} → ${tray.tray_code}`,
            2000
          );
          if (!keyboardType) blurActiveElement();
          return;
        }

        if (scanStep === "sticker") {
          const res = isRegisterEdit
            ? await manageTrayService.scanAssignSticker(raw)
            : await manageTrayService.scanSticker(record.packing_number || record.id, raw);
          if (res?.success === false) throw new Error(res?.message || "Sticker scan failed.");
          const data = res?.data;
          if (!data?.box_no_uid) throw new Error("Sticker not found.");
          if (links.some((l) => l.box_no_uid === data.box_no_uid)) {
            showScanToast("error", `mt-dup-sticker-${data.box_no_uid}`, "This sticker is already on the list.", 1800);
            return;
          }
          setPendingSticker(data);
          setScanStep("tray");
          void playScanSuccessBeep();
          showScanSuccess(
            `mt-sticker-${data.box_no_uid}`,
            `${data.box_no_uid} — scan tray now`,
            3500
          );
          if (!keyboardType) blurActiveElement();
          return;
        }

        if (!pendingSticker) {
          setScanStep("sticker");
          showScanToast("error", "mt-scan-sticker-first", "Scan the sticker first.", 2000);
          return;
        }

        const { normalizedRaw, valid } = parseTrayScanForApi(rawInput);
        if (!valid) {
          showScanToast("error", "mt-tray-invalid", "Invalid tray scan.", 2000);
          return;
        }
        const trayPn = pendingSticker.packing_number || record.packing_number || record.id;
        const res = await manageTrayService.scanTray(trayPn, normalizedRaw);
        if (res?.success === false) throw new Error(res?.message || "Tray scan failed.");
        const tray = res?.data;
        if (!tray?.tray_code) throw new Error("Tray not found.");
        if (links.some((l) => l.tray_code === tray.tray_code)) {
          showScanToast("error", `mt-dup-tray-${tray.tray_code}`, "This tray is already on the list.", 1800);
          return;
        }

        setLinks((prev) => [
          {
            clientId: `tmp-${Date.now()}-${prev.length}`,
            box_no_uid: pendingSticker.box_no_uid,
            box_uid: pendingSticker.box_uid,
            tray_id: tray.tray_id,
            tray_code: tray.tray_code,
            packing_number: pendingSticker.packing_number || trayPn,
            qty: pendingSticker.qty,
          },
          ...prev,
        ]);
        setPendingSticker(null);
        setScanStep("sticker");
        void playScanSuccessBeep();
        showScanSuccess(`mt-linked-${tray.tray_code}`, `Assigned to ${tray.tray_code}`, 2000);
        if (!keyboardType) blurActiveElement();
      } catch (err) {
        showScanToast("error", "mt-scan-failed", err?.message || "Scan failed.", 2200);
      } finally {
        scanBusyRef.current = false;
        setScanning(false);
      }
    },
    [
      record?.id,
      record?.packing_number,
      isRegisterEdit,
      isReassignEdit,
      isReceiveEdit,
      saving,
      loading,
      scanStep,
      pendingSticker,
      links,
      keyboardType,
      showScanToast,
      showScanSuccess,
    ]
  );

  processScanRef.current = processScan;

  const handleLaserScan = useCallback((code) => {
    void processScanRef.current(code);
  }, []);

  const handleLaserScanRejected = useCallback(
    ({ reason }) => {
      if (reason === "empty") {
        showScanToast("error", "laser-empty-scan", SCAN_SNACK_MSG.REJECTED, 1800);
      }
    },
    [showScanToast]
  );

  const laserPreviewLabel = useCallback(
    (raw) =>
      isTrayStep || isReassignEdit || isReceiveEdit
        ? String(raw ?? "").trim().toUpperCase()
        : boxNoUidDisplayLabel(raw),
    [isTrayStep, isReassignEdit, isReceiveEdit]
  );

  const handleKeyboardEnter = useCallback((code) => {
    void processScanRef.current(code);
  }, []);

  const handleScanSubmit = (e) => {
    e.preventDefault();
    const code = String(inputRef.current?.value ?? "").trim();
    if (inputRef.current) inputRef.current.value = "";
    void processScanRef.current(code);
  };

  const startScanner = () => {
    void unlockScanAudio().catch(() => {});
    setIsScannerOpen(true);
  };

  const { torchSupported, torchOn, toggleTorch } = useHtml5QrScanner({
    active: isScannerOpen,
    elementId: MANAGE_TRAY_SCANNER_ID,
    onDecoded: (raw) => {
      setIsScannerOpen(false);
      void processScanRef.current(raw);
    },
    fps: 15,
    qrbox: { width: 250, height: 250 },
    onCameraFailed: (err) => {
      const isDenied = err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError";
      toast.error(isDenied ? SCAN_SNACK_MSG.CAMERA_DENIED : SCAN_SNACK_MSG.CAMERA, { autoClose: 4000 });
      setIsScannerOpen(false);
    },
  });

  const save = useCallback(
    async () => {
      if ((!record?.packing_number && !record?.id) || saving || loading) return;
      if (!linkedCount) {
        toast.error("Scan at least one sticker and tray.");
        return;
      }
      setSaving(true);
      try {
        const payloadLinks = links.map(
          ({ box_no_uid, box_uid, tray_id, tray_code, qty, packing_number, from_tray_code, acc_code, acc_name, out_uid }) => ({
            box_no_uid,
            box_uid,
            tray_id,
            tray_code,
            qty,
            packing_number,
            ...(from_tray_code ? { from_tray_code } : {}),
            ...(acc_code != null && String(acc_code).trim() !== "" ? { acc_code } : {}),
            ...(acc_name ? { acc_name } : {}),
            ...(out_uid ? { out_uid } : {}),
          })
        );
        const registerId = record?.register_id;
        const res = await manageTrayService.saveLinks(record.packing_number || record.id || registerId, {
          links: payloadLinks,
          replace_all: Boolean(record?.replaceOnSave),
          ...(registerId && isRegisterEdit ? { register_id: registerId } : {}),
        });
        toast.success(res?.message || "Saved.");
        onSuccess?.(res?.data);
        onClose?.();
      } catch (err) {
        toast.error(err?.message || "Save failed.");
      } finally {
        setSaving(false);
      }
    },
    [record?.id, record?.packing_number, record?.register_id, isRegisterEdit, saving, loading, linkedCount, links, onSuccess, onClose]
  );

  const scanDisabled = loading || saving || readOnly;
  const laserScanActive = open && (laserScan || isLaserScanEnabled()) && !scanDisabled;

  useEffect(() => {
    if (!open || !keyboardType || scanDisabled) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => window.clearTimeout(t);
  }, [open, keyboardType, isTrayStep, scanStep, scanDisabled]);

  useEffect(() => {
    if (!open) return;
    const handleGlobalKeyDown = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        e.stopPropagation();
        if (scanDisabled) return;
        removeLastLink();
      }
    };
    window.addEventListener("keydown", handleGlobalKeyDown, true);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown, true);
  }, [open, scanDisabled, removeLastLink]);

  const drawerFooter = (
    <div className="flex justify-end gap-3 w-full">
      <button
        type="button"
        onClick={onClose}
        disabled={saving}
        className="px-5 py-2 text-sm font-bold text-slate-500 disabled:opacity-40"
      >
        {readOnly ? "Close" : "Cancel"}
      </button>
      {readOnly ? null : (
      <button
        type="button"
        onClick={() => void save()}
        disabled={saving || loading || !linkedCount}
        title="Ctrl+S"
        className="min-w-[140px] px-6 py-2 text-sm font-bold text-white rounded-xl shadow-lg bg-red-600 hover:bg-red-700 disabled:bg-slate-300 transition-all active:scale-95"
      >
        {saving ? "Saving..." : `Save (${linkedCount}${!isRegisterEdit && required > 0 ? `/${required}` : ""})`}
      </button>
      )}
    </div>
  );

  return (
    <Drawer
      isOpen={open}
      onClose={onClose}
      onSubmit={() => {
        if (readOnly || saving || loading) return;
        void save();
      }}
      closeOnOutside={!saving}
      title={
        readOnly
          ? `Register #${record?.register_id ?? record?.id ?? "—"}`
          : isReceiveEdit
            ? `Edit receive #${record?.register_id ?? "—"}`
            : isRegisterEdit
              ? `Edit #${record?.register_id ?? "—"}`
              : "Assign sticker to tray"
      }
      description={
        readOnly
          ? `${formatPipeMetaForExport(record?.packing_number || record?.packing_numbers)} · ${linkedCount} line(s)`
          : isReceiveEdit
            ? `Add/remove trays, Save — ${linkedCount} line(s)`
            : isRegisterEdit
              ? `Change the list, then Save — ${linkedCount} line(s)`
              : `${record?.packing_number || "—"} · ${linkedCount}/${required || "?"} on tray`
      }
      maxWidth="max-w-2xl"
      bodyScrollable={false}
      footer={drawerFooter}
    >
      <div className="flex flex-col flex-1 min-h-0 gap-3">
        <QrScannerOverlay
          open={isScannerOpen}
          onClose={() => setIsScannerOpen(false)}
          readerId={MANAGE_TRAY_SCANNER_ID}
          frameClassName={isTrayStep || isReceiveEdit ? "border-4 border-sky-400" : "border-4 border-slate-500"}
          hint={
            isReceiveEdit
              ? "Scan customer tray QR"
              : isReassignEdit
                ? isTrayStep
                  ? "Scan target tray QR"
                  : "Scan source tray QR"
                : isTrayStep
                  ? "Scan tray QR"
                  : "Scan box sticker QR"
          }
          torchSupported={torchSupported}
          torchOn={torchOn}
          onToggleTorch={toggleTorch}
        />

        {readOnly ? null : (
          <>
            {/* 1) What to do now */}
            <div
              className={`shrink-0 rounded-xl border px-4 py-4 ${isTrayStep || isReceiveEdit ? "border-sky-200 bg-sky-50/80" : "border-slate-200 bg-slate-50"}`}
              role="status"
            >
              <div className="flex items-center gap-3">
                <div
                  className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${isTrayStep || isReceiveEdit ? "bg-sky-600 text-white" : "bg-slate-800 text-white"}`}
                >
                  {scanning ? (
                    <Loader2 size={22} className="animate-spin" />
                  ) : isTrayStep || isReceiveEdit ? (
                    <Layers size={22} />
                  ) : (
                    <Package size={22} />
                  )}
                </div>
                <p className={`text-xl font-bold tracking-tight ${isTrayStep || isReceiveEdit ? "text-sky-900" : "text-slate-900"}`}>
                  {isReceiveEdit
                    ? "Scan tray to receive"
                    : isReassignEdit
                      ? isTrayStep
                        ? "Scan target tray"
                        : "Scan source tray"
                      : isTrayStep
                        ? "Scan tray"
                        : "Scan box"}
                </p>
              </div>
            </div>

            {/* 2) Box | Tray details (assign / reassign only) */}
            {isReceiveEdit ? null : (
            <div className="shrink-0 grid grid-cols-2 gap-2.5">
              <div
                className={`rounded-xl border p-3 ${
                  pendingSticker
                    ? "border-slate-200 bg-white"
                    : !isTrayStep
                      ? "border-slate-300 bg-white"
                      : "border-slate-200 bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5">
                    <Package size={14} className={pendingSticker || !isTrayStep ? "text-slate-700" : "text-slate-400"} />
                    <p className="text-[11px] font-semibold text-slate-700">
                      {isReassignEdit ? "From tray" : "Box"}
                    </p>
                  </div>
                  {pendingSticker ? (
                    <button
                      type="button"
                      disabled={scanDisabled}
                      onClick={() => {
                        setPendingSticker(null);
                        setScanStep("sticker");
                      }}
                      className="text-[10px] font-semibold text-slate-400 hover:text-rose-600"
                    >
                      Clear
                    </button>
                  ) : (
                    <span className={`text-[9px] font-semibold uppercase ${!isTrayStep ? "text-slate-700" : "text-slate-400"}`}>
                      {!isTrayStep ? "Active" : "Waiting"}
                    </span>
                  )}
                </div>
                {pendingSticker ? (
                  <div className="space-y-1">
                    {isReassignEdit && pendingSticker.from_tray_code ? (
                      <p className="text-sm font-bold font-mono text-slate-900 break-all leading-snug">
                        {pendingSticker.from_tray_code}
                      </p>
                    ) : null}
                    <p
                      className={`font-mono break-all leading-snug ${
                        isReassignEdit ? "text-[11px] font-semibold text-slate-700" : "text-sm font-bold text-slate-900"
                      }`}
                    >
                      {pendingSticker.box_no_uid}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      Qty <span className="font-semibold text-slate-800">{pendingSticker.qty ?? "—"}</span>
                    </p>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 mt-1">
                    {!isTrayStep
                      ? isReassignEdit
                        ? "Waiting for source tray"
                        : "Waiting for scan"
                      : isReassignEdit
                        ? "No source tray"
                        : "No box scanned"}
                  </p>
                )}
              </div>

              <div
                className={`rounded-xl border p-3 ${
                  isTrayStep ? "border-sky-300 bg-white" : "border-slate-200 bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5">
                    <Layers size={14} className={isTrayStep ? "text-sky-600" : "text-slate-400"} />
                    <p className={`text-[11px] font-semibold ${isTrayStep ? "text-sky-800" : "text-slate-500"}`}>
                      {isReassignEdit ? "To tray" : "Tray"}
                    </p>
                  </div>
                  <span className={`text-[9px] font-semibold uppercase ${isTrayStep ? "text-sky-700" : "text-slate-400"}`}>
                    {isTrayStep ? "Active" : "Next"}
                  </span>
                </div>
                {isTrayStep ? (
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-sky-900">Awaiting tray scan</p>
                    <p className="text-[11px] text-slate-600 truncate">
                      Link to{" "}
                      <span className="font-mono font-semibold text-slate-800">{pendingSticker?.box_no_uid || "—"}</span>
                    </p>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 mt-1">
                    {isReassignEdit ? "Scan source tray first" : "Scan box first"}
                  </p>
                )}
              </div>
            </div>
            )}

            {/* 3) Scanner */}
            <div className="shrink-0 space-y-2">
              {showPhoneQr || laserScan ? (
                <div className="flex items-stretch gap-2 w-full min-w-0">
                  {showPhoneQr && (
                    <button
                      type="button"
                      onClick={startScanner}
                      disabled={scanDisabled}
                      className={`h-11 px-3 rounded-xl text-white inline-flex items-center justify-center gap-1.5 ${scanBtnFill} ${
                        isTrayStep || isReceiveEdit ? "bg-sky-600" : "bg-slate-800"
                      } disabled:opacity-60`}
                      title={
                        isReceiveEdit
                          ? "Scan customer tray QR"
                          : isReassignEdit
                            ? isTrayStep
                              ? "Scan target tray QR"
                              : "Scan source tray QR"
                            : isTrayStep
                              ? "Scan tray QR"
                              : "Scan box QR"
                      }
                    >
                      <QrCode size={16} />
                      <span className="text-[10px] font-black uppercase">QR</span>
                    </button>
                  )}
                  {laserScan && (
                    <LaserScanField
                      active={laserScanActive}
                      onScanned={handleLaserScan}
                      onScanRejected={handleLaserScanRejected}
                      keyboardInputRef={laserBlurRef}
                      companionTypableRef={inputRef}
                      formatPreview={laserPreviewLabel}
                      compact
                      heightClass="h-11"
                      armButtonLabel={
                        isReceiveEdit
                          ? "Scan Tray"
                          : isReassignEdit
                            ? isTrayStep
                              ? "Scan Target"
                              : "Scan Source"
                            : isTrayStep
                              ? "Scan Tray"
                              : "Scan Box"
                      }
                      fill={scanBtnCount > 0}
                      autoArmOnActive={false}
                    />
                  )}
                </div>
              ) : null}
              {keyboardType ? (
                <form onSubmit={handleScanSubmit} className="relative w-full min-w-0">
                  <label className="text-xs font-medium text-slate-600 ml-0.5 mb-1.5 block">
                    {isReceiveEdit
                      ? "Tray code"
                      : isReassignEdit
                        ? isTrayStep
                          ? "Target tray"
                          : "Source tray"
                        : isTrayStep
                          ? "Tray code"
                          : "Box sticker"}
                  </label>
                  <div className="relative">
                    <ScanLine size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-sky-400 z-10" />
                    <ScanEnterInput
                      ref={inputRef}
                      onEnter={handleKeyboardEnter}
                      placeholder={
                        isReceiveEdit
                          ? "Scan or type customer tray"
                          : isReassignEdit
                            ? isTrayStep
                              ? "Scan or type target tray"
                              : "Scan or type source tray"
                            : isTrayStep
                              ? "Scan or type tray code"
                              : "Scan or type box sticker"
                      }
                      className="w-full h-11 pl-10 pr-9 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono text-slate-800 outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                    />
                    <div className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
                      {scanning ? (
                        <Loader2 size={14} className="animate-spin text-sky-500" />
                      ) : (
                        <Send size={14} className="text-slate-400" />
                      )}
                    </div>
                  </div>
                </form>
              ) : null}
              {!showPhoneQr && !laserScan && !keyboardType ? (
                <p className="text-xs text-slate-500">Enable laser scanner or keyboard input in Settings.</p>
              ) : null}
            </div>
          </>
        )}

        {/* Linked list */}
        <div className="flex flex-col flex-1 min-h-0 border border-slate-200 rounded-xl overflow-hidden bg-white">
          <div className="shrink-0 flex items-center justify-between px-3 py-2 border-b border-slate-100 bg-slate-50">
            <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wide">
              Linked this session ({linkedCount}
              {!isRegisterEdit && required > 0 ? `/${required}` : ""})
            </p>
            {linkedCount > 0 && !scanDisabled ? (
              <button
                type="button"
                onClick={removeLastLink}
                className="text-[10px] font-semibold text-rose-500 hover:text-rose-600"
                title="Remove last link (Ctrl+D)"
              >
                Remove last
              </button>
            ) : null}
          </div>

          {loading ? (
            <div className="flex-1 min-h-0 flex items-center justify-center">
              <FormPanelLoader label="Loading..." />
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-2 py-1.5 space-y-1">
              {linkedCount === 0 ? (
                <p className="text-[11px] text-slate-400 text-center py-6">
                  {isReceiveEdit
                    ? "No trays yet. Scan a customer-end tray to add."
                    : isReassignEdit
                      ? "No moves yet. Scan source tray, then target tray."
                      : "No pairs yet. Scan box, then tray."}
                </p>
              ) : (
                links.map((row, idx) => (
                  <div
                    key={row.clientId}
                    className="flex items-center justify-between py-1.5 px-2 rounded-lg bg-slate-50 border border-slate-100"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="text-[9px] font-semibold text-slate-400 shrink-0">{linkedCount - idx}.</span>
                      {row.packing_number ? (
                        <span className="text-[9px] font-bold text-violet-600 shrink-0">{row.packing_number}</span>
                      ) : null}
                      {row.from_tray_code ? (
                        <>
                          <span className="font-mono text-[10px] font-semibold text-slate-500 truncate">
                            {row.from_tray_code}
                          </span>
                          <span className="text-slate-300 shrink-0">→</span>
                        </>
                      ) : null}
                      <span className="font-mono text-[11px] font-semibold text-slate-800 truncate">{row.box_no_uid}</span>
                      <span className="text-slate-300 shrink-0">→</span>
                      <span className="font-mono text-[11px] font-semibold text-sky-700 truncate">{row.tray_code}</span>
                      {row.acc_name ? (
                        <span className="text-[10px] text-slate-500 truncate shrink-0 max-w-[7rem]">{row.acc_name}</span>
                      ) : null}
                    </div>
                    {!scanDisabled ? (
                      <button
                        type="button"
                        onClick={() => removeLink(row.clientId)}
                        className="text-slate-300 hover:text-rose-500 p-0.5 shrink-0"
                        aria-label="Remove"
                      >
                        <Trash2 size={13} />
                      </button>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      <Snackbar
        open={snackbar.open}
        variant={snackbar.variant}
        title={snackbar.title}
        message={snackbar.message}
        duration={snackbar.duration}
        onClose={closeSnackbar}
      />
    </Drawer>
  );
}
