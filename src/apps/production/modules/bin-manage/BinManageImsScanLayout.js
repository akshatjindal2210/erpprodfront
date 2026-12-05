"use client";

import { CameraOff, Inbox, Loader2, MapPin, Package, QrCode, ScanLine, Trash2 } from "lucide-react";
import LaserScanField from "@/ui/common/scan/LaserScanField";
import ScanEnterInput from "@/ui/common/scan/ScanEnterInput";
import QrScannerOverlay from "@/ui/common/scan/QrScannerOverlay";
import FormTextarea from "@/ui/common/forms/FormTextarea";

/** Per-action accent (same feel as IMS Manage Tray: Receive = emerald, Reassign = indigo). */
const ACCENT = {
  location: {
    hero: "border-amber-200 bg-amber-50/80",
    icon: "bg-amber-600",
    title: "text-amber-900",
    sub: "text-amber-800/80",
    slot: "border-amber-300 bg-white",
    slotLabel: "text-amber-800",
    slotTag: "text-amber-700",
    scanIcon: "text-amber-400",
    focus: "focus:ring-amber-500/20 focus:border-amber-500",
    cam: "bg-amber-600 border-amber-700 text-white",
    chip: "text-amber-700",
  },
  relieve: {
    hero: "border-emerald-200 bg-emerald-50/80",
    icon: "bg-emerald-600",
    title: "text-emerald-900",
    sub: "text-emerald-800/80",
    slot: "border-emerald-300 bg-white",
    slotLabel: "text-emerald-800",
    slotTag: "text-emerald-700",
    scanIcon: "text-emerald-400",
    focus: "focus:ring-emerald-500/20 focus:border-emerald-500",
    cam: "bg-emerald-600 border-emerald-700 text-white",
    chip: "text-emerald-700",
  },
  transfer: {
    hero: "border-indigo-200 bg-indigo-50/80",
    icon: "bg-indigo-600",
    title: "text-indigo-900",
    sub: "text-indigo-800/80",
    slot: "border-indigo-300 bg-white",
    slotLabel: "text-indigo-800",
    slotTag: "text-indigo-700",
    scanIcon: "text-indigo-400",
    focus: "focus:ring-indigo-500/20 focus:border-indigo-500",
    cam: "bg-indigo-600 border-indigo-700 text-white",
    chip: "text-indigo-700",
  },
};

function binMeta(bin) {
  if (!bin) return null;
  const parts = [];
  if (bin.pjobcardno) parts.push(`JC ${bin.pjobcardno}`);
  if (bin.qty != null && Number(bin.qty) > 0) parts.push(`Qty ${Number(bin.qty)}`);
  if (bin.location_no) parts.push(`Loc ${bin.location_no}`);
  return parts.length ? parts.join(" · ") : null;
}

/**
 * One slot card (From / To) — same as Manage Tray Reassign.
 * state: "done" (value scanned) | "active" (scan now) | "waiting" (next)
 */
