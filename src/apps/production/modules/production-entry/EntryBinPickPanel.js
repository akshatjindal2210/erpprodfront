"use client";

/**
 * Desktop: SearchableSelect — pick or type/Enter.
 * Phone: scan/type (Laser/QR).
 * Full-width rows only — Input before Target Qty, Output last. Hide if not needed.
 */

import { useCallback, useState } from "react";
import { CameraOff, Loader2, QrCode, ScanLine } from "lucide-react";
import { toast } from "react-toastify";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import ScanEnterInput from "@/ui/common/scan/ScanEnterInput";
import LaserScanField from "@/ui/common/scan/LaserScanField";
import { entryService } from "@/apps/production/lib/services/entry";
import { assertBinFreeForJc, assertStartBinHasQty } from "./entryBinLedger";

function qtyKg(gweight, qty) {
  const q = Number(qty);
  const w = Number(gweight);
  if (!(q > 0) || !(w > 0) || !Number.isFinite(q) || !Number.isFinite(w)) return null;
  return Math.round(w * q * 1000) / 1000;
}

function BinChipList({
  bins,
  showQty,
  mismatch,
  onQty,
  onRemove,
  onClear,
  onEqualSplit,
  title,
  saving,
  allowEditList = true,
  gweight = null,
}) {
  if (!bins?.length) return null;
  const twoBins = bins.length === 2;
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-2 py-1">
        <p className="min-w-0 truncate text-[9px] font-bold uppercase tracking-wide text-slate-400">
          {title}
          {showQty && twoBins ? <span className="ml-1.5 font-semibold normal-case tracking-normal text-slate-400">· type 1 → other auto</span> : null}
        </p>
        <div className="flex items-center gap-2 shrink-0">
          {showQty && onEqualSplit && bins.length > 2 ? (
            <button
              type="button"
              disabled={saving}
              onClick={onEqualSplit}
              className="text-[9px] font-bold uppercase text-indigo-600 disabled:opacity-40"
              title="Split OK qty equally across bins"
            >
              Split
            </button>
          ) : null}
          {allowEditList && onClear ? (
            <button type="button" disabled={saving} onClick={onClear} className="text-[9px] font-bold uppercase text-rose-500 disabled:opacity-40">
              Clear
            </button>
          ) : null}
        </div>
      </div>
      <div className="divide-y divide-slate-100">
        {bins.map((b, idx) => {
          // live = tray stock; ok_qty = this entry share (editable). Don't show credited qty as stock.
          const stock = b.live != null ? Number(b.live) : Number(b.qty) || 0;
          const stockKg = b.kg != null ? Number(b.kg) : qtyKg(gweight, stock);
          const okKg = qtyKg(gweight, b.ok_qty);
          return (
            <div key={b.id} className="flex items-center gap-1.5 px-2 py-1 hover:bg-slate-50/80">
              <span className="w-3.5 shrink-0 text-[9px] font-bold tabular-nums text-slate-400">{idx + 1}</span>
              <p className="min-w-0 flex-1 truncate font-mono text-[11px] font-bold uppercase text-indigo-600">
                {b.code}
                {stock > 0 ? (
                  <span className="ml-1 font-sans text-[9px] font-semibold normal-case text-slate-400">
                    stock {stock}
                    {stockKg != null ? ` · ${stockKg}kg` : ""}
                  </span>
                ) : null}
              </p>
              {showQty ? (
                <div className="flex shrink-0 items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    placeholder="qty"
                    value={b.ok_qty ?? ""}
                    onChange={(e) => onQty(b.id, e.target.value)}
                    className={`h-7 w-[4.75rem] rounded border bg-white px-1.5 font-mono text-[11px] font-bold tabular-nums text-slate-800 outline-none focus:border-indigo-400 focus:ring-1 focus:ring-indigo-500/20 ${
                      mismatch ? "border-rose-400" : "border-slate-200"
                    }`}
                    title={twoBins ? "Type qty — other bin auto-adjusts to OK" : "OK share for this bin"}
                  />
                  {okKg != null ? (
                    <span className="w-14 shrink-0 text-right text-[9px] font-semibold tabular-nums text-slate-400">{okKg} kg</span>
                  ) : (
                    <span className="w-14 shrink-0" />
                  )}
                </div>
              ) : null}
              {allowEditList && onRemove ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => onRemove(b.id)}
                  className="flex h-6 w-6 shrink-0 items-center justify-center text-[10px] font-bold text-rose-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                  title="Remove"
                >
                  ✕
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DesktopBinSelect({ jc, machine, role, disabled, onPick, onTypeEnter, excludeIds = [] }) {
  const [pickKey, setPickKey] = useState(0);
  const fetchBins = useCallback(
    async ({ search = "" } = {}) => {
      if (!jc) return { data: [], total: 0 };
      const res = await entryService.getBinOptions({
        jc,
        machine,
        role,
        search,
        limit: 80,
      });
      const raw = Array.isArray(res?.data) ? res.data : [];
      const exclude = new Set((excludeIds || []).map((id) => Number(id)));
      const data = raw.filter((r) => !exclude.has(Number(r.id)));
      return { data, total: data.length };
    },
    [jc, machine, role, excludeIds]
  );

  return (
    <SearchableSelect
      key={`bin-pick-${role}-${pickKey}`}
      value={null}
      onChange={(_id, row) => {
        if (!row?.id) return;
        onPick(row);
        setPickKey((n) => n + 1);
      }}
      dataKey="id"
      labelKey="label"
      placeholder="Select, search, or type bin…"
      disabled={disabled}
      preserveApiOrder
      fetchService={fetchBins}
      getByIdService={async (id) => ({ id, label: String(id) })}
      onEnterSearch={(q) => {
        if (!q || disabled) return;
        onTypeEnter?.(q);
        setPickKey((n) => n + 1);
      }}
    />
  );
}

function BinFieldBlock({
  label,
  isPhone,
  bins,
  role,
  jc,
  machine,
  excludeIds,
  saving,
  showQty,
  mismatch,
  onQty,
  onRemove,
  onClear,
  onEqualSplit,
  onPick,
  onTypeEnter,
  gweight = null,
}) {
  return (
    <div className="w-full space-y-1">
      <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">{label}</p>
      {!isPhone ? (
        <DesktopBinSelect
          jc={jc}
          machine={machine}
          role={role}
          disabled={saving}
          excludeIds={excludeIds}
          onPick={onPick}
          onTypeEnter={onTypeEnter}
        />
      ) : null}
      <BinChipList
        bins={bins}
        title="Selected"
        showQty={showQty}
        mismatch={mismatch}
        saving={saving}
        gweight={gweight}
        onQty={onQty}
        onRemove={onRemove}
        onClear={onClear}
        onEqualSplit={onEqualSplit}
      />
      {isPhone && !bins?.length ? (
        <p className="rounded border border-dashed border-slate-200 bg-slate-50 px-2 py-1.5 text-[10px] text-slate-400">
          Scan or type below to add {role} bin
        </p>
      ) : null}
    </div>
  );
}

/**
 * @param {"all"|"header"|"input"|"output"|"scan"} [part="all"]
 *   Split placement: header+input before Target Qty; output last; scan with active part.
 */
export default function EntryBinPickPanel({
  part = "all",
  open,
  isPhone,
  saving,
  scanning,
  showLaser,
  showBinTypeInput,
  showPhoneQr,
  cameraOn,
  setCameraOn,
  binMode,
  processLabel,
  binNeedLabel,
  binScanLabel,
  phoneScanHint,
  phoneScanTarget,
  setPhoneScanTarget,
  inputBins,
  outputBins,
  showBinQtyInputs,
  binOkMismatch,
  entryOkQty = 0,
  binOkSum = 0,
  setBinQty,
  onEqualSplit,
  removeInputBin,
  removeOutputBin,
  clearInputBins,
  clearOutputBins,
  onScanEnter,
  jc,
  machine,
  onAddInput,
  onAddOutput,
  inputEnabled,
  outputEnabled,
  gweight = null,
}) {
  const isTransfer = binMode === "transfer";
  const showHeader = part === "all" || part === "header";
  const showInput = inputEnabled && (part === "all" || part === "input");
  const showOutput = outputEnabled && (part === "all" || part === "output");
  // Scan only on dedicated scan/all parts — not again under Input/Output (was doubling "Output bin" on phone).
  const showScan = isPhone && (part === "all" || part === "scan");
  const okKg = qtyKg(gweight, entryOkQty);
  const binKg = qtyKg(gweight, binOkSum);

  const pickInput = (bin) => {
    if (!inputEnabled) return;
    try {
      assertBinFreeForJc(bin, jc, "input");
      assertStartBinHasQty(bin);
      onAddInput(bin);
      if (isTransfer) setPhoneScanTarget("end_bin");
    } catch (err) {
      toast.error(err?.message || "Bin not free.");
    }
  };

  const pickOutput = (bin) => {
    if (!outputEnabled) return;
    try {
      assertBinFreeForJc(bin, jc, "output");
      onAddOutput(bin);
      if (isTransfer) setPhoneScanTarget("start_bin");
    } catch (err) {
      toast.error(err?.message || "Bin not free.");
    }
  };

  const scanTargetEnabled =
    phoneScanTarget === "end_bin" ? outputEnabled : phoneScanTarget !== "end_bin" ? inputEnabled : true;

  if (!showHeader && !showInput && !showOutput && !showScan) return null;

  return (
    <div className="w-full space-y-2" data-field={part === "output" ? "bin-out" : "bin"}>
      {showHeader ? (
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-[11px] text-slate-600">
            Process <span className="font-bold text-slate-800">{processLabel}</span>
            <span className="text-slate-400"> · </span>
            Need <span className="font-semibold text-slate-700">{binNeedLabel}</span>
          </p>
          {showBinQtyInputs ? (
            <p className={`text-[11px] font-semibold ${binOkMismatch ? "text-rose-600" : "text-slate-800"}`}>
              Bin {binOkSum}
              {binKg != null ? ` (${binKg} kg)` : ""} / OK {entryOkQty}
              {okKg != null ? ` (${okKg} kg)` : ""}
              {binOkMismatch ? " — must match" : " ✓"}
            </p>
          ) : null}
        </div>
      ) : null}

      {showInput ? (
        <BinFieldBlock
          label="Input bin"
          isPhone={isPhone}
          bins={inputBins}
          role="input"
          jc={jc}
          machine={machine}
          excludeIds={inputBins.map((b) => b.id)}
          saving={saving}
          showQty={showBinQtyInputs}
          mismatch={binOkMismatch}
          gweight={gweight}
          onQty={(id, v) => setBinQty("in", id, v)}
          onRemove={removeInputBin}
          onClear={clearInputBins}
          onEqualSplit={onEqualSplit}
          onPick={pickInput}
          onTypeEnter={(v) => onScanEnter(v, { forceTarget: "start_bin" })}
        />
      ) : null}

      {showOutput ? (
        <BinFieldBlock
          label="Output bin"
          isPhone={isPhone}
          bins={outputBins}
          role="output"
          jc={jc}
          machine={machine}
          excludeIds={[...outputBins, ...inputBins].map((b) => b.id)}
          saving={saving}
          showQty={showBinQtyInputs}
          mismatch={binOkMismatch}
          gweight={gweight}
          onQty={(id, v) => setBinQty("out", id, v)}
          onRemove={removeOutputBin}
          onClear={clearOutputBins}
          onEqualSplit={onEqualSplit}
          onPick={pickOutput}
          onTypeEnter={(v) => onScanEnter(v, { forceTarget: "end_bin" })}
        />
      ) : null}

      {!isPhone && showLaser && (showInput || showOutput || part === "all") ? (
        <LaserScanField active={open && showLaser && !saving && scanTargetEnabled} onScanned={(v) => void onScanEnter(v)} requireArmButton={false} />
      ) : null}

      {showScan ? (
        <div className="space-y-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
            Scan / type <span className="text-rose-500">*</span>
          </span>
          {isTransfer && inputEnabled && outputEnabled && (part === "all" || part === "scan") ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPhoneScanTarget("start_bin")}
                className={`h-8 flex-1 rounded-lg px-3 text-[11px] font-bold ${
                  phoneScanTarget !== "end_bin" ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                Scan Input
              </button>
              <button
                type="button"
                onClick={() => setPhoneScanTarget("end_bin")}
                className={`h-8 flex-1 rounded-lg px-3 text-[11px] font-bold ${
                  phoneScanTarget === "end_bin" ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                Scan Output
              </button>
            </div>
          ) : null}
          <div className="flex items-end gap-2">
            {showLaser || showBinTypeInput ? (
              <div className="flex-1 min-w-0 space-y-1.5">
                {showLaser ? (
                  <LaserScanField
                    active={open && showLaser && !saving && scanTargetEnabled}
                    onScanned={(v) => void onScanEnter(v)}
                    requireArmButton={false}
                  />
                ) : null}
                {showBinTypeInput ? (
                  <div className={`relative ${!scanTargetEnabled || saving ? "pointer-events-none opacity-60" : ""}`}>
                    {scanning ? (
                      <Loader2 size={16} className="absolute left-3 top-1/2 -translate-y-1/2 animate-spin text-indigo-400" />
                    ) : (
                      <ScanLine size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-indigo-400" />
                    )}
                    <ScanEnterInput
                      key={`bin-${binScanLabel}-${phoneScanTarget}-${part}`}
                      placeholder={scanTargetEnabled ? phoneScanHint : "Complete previous bin first…"}
                      onEnter={(v) => {
                        if (!scanTargetEnabled || saving) return;
                        void onScanEnter(v);
                      }}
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
                disabled={saving || scanning || !scanTargetEnabled}
                onClick={() => setCameraOn(!cameraOn)}
                className={`${showBinTypeInput || showLaser ? "w-12" : "flex-1"} h-11 shrink-0 rounded-xl border flex items-center justify-center gap-2 disabled:opacity-40 ${
                  cameraOn ? "bg-rose-50 border-rose-200 text-rose-600" : "bg-indigo-600 border-indigo-700 text-white"
                }`}
                title="Camera QR"
              >
                {cameraOn ? <CameraOff size={20} /> : scanning ? <Loader2 size={18} className="animate-spin" /> : <QrCode size={20} />}
                {!showBinTypeInput && !showLaser ? (
                  <span className="text-xs font-bold uppercase">{cameraOn ? "Close" : "Scan QR"}</span>
                ) : null}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
