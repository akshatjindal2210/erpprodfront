"use client";

import { useEffect, useRef, useState } from "react";
import { CameraOff, Loader2, QrCode, ScanLine } from "lucide-react";
import { toast } from "react-toastify";

import Drawer from "@/ui/primitives/Drawer";
import LaserScanField from "@/ui/common/scan/LaserScanField";
import ScanEnterInput from "@/ui/common/scan/ScanEnterInput";
import QrScannerOverlay from "@/ui/common/scan/QrScannerOverlay";
import { useHtml5QrScanner } from "@/platform/hooks/scan/useHtml5QrScanner";
import { useDeviceScanSettings } from "@/platform/hooks/scan/useDeviceScanSettings";
import { getScanInputPlaceholder, isLaserScanEnabled } from "@/platform/utils/device/deviceScanSettings";
import { prepareQrScanSession, unlockScanAudio } from "@/platform/utils/global/scanFeedback";
import { printFromBackendHtml } from "@/apps/ims/lib/utils/printHtmlDocument";
import { entryService } from "@/apps/production/lib/services/entry";
import RmStoreDrawerFooter from "@/apps/rmstore/lib/helpers/RmStoreDrawerFooter";

const READER_ID = "root-card-scan-qr";

/**
 * Generate Root Card (RM Store → In-Process Request → New).
 * Scan a root card, machine, bin or RM coil; the backend finds the job card and returns the root card to print.
 */
export default function RootCardScanModal({ open, onClose, onBack }) {
  const [busy, setBusy] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [choices, setChoices] = useState([]); // several JCs running on the scanned machine
  const keyboardInputRef = useRef(null);
  const busyRef = useRef(false);
  const { laserScan, keyboardType, showPhoneQr } = useDeviceScanSettings();
  const showLaserUi = laserScan || isLaserScanEnabled();

  useEffect(() => {
    if (open) void unlockScanAudio().catch(() => {});
  }, [open]);

  const close = () => {
    setChoices([]);
    setCameraOpen(false);
    onClose();
  };

  /** body = { code } raw scan, or { jc } picked from the machine's list. */
  const fetchCard = async (body) => {
    if (busyRef.current) return; // ref, not state: two quick scans must not open two prints
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await entryService.scanRouteCard(body);
      setChoices(res?.choices || []);
      if (res?.html && !printFromBackendHtml(res.html, { title: res.print_title || "ROOT CARD" })) {
        toast.error("Could not open the root card.");
      }
    } catch (err) {
      toast.error(err?.message || "Could not open the root card.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const onScan = (code) => {
    if (String(code ?? "").trim()) void fetchCard({ code });
  };

  const { torchSupported, torchOn, toggleTorch } = useHtml5QrScanner({
    active: cameraOpen,
    elementId: READER_ID,
    onDecoded: (text) => {
      setCameraOpen(false);
      onScan(text);
    },
    fps: 15,
    qrbox: { width: 250, height: 250 },
    onCameraFailed: () => {
      setCameraOpen(false);
      toast.error("Camera could not start.");
    },
  });

  const startCamera = async () => {
    const prep = await prepareQrScanSession();
    if (!prep?.cameraOk) {
      toast.error(prep?.cameraDenied ? "Camera permission denied." : "Camera could not start.");
      return;
    }
    setCameraOpen(true);
  };

  return (
    <>
      <Drawer
        isOpen={open}
        onClose={close}
        title="Generate Root Card"
        description={
          <span className="inline-flex flex-wrap items-center gap-x-1.5 normal-case tracking-normal font-semibold">
            <span className="uppercase tracking-tight font-bold">Scan a root card, machine, bin or RM coil to print</span>
            {onBack ? (
              <>
                <span className="text-slate-300 font-normal" aria-hidden>·</span>
                <button
                  type="button"
                  onClick={() => {
                    close();
                    onBack();
                  }}
                  className="text-indigo-600 hover:text-indigo-800 underline underline-offset-2 font-bold"
                >
                  Change flow
                </button>
              </>
            ) : null}
          </span>
        }
        maxWidth="max-w-lg"
        footer={<RmStoreDrawerFooter onClose={close} cancelOnly />}
      >
        <div className="space-y-3 pb-2">
          {/* Same scan row as Coil / Box Finder: laser · keyboard (per device settings) · phone QR */}
          <div className="flex items-end gap-2">
            <div className="relative flex-1 space-y-2">
              <label className="text-xs font-medium text-slate-600 ml-1 flex items-center gap-1.5">
                Root card · Machine · Bin · RM coil
                {busy ? <Loader2 size={12} className="animate-spin text-slate-400" /> : null}
              </label>
              {showLaserUi && (
                <LaserScanField
                  active={open && showLaserUi && !busy}
                  onScanned={onScan}
                  keyboardInputRef={keyboardInputRef}
                  requireArmButton={false}
                />
              )}
              {keyboardType && (
                <div className="relative">
                  <ScanLine size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-indigo-400 z-10" />
                  <ScanEnterInput
                    ref={keyboardInputRef}
                    placeholder={getScanInputPlaceholder()}
                    onEnter={onScan}
                    className="w-full h-11 min-h-11 pl-10 pr-4 bg-white border border-slate-200 rounded-xl text-sm font-mono text-slate-900 placeholder:text-slate-500 placeholder:opacity-100 outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
              )}
              {!showLaserUi && !keyboardType && (
                <p className="text-xs text-slate-500 px-1">Enable the laser scanner or keyboard input in Settings.</p>
              )}
            </div>

            {showPhoneQr && (
              <button
                type="button"
                onClick={() => (cameraOpen ? setCameraOpen(false) : startCamera())}
                disabled={busy}
                className={`w-12 h-11 flex items-center justify-center rounded-xl border transition-all shadow-sm disabled:opacity-60 ${
                  cameraOpen ? "bg-rose-50 border-rose-200 text-rose-600" : "bg-indigo-600 border-indigo-700 text-white hover:bg-indigo-700"
                }`}
                title={cameraOpen ? "Stop camera" : "Scan QR"}
              >
                {cameraOpen ? <CameraOff size={20} /> : <QrCode size={20} />}
              </button>
            )}
          </div>

          {choices.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                {choices.length} job cards running on this machine — pick one
              </p>
              <div className="flex flex-wrap gap-2">
                {choices.map((jc) => (
                  <button
                    key={jc}
                    type="button"
                    disabled={busy}
                    onClick={() => fetchCard({ jc })}
                    className="h-8 px-3 rounded-lg border border-amber-300 bg-white text-[11px] font-bold text-slate-800 hover:bg-amber-100 disabled:opacity-50"
                  >
                    {jc}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </Drawer>

      <QrScannerOverlay
        open={cameraOpen}
        readerId={READER_ID}
        hint="Scan root card, machine, bin or coil QR"
        onClose={() => setCameraOpen(false)}
        torchSupported={torchSupported}
        torchOn={torchOn}
        onToggleTorch={toggleTorch}
      />
    </>
  );
}
