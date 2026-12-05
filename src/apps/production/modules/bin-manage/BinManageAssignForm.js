"use client";

import { useEffect, useRef } from "react";
import { CameraOff, Loader2, Package, QrCode, ScanLine, X } from "lucide-react";
import LaserScanField from "@/ui/common/scan/LaserScanField";
import ScanEnterInput from "@/ui/common/scan/ScanEnterInput";
import QrScannerOverlay from "@/ui/common/scan/QrScannerOverlay";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import { PROCESS_STAGE, stageMeta } from "@/apps/engineering/modules/process-master/processStages";

const TONE = {
  sky: { box: "border-sky-200 bg-sky-50/80", icon: "bg-sky-600", title: "text-sky-900" },
  indigo: { box: "border-indigo-200 bg-indigo-50/80", icon: "bg-indigo-600", title: "text-indigo-900" },
  emerald: { box: "border-emerald-200 bg-emerald-50/80", icon: "bg-emerald-600", title: "text-emerald-900" },
};

function FieldRow({ label, value, onClear, saving, placeholder = "—" }) {
  return (
    <div className="space-y-1">
      <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</span>
      <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 min-h-[42px]">
        <p className={`text-sm font-mono font-bold truncate ${value ? "text-slate-800" : "text-slate-300"}`}>
          {value || placeholder}
        </p>
        {value && typeof onClear === "function" ? (
          <button
            type="button"
            disabled={saving}
            onClick={onClear}
            className="shrink-0 text-slate-400 hover:text-rose-500 disabled:opacity-40"
          >
            <X size={14} />
          </button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Simple Assign form — step by step:
 * Bin → Machine → JC (1 = auto, many = pick) → Process / End / Remark
 */
export default function BinManageAssignForm({
  hero,
  scanning,
  saving,
  firstBin,
  setFirstBin,
  binLive,
  setBinLive,
  machine,
  machineLabel,
  setMachine,
  setMachineLabel,
  setMachineJcList,
  jobCardNo,
  setJobCardNo,
  setProcStage,
  setBinSetType,
  procStage,
  machineJcList,
  onPickJc,
  setLines,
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
  const tone = TONE[hero.tone] || TONE.sky;
  const isMid = Number(procStage) === PROCESS_STAGE.MID;
  const autoJcRef = useRef("");

  // 1 JC → default auto-select
  useEffect(() => {
    if (!machine || jobCardNo || machineJcList.length !== 1) {
      if (!machine || jobCardNo) autoJcRef.current = "";
      return;
    }
    const only = String(machineJcList[0] || "").trim();
    const key = `${machine}:${only}`;
    if (!only || autoJcRef.current === key) return;
    autoJcRef.current = key;
    void (async () => {
      const ok = await onPickJc(only, machine);
      if (!ok) autoJcRef.current = "";
    })();
  }, [machine, jobCardNo, machineJcList, onPickJc]);

  const clearAll = () => {
    setFirstBin(null);
    setBinLive(null);
    setMachine(null);
    setMachineLabel("");
    setMachineJcList([]);
    setJobCardNo(null);
    setProcStage(null);
    setBinSetType(null);
    setLines([]);
    autoJcRef.current = "";
  };

  const clearMachine = () => {
    setMachine(null);
    setMachineLabel("");
    setMachineJcList([]);
    setJobCardNo(null);
    setProcStage(null);
    setBinSetType(null);
    setBinLive(null);
    setLines([]);
    autoJcRef.current = "";
  };

  const scanRow = showScanRow ? (
    <div className="space-y-1.5">
      <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
        {scanPrompt || "Scan"} <span className="text-rose-500">*</span>
      </span>
      <div className="flex items-end gap-2">
        {(showLaser || keyboardType) ? (
          <div className="flex-1 min-w-0 space-y-1.5">
            {showLaser ? (
              <LaserScanField
                active={open && showLaser && !saving && !hydrating}
                onScanned={(v) => void processScan(v)}
                keyboardInputRef={inputRef}
                requireArmButton={false}
              />
            ) : null}
            {keyboardType ? (
              <div className="relative">
                {scanning ? (
                  <Loader2 size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-indigo-400 animate-spin" />
                ) : (
                  <ScanLine size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-indigo-400" />
                )}
                <ScanEnterInput
                  key={`assign-${scanPrompt}`}
                  ref={inputRef}
                  placeholder={`Scan or type ${String(scanPrompt || "code").toLowerCase()}…`}
                  onEnter={(v) => void processScan(v)}
                  className="w-full h-11 pl-10 pr-4 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
            ) : null}
          </div>
        ) : !showPhoneQr ? (
          <p className="flex-1 text-xs text-slate-500">Enable scanner in Settings, or use camera.</p>
        ) : null}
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
            className={`${keyboardType || showLaser ? "w-12" : "flex-1"} h-11 shrink-0 rounded-xl border flex items-center justify-center gap-2 disabled:opacity-40 ${
              cameraOn ? "bg-rose-50 border-rose-200 text-rose-600" : "bg-indigo-600 border-indigo-700 text-white"
            }`}
            title="Camera QR"
          >
            {cameraOn ? <CameraOff size={20} /> : scanning ? <Loader2 size={18} className="animate-spin" /> : <QrCode size={20} />}
            {!keyboardType && !showLaser ? (
              <span className="text-xs font-bold uppercase">{cameraOn ? "Close" : "Scan QR"}</span>
            ) : null}
          </button>
        ) : null}
      </div>
    </div>
  ) : null;

  // Where to put the live scan row in the step stack
  const waitingBin = !firstBin?.id;
  const waitingMachine = Boolean(firstBin?.id && !machine);
  const waitingEnd = Boolean(firstBin?.id && machine && jobCardNo && isMid && !binLive?.id);

  return (
    <div className="space-y-3 pb-1">
      {/* Top tip */}
      <div className={`rounded-xl border px-3 py-3 flex items-center gap-2.5 ${tone.box}`}>
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0 ${tone.icon}`}>
          {scanning || saving ? <Loader2 size={18} className="animate-spin" /> : <Package size={18} />}
        </div>
        <div className="min-w-0">
          <p className={`text-lg font-bold leading-tight ${tone.title}`}>{hero.title}</p>
          {hero.sub ? <p className="text-[10px] text-slate-600 mt-0.5 truncate">{hero.sub}</p> : null}
        </div>
      </div>

      <QrScannerOverlay
        open={cameraOn}
        onClose={() => setCameraOn(false)}
        readerId={scannerId}
        hint={scanPrompt ? `Scan ${scanPrompt}` : "Scan"}
        torchSupported={torchSupported}
        torchOn={torchOn}
        onToggleTorch={toggleTorch}
      />

      {/* Step 1: Bin */}
      {waitingBin ? scanRow : null}
      {firstBin?.id ? (
        <FieldRow label="Bin" value={firstBin.code} saving={saving} onClear={clearAll} />
      ) : null}

      {/* Step 2: Machine — only after bin */}
      {waitingMachine ? scanRow : null}
      {firstBin?.id && machine ? (
        <FieldRow
          label="Machine"
          value={machineLabel || String(machine)}
          saving={saving}
          onClear={clearMachine}
        />
      ) : null}

      {/* Step 3: JC — only after machine (1 = auto, many = pick) */}
      {firstBin?.id && machine && !jobCardNo && machineJcList.length > 1 ? (
        <div className="space-y-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Job card</span>
          <div className="space-y-1.5">
            {machineJcList.map((no) => (
              <button
                key={no}
                type="button"
                onClick={() => void onPickJc(no, machine)}
                className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-left font-mono font-bold text-slate-800 hover:border-indigo-400"
              >
                {no}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {firstBin?.id && machine && !jobCardNo && !machineJcList.length ? (
        <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">
          No running JC on this machine.
        </p>
      ) : null}

      {firstBin?.id && machine && jobCardNo ? (
        <FieldRow
          label="Job card"
          value={jobCardNo}
          saving={saving}
          onClear={
            machineJcList.length > 1
              ? () => {
                  setJobCardNo(null);
                  setProcStage(null);
                  setBinSetType(null);
                  setBinLive(null);
                  setLines([]);
                  autoJcRef.current = "";
                }
              : undefined
          }
        />
      ) : null}

      {/* Step 4: Process / End / Remark — only after JC */}
      {firstBin?.id && machine && jobCardNo ? (
        <>
          {procStage != null ? (
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Process</span>
              <span className={`rounded-lg border px-2 py-1 text-[10px] font-bold uppercase ${stageMeta(procStage).tone}`}>
                {stageMeta(procStage).label}
              </span>
            </div>
          ) : null}

          {isMid ? (
            waitingEnd ? (
              scanRow
            ) : (
              <FieldRow
                label="End bin"
                value={binLive?.code}
                saving={saving}
                onClear={() => {
                  setBinLive(null);
                  setLines([]);
                }}
              />
            )
          ) : null}

          <FormTextarea
            label="Remark (optional)"
            rows={2}
            value={remark}
            onChange={(e) => setRemark(e.target.value)}
            disabled={saving}
            placeholder="Enter remark"
          />
        </>
      ) : null}
    </div>
  );
}
