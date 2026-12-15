"use client";

/**
 * Desktop: SearchableSelect — pick or type/Enter.
 * Phone: scan/type (Laser/QR).
 * Full-width rows only — Input before Target Qty, Output last. Hide if not needed.
 */

import { useCallback, useRef } from "react";
import { toast } from "react-toastify";
import SmartSelectInput from "@/ui/common/forms/SmartSelectInput";
import { useInputSettings } from "@/platform/hooks/input/useInputSettings";
import { entryService } from "@/apps/production/lib/services/entry";
import { assertBinFreeForJc, assertStartBinHasQty, assertTrayEligibleForPe } from "./entryBinLedger";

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
  const oneBinLocked = bins.length === 1;
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-2 py-1">
        <p className="min-w-0 truncate text-[9px] font-bold uppercase tracking-wide text-slate-400">
          {title}
          {showQty && twoBins ? <span className="ml-1.5 font-semibold normal-case tracking-normal text-slate-400">· type 1 → other auto</span> : null}
          {showQty && oneBinLocked ? <span className="ml-1.5 font-semibold normal-case tracking-normal text-slate-400">· = OK qty</span> : null}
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
          const label = String(b.code || "").trim() || (b.id ? `#${b.id}` : "—");
          return (
            <div key={b.id} className="flex items-center gap-1.5 px-2 py-1 hover:bg-slate-50/80">
              <span className="w-3.5 shrink-0 text-[9px] font-bold tabular-nums text-slate-400">{idx + 1}</span>
              <p className="min-w-0 flex-1 truncate font-mono text-[11px] font-bold uppercase text-indigo-600">
                {label}
                {/* 1 bin locked: show like View — CODE  qty · kg */}
                {showQty && oneBinLocked && Number(b.ok_qty) > 0 ? (
                  <span className="ml-1 font-sans text-[9px] font-semibold normal-case text-slate-400">
                    {b.ok_qty}
                    {okKg != null ? ` · ${okKg}kg` : ""}
                  </span>
                ) : null}
                {!oneBinLocked && stock > 0 ? (
                  <span className="ml-1 font-sans text-[9px] font-semibold normal-case text-slate-400">
                    stock {stock}
                    {stockKg != null ? ` · ${stockKg}kg` : ""}
                  </span>
                ) : null}
              </p>
              {showQty && !oneBinLocked ? (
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

function BinFieldBlock({
  label,
  bins,
  role,
  jc,
  machine,
  run_proc,
  run_stage = null,
  excludeIds,
  saving,
  scanning,
  open,
  cameraOn,
  setCameraOn,
  inputSettings,
  showQty,
  mismatch,
  onQty,
  onRemove,
  onClear,
  onEqualSplit,
  onPick,
  onTypeEnter,
  gweight = null,
  /** Phone: single scan row (`part="scan"`) — avoid duplicate QR on Input/Output blocks. */
  showPicker = true,
}) {
  const excludeRef = useRef(excludeIds);
  excludeRef.current = excludeIds;
  const gweightRef = useRef(gweight);
  gweightRef.current = gweight;

  const fetchBins = useCallback(
    async ({ search = "", limit = 50 } = {}) => {
      if (!jc) return { data: [], total: 0 };
      const res = await entryService.getBinOptions({
        jc,
        machine,
        role,
        run_proc,
        run_stage,
        search,
        limit: Math.min(80, Math.max(1, Number(limit) || 50)),
      });
      const raw = Array.isArray(res?.data) ? res.data : [];
      const exclude = new Set((excludeRef.current || []).map((id) => Number(id)));
      const gw = Number(gweightRef.current);
      const data = raw
        .filter((r) => !exclude.has(Number(r.id)))
        .map((r) => {
          // Enrich dropdown kg from form gweight (API skips IMS for speed).
          if (!(Number(r.qty) > 0) || !(gw > 0) || r.kg != null) return r;
          const kg = qtyKg(gw, r.qty);
          if (kg == null) return r;
          const code = String(r.code || "").trim() || `BIN ${r.id}`;
          return {
            ...r,
            kg,
            label: r.group === "same_jc" ? `${code} · ${r.qty} · ${kg} kg` : r.label,
          };
        });
      return { data, total: data.length };
    },
    [jc, machine, role, run_proc, run_stage]
  );

  return (
    <div className="w-full space-y-1">
      {showPicker ? (
        <SmartSelectInput
          label={label}
          disabled={saving}
          scanning={scanning}
          placeholder={inputSettings?.enableDropdown ? "Select, search, or type bin…" : "Scan or type bin…"}
          enableDropdown={inputSettings?.enableDropdown}
          enableType={inputSettings?.enableType}
          enableLaser={inputSettings?.enableLaser}
          enableQr={inputSettings?.enableQr}
          laserActive={open && inputSettings?.enableLaser}
          qrOn={cameraOn}
          onToggleQr={setCameraOn ? () => setCameraOn(!cameraOn) : undefined}
          preserveApiOrder
          fetchService={fetchBins}
          getByIdService={async (id) => ({ id, label: String(id) })}
          onSelect={(_id, row) => {
            if (row?.id) onPick(row);
          }}
          onEnterCode={(q) => onTypeEnter?.(q)}
        />
      ) : bins?.length ? (
        <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">{label}</p>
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
  run_proc,
  run_stage = null,
  prev_stage = null,
  onAddInput,
  onAddOutput,
  inputEnabled,
  outputEnabled,
  gweight = null,
}) {
  const inputSettings = useInputSettings({ enabled: open });
  const isTransfer = binMode === "transfer";
  const showHeader = part === "all" || part === "header";
  const showInput = inputEnabled && (part === "all" || part === "input");
  const showOutput = outputEnabled && (part === "all" || part === "output");
  const showScan = isPhone && part === "scan";
  const okKg = qtyKg(gweight, entryOkQty);
  const binKg = qtyKg(gweight, binOkSum);

  const pickInput = (bin) => {
    if (!inputEnabled) return;
    try {
      assertTrayEligibleForPe(bin, { jc, role: "input", run_proc, run_stage, prev_stage });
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
      assertTrayEligibleForPe(bin, { jc, role: "output", run_proc, run_stage, prev_stage });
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
          bins={inputBins}
          role="input"
          jc={jc}
          machine={machine}
          run_proc={run_proc}
          run_stage={run_stage}
          excludeIds={inputBins.map((b) => b.id)}
          saving={saving}
          scanning={scanning}
          open={open}
          cameraOn={cameraOn}
          setCameraOn={setCameraOn}
          inputSettings={inputSettings}
          showQty={showBinQtyInputs}
          mismatch={binOkMismatch}
          gweight={gweight}
          onQty={(id, v) => setBinQty("in", id, v)}
          onRemove={removeInputBin}
          onClear={clearInputBins}
          onEqualSplit={onEqualSplit}
          onPick={pickInput}
          onTypeEnter={(v) => onScanEnter(v, { forceTarget: "start_bin" })}
          showPicker={!isPhone}
        />
      ) : null}

      {showOutput ? (
        <BinFieldBlock
          label="Output bin"
          bins={outputBins}
          role="output"
          jc={jc}
          machine={machine}
          run_proc={run_proc}
          run_stage={run_stage}
          excludeIds={[...outputBins, ...inputBins].map((b) => b.id)}
          saving={saving}
          scanning={scanning}
          open={open}
          cameraOn={cameraOn}
          setCameraOn={setCameraOn}
          inputSettings={inputSettings}
          showQty={showBinQtyInputs}
          mismatch={binOkMismatch}
          gweight={gweight}
          onQty={(id, v) => setBinQty("out", id, v)}
          onRemove={removeOutputBin}
          onClear={clearOutputBins}
          onEqualSplit={onEqualSplit}
          onPick={pickOutput}
          onTypeEnter={(v) => onScanEnter(v, { forceTarget: "end_bin" })}
          showPicker={!isPhone}
        />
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
          <SmartSelectInput
            label=""
            disabled={saving || !scanTargetEnabled}
            scanning={scanning}
            placeholder={scanTargetEnabled ? phoneScanHint : "Complete previous bin first…"}
            enableDropdown={false}
            enableType={inputSettings.enableType}
            enableLaser={inputSettings.enableLaser}
            enableQr={inputSettings.enableQr}
            laserActive={open && inputSettings.enableLaser && scanTargetEnabled}
            qrOn={cameraOn}
            onToggleQr={setCameraOn ? () => setCameraOn(!cameraOn) : undefined}
            onEnterCode={(v) => {
              if (!scanTargetEnabled || saving) return;
              void onScanEnter(v);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
