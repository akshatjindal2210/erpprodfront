"use client";

import { CameraOff, Loader2, Package, QrCode, ScanLine, Trash2, X } from "lucide-react";
import LaserScanField from "@/ui/common/scan/LaserScanField";
import ScanEnterInput from "@/ui/common/scan/ScanEnterInput";
import QrScannerOverlay from "@/ui/common/scan/QrScannerOverlay";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import { PROCESS_STAGE, stageMeta } from "@/apps/engineering/modules/process-master/processStages";

const TONE_BOX = {
  sky: "border-sky-200 bg-sky-50/80",
  indigo: "border-indigo-200 bg-indigo-50/80",
  emerald: "border-emerald-200 bg-emerald-50/80",
  amber: "border-amber-200 bg-amber-50/80",
  slate: "border-slate-200 bg-slate-50",
};
const TONE_ICON = {
  sky: "bg-sky-600",
  indigo: "bg-indigo-600",
  emerald: "bg-emerald-600",
  amber: "bg-amber-600",
  slate: "bg-slate-800",
};
const TONE_TITLE = {
  sky: "text-sky-900",
  indigo: "text-indigo-900",
  emerald: "text-emerald-900",
  amber: "text-amber-900",
  slate: "text-slate-900",
};

/**
 * Simple scan UI: hero (what to scan) → input → linked list. No Active/Next status grid.
 */
