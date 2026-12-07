"use client";

import { useCallback, useEffect, useState } from "react";
import { useDeviceScanSettings } from "@/platform/hooks/scan/useDeviceScanSettings";
import { entryService } from "@/apps/production/lib/services/entry";

const CACHE_KEY = "erp_pe_input_settings_v1";

function readCache() {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    return typeof p?.enable_dropdown_select === "boolean" ? p : null;
  } catch {
    return null;
  }
}

/**
 * Device scan (local) + app-wide dropdown flag (server).
 * Use on Production Entry pickers (coil, bin, …).
 */
export function useInputSettings({ enabled = true } = {}) {
  const device = useDeviceScanSettings();
  const cached = readCache();
  const [enableDropdown, setEnableDropdown] = useState(cached?.enable_dropdown_select === true);
  const [loading, setLoading] = useState(enabled && !cached);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await entryService.getInputSettings();
      const on = res?.data?.enable_dropdown_select === true;
      setEnableDropdown(on);
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ enable_dropdown_select: on }));
    } catch {
      /* keep last value */
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (enabled) void refresh();
  }, [enabled, refresh]);

  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === "erp_device_scan_settings" || e.key === CACHE_KEY) {
        if (e.key === CACHE_KEY) {
          const p = readCache();
          if (p) setEnableDropdown(p.enable_dropdown_select === true);
        }
        void refresh();
      }
    };
    const onPeSettings = () => {
      const p = readCache();
      if (p) setEnableDropdown(p.enable_dropdown_select === true);
      void refresh();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("erp-pe-input-settings", onPeSettings);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("erp-pe-input-settings", onPeSettings);
    };
  }, [refresh]);

  const enableType = device.keyboardType === true;
  const enableLaser = device.laserScan === true;
  const enableQr = device.showPhoneQr === true;
  const anyMethod = enableDropdown || enableType || enableLaser || enableQr;

  return {
    loading,
    refresh,
    enableDropdown,
    enableType,
    enableLaser,
    enableQr,
    anyMethod,
    laserScan: device.laserScan,
    keyboardType: device.keyboardType,
    showPhoneQr: device.showPhoneQr,
    setLaserScan: device.setLaserScan,
    setKeyboardType: device.setKeyboardType,
    setPhoneQrScan: device.setPhoneQrScan,
  };
}