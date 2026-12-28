"use client";

import { useState } from "react";
import { CameraOff, Loader2, QrCode, ScanLine } from "lucide-react";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import ScanEnterInput from "@/ui/common/scan/ScanEnterInput";
import LaserScanField from "@/ui/common/scan/LaserScanField";
import { getScanInputPlaceholder } from "@/platform/utils/device/deviceScanSettings";

const NO_METHOD_MSG =
  "No input method is enabled. Turn on PE dropdown in Production app settings, or Scan/Type in device settings.";

/**
 * Type + optional dropdown + scan (laser / QR) — driven by useInputSettings flags.
 */
export default function SmartSelectInput({
  label = "",
  required = false,
  disabled = false,
  scanning = false,
  placeholder = "Search or type…",
  dataKey = "id",
  labelKey = "label",
  subLabelKey = "",
  value = null,
  onSelect,
  onEnterCode,
  fetchService,
  getByIdService,
  preserveApiOrder = true,
  labelOnlyDisplay = false,
  enableDropdown = false,
  enableType = true,
  enableLaser = false,
  enableQr = false,
  laserActive = false,
  qrOn = false,
  onToggleQr,
  className = "",
  getOptionClassName,
  isOptionDisabled,
  getOptionDisabledLabel,
  getOptionBadges,
  getOptionStyle,
}) {
  const any = enableDropdown || enableType || enableLaser || enableQr;
  const [pickKey, setPickKey] = useState(0);

  const handleEnter = (raw) => {
    const q = String(raw || "").trim();
    if (!q || disabled || scanning) return;
    onEnterCode?.(q);
    setPickKey((n) => n + 1);
  };

  if (!any) {
    return (
      <div className={`space-y-1 ${className}`}>
        {label ? (
          <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">
            {label}
            {required ? <span className="text-rose-500"> *</span> : null}
          </p>
        ) : null}
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">{NO_METHOD_MSG}</p>
      </div>
    );
  }

  const showPrimary = enableDropdown || enableType;

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && !enableDropdown ? (
        <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">
          {label}
          {required ? <span className="text-rose-500"> *</span> : null}
        </p>
      ) : null}

      {enableLaser ? (
        <LaserScanField active={laserActive && !disabled && !scanning} onScanned={handleEnter} requireArmButton={false} />
      ) : null}

      {showPrimary ? (
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            {enableDropdown ? (
              <SearchableSelect
                key={`smart-pick-${pickKey}`}
                label={enableDropdown ? label : ""}
                required={required}
                value={value}
                onChange={(id, row) => {
                  if (disabled) return;
                  onSelect?.(id, row);
                  setPickKey((n) => n + 1);
                }}
                dataKey={dataKey}
                labelKey={labelKey}
                subLabelKey={subLabelKey}
                placeholder={placeholder}
                disabled={disabled}
                preserveApiOrder={preserveApiOrder}
                labelOnlyDisplay={labelOnlyDisplay}
                fetchService={fetchService}
                getByIdService={getByIdService}
                onEnterSearch={enableType ? handleEnter : undefined}
                getOptionClassName={getOptionClassName}
                isOptionDisabled={isOptionDisabled}
                getOptionDisabledLabel={getOptionDisabledLabel}
                getOptionBadges={getOptionBadges}
                getOptionStyle={getOptionStyle}
              />
            ) : enableType ? (
              <div className={`relative ${disabled || scanning ? "pointer-events-none opacity-60" : ""}`}>
                {scanning ? (
                  <Loader2 size={16} className="absolute left-3 top-1/2 -translate-y-1/2 animate-spin text-indigo-400" />
                ) : (
                  <ScanLine size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-indigo-400" />
                )}
                <ScanEnterInput
                  placeholder={placeholder || getScanInputPlaceholder()}
                  onEnter={handleEnter}
                  className="w-full h-11 pl-10 pr-4 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
            ) : null}
          </div>
          {enableQr && onToggleQr ? (
            <button
              type="button"
              disabled={disabled || scanning}
              onClick={onToggleQr}
              className={`${showPrimary ? "w-12" : "flex-1"} h-11 shrink-0 rounded-xl border flex items-center justify-center disabled:opacity-40 ${
                qrOn ? "bg-rose-50 border-rose-200 text-rose-600" : "bg-indigo-600 border-indigo-700 text-white"
              }`}
              title="Camera QR"
            >
              {qrOn ? <CameraOff size={20} /> : scanning ? <Loader2 size={18} className="animate-spin" /> : <QrCode size={20} />}
            </button>
          ) : null}
        </div>
      ) : enableQr && onToggleQr ? (
        <button
          type="button"
          disabled={disabled || scanning}
          onClick={onToggleQr}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-indigo-700 bg-indigo-600 text-white disabled:opacity-40"
        >
          {qrOn ? <CameraOff size={20} /> : <QrCode size={20} />}
          <span className="text-xs font-bold uppercase">{qrOn ? "Close camera" : "Scan QR"}</span>
        </button>
      ) : null}
    </div>
  );
}