export default function BinManageImsScanLayout({
  action,
  isAssign,
  hero,
  scanning,
  saving,
  lines,
  setLines,
  binLive,
  setBinLive,
  locationLive,
  setLocationLive,
  fromLive,
  setFromLive,
  setScanWhich,
  transferMode,
  qty,
  setQty,
  addTransferLine,
  firstBin,
  setFirstBin,
  binSetType,
  setBinSetType,
  machine,
  machineLabel,
  setMachine,
  setMachineLabel,
  setMachineJcList,
  jobCardNo,
  setJobCardNo,
  setProcStage,
  procStage,
  machineJcList,
  onPickJc,
  jobCardService,
  helper,
  selectH,
  perms,
  showScanRow,
  scanPrompt,
  showLaser,
  keyboardType,
  showPhoneQr,
  open,
  hydrating,
  processScan,
  inputRef,
  cameraOn,
  setCameraOn,
  prepareQrScanSession,
  toast,
  SCAN_SNACK_MSG,
  torchSupported,
  torchOn,
  toggleTorch,
  scannerId,
  remark,
  setRemark,
}) {
  const HeroIcon = hero.Icon || Package;
  const queueTitle = action === "relieve" ? `Queued (${lines.length})` : `Linked (${lines.length})`;
  const assignMid = isAssign && (binSetType === "mid" || Number(procStage) === PROCESS_STAGE.MID);
  const showPairChips = action === "transfer";

  const clearMachine = () => {
    setMachine(null);
    setMachineLabel("");
    setMachineJcList([]);
    setJobCardNo(null);
    setProcStage(null);
    setBinSetType(null);
    setBinLive(null);
    setLines([]);
  };

  const clearFirstBin = () => {
    setFirstBin(null);
    setMachine(null);
    setMachineLabel("");
    setMachineJcList([]);
    setJobCardNo(null);
    setProcStage(null);
    setBinSetType(null);
    setFromLive(null);
    setBinLive(null);
    setLines([]);
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-2.5">
      {/* What to scan now — compact */}
      <div className={`shrink-0 rounded-xl border px-3 py-3 flex items-center gap-2.5 ${TONE_BOX[hero.tone] || TONE_BOX.slate}`}>
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0 ${
            TONE_ICON[hero.tone] || TONE_ICON.slate
          }`}
        >
          {scanning || saving ? <Loader2 size={18} className="animate-spin" /> : <HeroIcon size={18} />}
        </div>
        <div className="min-w-0">
          <p className={`text-lg font-bold leading-tight ${TONE_TITLE[hero.tone] || TONE_TITLE.slate}`}>{hero.title}</p>
          {hero.sub ? <p className="text-[10px] text-slate-600 mt-0.5 truncate">{hero.sub}</p> : null}
        </div>
      </div>

      {/* Compact chips */}
      {(firstBin?.code || fromLive?.code || binLive?.code || machine) && (
        <div className="shrink-0 flex flex-wrap gap-1.5">
          {isAssign && firstBin?.code ? (
            <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-mono font-semibold text-slate-800">
              {assignMid ? `Start · ${firstBin.code}` : firstBin.code}
              <button type="button" disabled={saving} onClick={clearFirstBin} className="text-slate-400 hover:text-rose-500">
                <X size={12} />
              </button>
            </span>
          ) : null}
          {isAssign && assignMid && binLive?.code ? (
            <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-mono font-semibold text-slate-800">
              End · {binLive.code}
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setBinLive(null);
                  setLines([]);
                }}
                className="text-slate-400 hover:text-rose-500"
              >
                <X size={12} />
              </button>
            </span>
          ) : null}
          {isAssign && machine ? (
            <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800">
              {machineLabel || machine}
              <button type="button" disabled={saving} onClick={clearMachine} className="text-slate-400 hover:text-rose-500">
                <X size={12} />
              </button>
            </span>
          ) : null}
          {isAssign && jobCardNo ? (
            <span className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-mono font-semibold text-slate-700">
              {jobCardNo}
            </span>
          ) : null}
          {isAssign && jobCardNo && procStage != null ? (
            <span
              className={`inline-flex items-center rounded-lg border px-2 py-1 text-[10px] font-bold uppercase tracking-wide ${
                stageMeta(procStage).tone
              }`}
            >
              {stageMeta(procStage).label}
            </span>
          ) : null}
          {showPairChips && fromLive?.code ? (
            <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-mono font-semibold text-slate-800">
              {fromLive.code}
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setFromLive(null);
                  setBinLive(null);
                  setScanWhich("from");
                }}
                className="text-slate-400 hover:text-rose-500"
              >
                <X size={12} />
              </button>
            </span>
          ) : null}
          {showPairChips && binLive?.code ? (
            <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-mono font-semibold text-slate-800">
              → {binLive.code}
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setBinLive(null);
                  setScanWhich("to");
                }}
                className="text-slate-400 hover:text-rose-500"
              >
                <X size={12} />
              </button>
            </span>
          ) : null}
          {action === "location" && binLive?.code ? (
            <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-mono font-semibold text-slate-800">
              {binLive.code}
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setBinLive(null);
                  setLocationLive(null);
                }}
                className="text-slate-400 hover:text-rose-500"
              >
                <X size={12} />
              </button>
            </span>
          ) : null}
        </div>
      )}

      {/* Assign: pick running JC (compact — hide select once chosen) */}
      {isAssign && machine && !jobCardNo ? (
        <div className="space-y-2 shrink-0">
          {!machineJcList.length ? (
            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">
              No running JC on this machine.
            </p>
          ) : machineJcList.length === 1 ? (
            <button
              type="button"
              onClick={() => void onPickJc(machineJcList[0])}
              className="w-full h-10 rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-left font-mono font-bold text-indigo-900"
            >
              {machineJcList[0]}
            </button>
          ) : (
            <div className="space-y-1.5">
              {machineJcList.map((no) => (
                <button
                  key={no}
                  type="button"
                  onClick={() => void onPickJc(no)}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-left font-mono font-bold text-slate-800 hover:border-indigo-400"
                >
                  {no}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {isAssign && machine && jobCardNo && machineJcList.length > 1 ? (
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            setJobCardNo(null);
            setProcStage(null);
            setBinSetType(null);
            setFromLive(null);
            setBinLive(null);
            setLines([]);
          }}
          className="shrink-0 self-start text-[10px] font-semibold text-indigo-600 underline underline-offset-2"
        >
          Change JC
        </button>
      ) : null}

      {/* Scan field */}
      {showScanRow ? (
        <div className="shrink-0 flex items-end gap-2">
          <div className="flex-1 space-y-1.5">
            {showLaser && (
              <LaserScanField
                active={open && showLaser && !saving && !hydrating}
                onScanned={(v) => void processScan(v)}
                keyboardInputRef={inputRef}
                requireArmButton={false}
              />
            )}
            {keyboardType && (
              <div className="relative">
                {scanning ? (
                  <Loader2 size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-indigo-400 animate-spin" />
                ) : (
                  <ScanLine size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-indigo-400" />
                )}
                <ScanEnterInput
                  key={`${action}-${scanPrompt}`}
                  ref={inputRef}
                  placeholder={`Scan or type ${String(scanPrompt || "code").toLowerCase()}…`}
                  onEnter={(v) => void processScan(v)}
                  className="w-full h-11 pl-10 pr-4 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
            )}
            {!showLaser && !keyboardType && (
              <p className="text-xs text-slate-500">Enable scanner in Settings, or use camera.</p>
            )}
          </div>
          {showPhoneQr ? (
            <button
              type="button"
              disabled={saving || hydrating}
              onClick={() => {
                if (cameraOn) {
                  setCameraOn(false);
                  return;
                }
                void (async () => {
                  const prep = await prepareQrScanSession();
                  if (!prep.cameraOk) {
                    toast.error(prep.cameraDenied ? SCAN_SNACK_MSG.CAMERA_DENIED : SCAN_SNACK_MSG.CAMERA);
                    return;
                  }
                  setCameraOn(true);
                })();
              }}
              className={`w-12 h-11 shrink-0 rounded-xl border flex items-center justify-center disabled:opacity-40 ${
                cameraOn ? "bg-rose-50 border-rose-200 text-rose-600" : "bg-indigo-600 border-indigo-700 text-white"
              }`}
              title="Camera QR"
            >
              {cameraOn ? <CameraOff size={20} /> : <QrCode size={20} />}
            </button>
          ) : null}
        </div>
      ) : null}

      <QrScannerOverlay
        open={cameraOn}
        onClose={() => setCameraOn(false)}
        readerId={scannerId}
        hint={scanPrompt ? `Scan ${scanPrompt}` : "Scan"}
        torchSupported={torchSupported}
        torchOn={torchOn}
        onToggleTorch={toggleTorch}
      />

      {action === "transfer" && transferMode === "partial" ? (
        <label className="block space-y-1 shrink-0">
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Qty</span>
          <input
            type="number"
            min="0"
            step="any"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
            placeholder="Qty to move"
          />
        </label>
      ) : null}

      {action === "transfer" && fromLive?.id && binLive?.id && transferMode === "partial" ? (
        <button
          type="button"
          onClick={addTransferLine}
          className="w-full h-9 shrink-0 rounded-lg border border-indigo-200 bg-indigo-50 text-[11px] font-black uppercase text-indigo-800 hover:bg-indigo-100"
        >
          Add pair
        </button>
      ) : null}

      {action === "relieve" ? (
        <label className="block space-y-1 shrink-0">
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Qty (blank = all)</span>
          <input
            type="number"
            min="0"
            step="any"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            className="w-full h-9 rounded-lg border border-slate-200 px-3 text-sm"
            placeholder="Leave blank to relieve all"
          />
        </label>
      ) : null}

      <div className="shrink-0">
        <FormTextarea
          label="Remark (optional)"
          rows={2}
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          disabled={saving}
          placeholder="Enter remark"
        />
      </div>

      {/* Linked / Queued — hide when empty (no useless empty box) */}
      {lines.length > 0 ? (
        <div className="flex flex-col flex-1 min-h-0 border border-slate-200 rounded-xl overflow-hidden bg-white min-h-[100px]">
          <div className="shrink-0 flex items-center justify-between px-3 py-2 border-b border-slate-100 bg-slate-50">
            <p className="text-[10px] font-medium text-slate-500 uppercase">{queueTitle}</p>
            {!saving ? (
              <button
                type="button"
                onClick={() => setLines((p) => p.slice(0, -1))}
                className="text-[10px] font-semibold text-rose-500"
              >
                Remove last
              </button>
            ) : null}
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto px-2 py-1.5 space-y-1">
            {lines.map((L, idx) => (
              <div
                key={`${L.end_bin}-${L.start_bin || ""}-${L.lid || ""}-${idx}`}
                className="flex items-center gap-2 py-1.5 px-2 rounded-lg bg-slate-50 border border-slate-100"
              >
                <span className="text-[10px] text-slate-400 shrink-0">{lines.length - idx}.</span>
                <span className="font-mono text-[11px] font-semibold text-slate-800 truncate min-w-0">
                  {action === "transfer" || (L.start_bin && L.end_bin)
                    ? `${L.start_code || L.start_bin} → ${L.end_code || L.end_bin}${L.qty != null ? ` · ${L.qty}` : ""}`
                    : action === "location"
                      ? `${L.code || L.end_bin} → ${L.location_no || L.lid}`
                      : `${L.code || L.end_bin}${L.bin_role ? ` · ${L.bin_role}` : ""}`}
                </span>
                {!saving ? (
                  <button
                    type="button"
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="ml-auto text-slate-300 hover:text-rose-500 p-0.5 shrink-0"
                  >
                    <Trash2 size={13} />
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