function SlotCard({ label, Icon, state, value, meta, emptyText, onClear, saving, accent }) {
  const box =
    state === "active" ? accent.slot : state === "done" ? "border-slate-200 bg-white" : "border-slate-200 bg-slate-50";
  return (
    <div className={`rounded-xl border p-3 min-w-0 ${box}`}>
      <div className="flex items-center justify-between mb-1.5 gap-2">
        <span
          className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
            state === "active" ? accent.slotLabel : state === "done" ? "text-slate-700" : "text-slate-500"
          }`}
        >
          <Icon size={13} /> {label}
        </span>
        {state === "done" && onClear ? (
          <button
            type="button"
            disabled={saving}
            onClick={onClear}
            className="text-[10px] font-semibold text-slate-400 hover:text-rose-600"
          >
            Clear
          </button>
        ) : (
          <span className={`text-[9px] font-semibold uppercase ${state === "active" ? accent.slotTag : "text-slate-400"}`}>
            {state === "active" ? "Active" : state === "done" ? "Done" : "Next"}
          </span>
        )}
      </div>
      {state === "done" ? (
        <>
          <p className="text-base font-bold font-mono text-slate-900 truncate">{value || "—"}</p>
          {meta ? <p className="text-[11px] text-slate-600 mt-0.5 truncate">{meta}</p> : null}
        </>
      ) : (
        <p className={`text-[11px] ${state === "active" ? "text-slate-600" : "text-slate-400"}`}>{emptyText}</p>
      )}
    </div>
  );
}

/**
 * Bin Manage scan UI (Location / Relieve / Transfer) — mirrors IMS Manage Tray:
 * big hero (what to scan) → From/To slot cards → scan field → qty/remark → queued list.
 */
export default function BinManageImsScanLayout({
  action,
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
  const accent = ACCENT[action] || ACCENT.transfer;
  const HeroIcon = hero.Icon || Package;
  const busy = scanning || saving;
  const queueTitle = action === "location" || action === "transfer" ? `Linked (${lines.length})` : `Queued (${lines.length})`;

  const removeLast = () => setLines((p) => p.slice(0, -1));

  /* ---------- Slot cards (top, always visible) ---------- */
  let slots = null;
  if (action === "location") {
    const binDone = Boolean(binLive?.id);
    slots = (
      <div className="shrink-0 grid grid-cols-2 gap-2.5">
        <SlotCard
          label="Bin"
          Icon={Package}
          state={binDone ? "done" : "active"}
          value={binLive?.code}
          meta={binMeta(binLive)}
          emptyText="Scan bin first"
          saving={saving}
          accent={accent}
          onClear={() => {
            setBinLive(null);
            setLocationLive(null);
          }}
        />
        <SlotCard
          label="Location"
          Icon={MapPin}
          state={locationLive?.location_id ? "done" : binDone ? "active" : "waiting"}
          value={locationLive?.location_no}
          emptyText={binDone ? `Scan location for ${binLive.code}` : "Scan bin first"}
          saving={saving}
          accent={accent}
          onClear={() => setLocationLive(null)}
        />
      </div>
    );
  } else if (action === "transfer") {
    const fromDone = Boolean(fromLive?.id);
    const toDone = Boolean(binLive?.id);
    slots = (
      <div className="shrink-0 grid grid-cols-2 gap-2.5">
        <SlotCard
          label="From bin"
          Icon={Package}
          state={fromDone ? "done" : "active"}
          value={fromLive?.code}
          meta={binMeta(fromLive)}
          emptyText="Scan start bin"
          saving={saving}
          accent={accent}
          onClear={() => {
            setFromLive(null);
            setBinLive(null);
            setScanWhich("from");
          }}
        />
        <SlotCard
          label="To bin"
          Icon={Package}
          state={toDone ? "done" : fromDone ? "active" : "waiting"}
          value={binLive?.code}
          meta={binMeta(binLive)}
          emptyText={fromDone ? `Move ${fromLive.code} → scan end bin` : "Scan start bin first"}
          saving={saving}
          accent={accent}
          onClear={() => {
            setBinLive(null);
            setScanWhich("to");
          }}
        />
      </div>
    );
  }

  const modeChip =
    action === "transfer" && (transferMode === "partial" || transferMode === "full") ? (
      <span
        className={`ml-auto shrink-0 rounded-lg border border-white/60 bg-white px-2 py-1 text-[10px] font-black uppercase tracking-wide ${accent.chip}`}
      >
        {transferMode}
      </span>
    ) : null;

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-3">
      {/* Hero — what to scan now */}
      <div className={`shrink-0 rounded-xl border px-4 py-4 flex items-center gap-3 ${accent.hero}`}>
        <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-white shrink-0 ${accent.icon}`}>
          {busy ? <Loader2 size={22} className="animate-spin" /> : <HeroIcon size={22} />}
        </div>
        <div className="min-w-0">
          <p className={`text-xl font-bold leading-tight ${accent.title}`}>{hero.title}</p>
          {hero.sub ? <p className={`text-[11px] mt-0.5 truncate ${accent.sub}`}>{hero.sub}</p> : null}
        </div>
        {modeChip}
      </div>

      {slots}

      {/* Scan field */}
      {showScanRow ? (
        <div className="shrink-0 flex items-end gap-2">
          <div className="flex-1 space-y-1.5">
            <label className="text-xs font-medium text-slate-600 ml-0.5 block">{scanPrompt || "Code"}</label>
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
                  <Loader2 size={16} className={`absolute left-3 top-1/2 -translate-y-1/2 animate-spin ${accent.scanIcon}`} />
                ) : (
                  <ScanLine size={16} className={`absolute left-3 top-1/2 -translate-y-1/2 ${accent.scanIcon}`} />
                )}
                <ScanEnterInput
                  key={`${action}-${scanPrompt}`}
                  ref={inputRef}
                  placeholder={`Scan or type ${String(scanPrompt || "code").toLowerCase()}`}
                  onEnter={(v) => void processScan(v)}
                  className={`w-full h-11 pl-10 pr-4 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono outline-none focus:ring-2 ${accent.focus}`}
                />
              </div>
            )}
            {!showLaser && !keyboardType && <p className="text-xs text-slate-500">Enable scanner in Settings.</p>}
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
                cameraOn ? "bg-rose-50 border-rose-200 text-rose-600" : accent.cam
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
        hint={scanPrompt ? `Scan ${scanPrompt.toLowerCase()} QR` : "Scan QR"}
        torchSupported={torchSupported}
        torchOn={torchOn}
        onToggleTorch={toggleTorch}
      />

      {action === "transfer" && transferMode === "partial" ? (
        <div className="shrink-0 flex items-end gap-2">
          <label className="flex-1 space-y-1.5">
            <span className="text-xs font-medium text-slate-600 ml-0.5 block">Qty to move</span>
            <input
              type="number"
              min="0"
              step="any"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className={`w-full h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm outline-none focus:ring-2 ${accent.focus}`}
              placeholder="Enter qty"
            />
          </label>
          {fromLive?.id && binLive?.id ? (
            <button
              type="button"
              onClick={addTransferLine}
              disabled={saving}
              className="h-11 px-4 shrink-0 rounded-xl border border-indigo-200 bg-indigo-50 text-xs font-bold uppercase text-indigo-800 hover:bg-indigo-100 disabled:opacity-40"
            >
              Add pair
            </button>
          ) : null}
        </div>
      ) : null}

      {action === "relieve" ? (
        <label className="block space-y-1.5 shrink-0">
          <span className="text-xs font-medium text-slate-600 ml-0.5 block">Qty (blank = all)</span>
          <input
            type="number"
            min="0"
            step="any"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            className={`w-full h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm outline-none focus:ring-2 ${accent.focus}`}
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

      {/* Queued / Linked — always visible like Manage Tray */}
      <div className="flex flex-col flex-1 min-h-[120px] border border-slate-200 rounded-xl overflow-hidden bg-white">
        <div className="shrink-0 flex items-center justify-between px-3 py-2 border-b border-slate-100 bg-slate-50">
          <p className="text-[10px] font-medium text-slate-500 uppercase">{queueTitle}</p>
          {lines.length > 0 && !saving ? (
            <button type="button" onClick={removeLast} className="text-[10px] font-semibold text-rose-500">
              Remove last
            </button>
          ) : null}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-2 py-1.5 space-y-1">
          {lines.length === 0 ? (
            <div className="text-center py-8">
              {action === "relieve" ? (
                <Inbox size={22} className="mx-auto text-slate-200 mb-2" />
              ) : action === "location" ? (
                <MapPin size={22} className="mx-auto text-slate-200 mb-2" />
              ) : (
                <Package size={22} className="mx-auto text-slate-200 mb-2" />
              )}
              <p className="text-[11px] text-slate-400">
                {action === "relieve"
                  ? "No bins yet — scan bins to relieve"
                  : action === "location"
                    ? "No links yet — scan bin, then location"
                    : "No moves yet — scan start bin, then end bin"}
              </p>
            </div>
          ) : (
            [...lines]
              .map((L, idx) => ({ L, idx }))
              .reverse()
              .map(({ L, idx }) => (
                <div
                  key={`${L.end_bin}-${L.start_bin || ""}-${L.lid || ""}-${idx}`}
                  className="flex items-center gap-2 py-1.5 px-2 rounded-lg bg-slate-50 border border-slate-100"
                >
                  <span className="text-[10px] text-slate-400 shrink-0">{idx + 1}.</span>
                  <div className="flex items-center gap-1.5 min-w-0 flex-1 font-mono text-[11px] font-semibold">
                    {action === "transfer" || (L.start_bin && L.end_bin) ? (
                      <>
                        <span className="text-slate-600 truncate">{L.start_code || L.start_bin}</span>
                        <span className="text-slate-300 shrink-0">→</span>
                        <span className={`truncate ${accent.chip}`}>{L.end_code || L.end_bin}</span>
                        {L.qty != null ? <span className="text-slate-500 shrink-0">· {L.qty}</span> : null}
                      </>
                    ) : action === "location" ? (
                      <>
                        <span className="text-slate-700 truncate">{L.code || L.end_bin}</span>
                        <span className="text-slate-300 shrink-0">→</span>
                        <MapPin size={11} className={`shrink-0 ${accent.chip}`} />
                        <span className={`truncate ${accent.chip}`}>{L.location_no || L.lid}</span>
                      </>
                    ) : (
                      <>
                        <Package size={12} className={`shrink-0 ${accent.chip}`} />
                        <span className="text-slate-800 truncate">{L.code || L.end_bin}</span>
                      </>
                    )}
                  </div>
                  {!saving ? (
                    <button
                      type="button"
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-300 hover:text-rose-500 p-0.5 shrink-0"
                    >
                      <Trash2 size={13} />
                    </button>
                  ) : null}
                </div>
              ))
          )}
        </div>
      </div>
    </div>
  );
}
