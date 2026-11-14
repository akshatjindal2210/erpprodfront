"use client";

import { useRef } from "react";
import QRCode from "react-qr-code";
import { toast } from "react-toastify";
import { Printer, Download, Hash, MapPin, Package } from "lucide-react";
import Drawer from "@/ui/primitives/Drawer";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { buildLocationLabelDataUrlFromSvg, downloadLocationLabelDataUrl, getLocationQrValue, printLocationLabelDataUrls } from "@/apps/rmstore/lib/helpers/locationQrLabel";
import {
  formatProductionRule,
  getProductionLocationCode,
  parseProductionAreaTag,
} from "./productionLocationDisplay";

export default function LocationQRDrawer({ isOpen, onClose, data }) {
  const qrRef = useRef();
  const canAccess = useCanAccess();
  const canPrint = canAccess("production_location_master", "view").allowed;

  if (!data) return null;

  const qrValue = getLocationQrValue(data);
  const locationCode = getProductionLocationCode(data) || "—";
  const locationDisplayText = locationCode === "—" ? "__" : locationCode;
  const area = parseProductionAreaTag(data) || "__";
  const zone = (data.row_no || data.shelf_no || "__").toString().toUpperCase();
  const number = data.rack_no ?? "__";
  const hasItems = Boolean(data.item_code || data.item_desc);
  const detailsText = String(data.location_description || "").trim();

  const handleExport = async (type = "download") => {
    if (!canPrint) {
      toast.info("Printing and downloading require view permission for the Location master.");
      return;
    }
    const svg = qrRef.current?.querySelector("svg");
    if (!svg) {
      toast.error("QR preview is not ready. Please try again.");
      return;
    }
    try {
      const dataUrl = await buildLocationLabelDataUrlFromSvg(svg, data);
      if (type === "download") {
        downloadLocationLabelDataUrl(data, dataUrl);
        toast.success("Label downloaded.");
      } else {
        const ok = printLocationLabelDataUrls([dataUrl]);
        if (!ok) {
          toast.error("Could not open the print window. Allow popups for this site.");
          return;
        }
        toast.success("Opening the print dialog…");
      }
    } catch (err) {
      toast.error(err?.message || "Could not export the QR label. Please try again.");
    }
  };

  return (
    <Drawer isOpen={isOpen} onClose={onClose} title="Location Details" maxWidth="max-w-md ">
      <div className="flex flex-col p-2 space-y-6 bg-white h-full font-sans">

        <div className="flex items-center gap-3 pb-4 border-b border-slate-100 shrink-0">
          {canPrint ? (
          <>
          <button
            type="button"
            onClick={() => void handleExport("print")}
            className="flex-1 h-12 flex items-center justify-center gap-2 bg-slate-900 text-white rounded-2xl font-bold text-sm shadow-lg shadow-slate-200 active:scale-95 transition-all"
          >
            <Printer size={18} /> Print Label
          </button>
          <button
            type="button"
            onClick={() => void handleExport("download")}
            title="Download label PNG"
            className="w-12 h-12 flex items-center justify-center border border-slate-200 text-slate-600 rounded-2xl hover:bg-slate-50 active:scale-95 transition-all shrink-0"
          >
            <Download size={20} />
          </button>
          </>
          ) : (
            <p className="text-[11px] font-semibold text-slate-500 px-1">View permission required to print or download labels.</p>
          )}
        </div>

        <div className="flex flex-col items-center justify-center py-10 bg-slate-50 border border-slate-100 rounded-3xl shadow-inner">
          <div ref={qrRef} className="p-4 bg-white border border-slate-200 rounded-2xl shadow-sm">
            <QRCode value={qrValue} size={200} level="H" />
          </div>
          <div className="mt-4 text-center">
            <h2 className="text-xl font-black text-slate-900 uppercase tracking-tight">
              {locationDisplayText}
            </h2>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mt-1">
              Area: {area} · Zone: {zone} · Number: {number}
            </p>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.3em] mt-1">
              Scan for full details
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="p-3 bg-white border border-slate-100 rounded-2xl shadow-sm col-span-2">
            <div className="flex items-center gap-2 text-slate-400 mb-1">
              <MapPin size={12} />
              <span className="text-[10px] font-bold uppercase tracking-wider">Location code</span>
            </div>
            <p className="text-sm font-bold text-slate-800 font-mono uppercase">{locationDisplayText}</p>
          </div>
          <div className="p-3 bg-white border border-slate-100 rounded-2xl shadow-sm">
            <div className="flex items-center gap-2 text-slate-400 mb-1">
              <Hash size={12} />
              <span className="text-[10px] font-bold uppercase tracking-wider">Area</span>
            </div>
            <p className="text-sm font-bold text-slate-800 uppercase font-mono">{area}</p>
          </div>
          <div className="p-3 bg-white border border-slate-100 rounded-2xl shadow-sm">
            <div className="flex items-center gap-2 text-slate-400 mb-1">
              <Hash size={12} />
              <span className="text-[10px] font-bold uppercase tracking-wider">Zone</span>
            </div>
            <p className="text-sm font-bold text-slate-800 uppercase">{zone}</p>
          </div>
          <div className="p-3 bg-white border border-slate-100 rounded-2xl shadow-sm col-span-2">
            <div className="flex items-center gap-2 text-slate-400 mb-1">
              <Hash size={12} />
              <span className="text-[10px] font-bold uppercase tracking-wider">Number</span>
            </div>
            <p className="text-sm font-bold text-slate-800">{number}</p>
          </div>
        </div>

        {hasItems ? (
          <div className="flex items-start gap-4 p-4 bg-slate-50/50 border border-slate-100 rounded-2xl">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 border border-indigo-100">
              <Package size={20} />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Linked item(s)</p>
              <p className="text-sm font-bold text-slate-800 whitespace-normal break-words leading-snug">{data.item_code || "__"}</p>
              {data.item_desc ? (
                <p className="text-[11px] text-slate-500 whitespace-normal break-words mt-0.5 leading-snug">{data.item_desc}</p>
              ) : null}
              <p className="text-[10px] font-semibold text-slate-500 mt-2 uppercase">{formatProductionRule(data.rule)}</p>
            </div>
          </div>
        ) : null}

        <div className="p-4 bg-slate-50/50 border border-slate-100 rounded-2xl">
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-tight mb-1">Location details</p>
          <p className="text-sm text-slate-700 whitespace-normal break-words leading-snug">{detailsText || "—"}</p>
        </div>
      </div>
    </Drawer>
  );
}
