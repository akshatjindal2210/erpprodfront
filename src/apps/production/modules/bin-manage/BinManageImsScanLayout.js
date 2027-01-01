"use client";

import { Inbox, Loader2, MapPin, Package, Trash2 } from "lucide-react";
import SmartSelectInput from "@/ui/common/forms/SmartSelectInput";
import { useInputSettings } from "@/platform/hooks/input/useInputSettings";
import { rootCardMeta as binMeta } from "@/apps/production/lib/helpers/binManageHelper";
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
  assign: {
    hero: "border-sky-200 bg-sky-50/80",
    icon: "bg-sky-600",
    title: "text-sky-900",
    sub: "text-sky-800/80",
    slot: "border-sky-300 bg-white",
    slotLabel: "text-sky-800",
    slotTag: "text-sky-700",
    scanIcon: "text-sky-400",
    focus: "focus:ring-sky-500/20 focus:border-sky-500",
    cam: "bg-sky-600 border-sky-700 text-white",
    chip: "text-sky-700",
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
          {meta ? <p className="text-[11px] text-slate-600 mt-0.5 break-words">{meta}</p> : null}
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
  transferTo = null,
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
  splitMode,
  setSplitMode,
  binCount,
  setBinCount,
  qty,
  setQty,
  addTransferLine,
  showScanRow,
  scanPrompt,
  open,
  hydrating,
  processScan,
  fetchOptions,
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
  const input = useInputSettings({ enabled: open });
  const accent = ACCENT[action] || (action === "complete" ? ACCENT.relieve : ACCENT.transfer);
  const HeroIcon = hero.Icon || Package;
  const busy = scanning || saving;
  const binNeed = Number(binCount) || 0;
  const binsReady = action === "transfer" && transferTo !== "root" && Number(fromLive?.qty) > 0 && binNeed > 0 && lines.length === binNeed;
  const queueTitle = action === "transfer" && transferTo !== "root" && binNeed > 0
    ? `Bins (${lines.length} / ${binNeed})`
    : action === "assign" || action === "location" || action === "transfer"
      ? `Linked (${lines.length})`
      : `Queued (${lines.length})`;

  const removeLast = () => setLines((p) => p.slice(0, -1));

  /* ---------- Slot cards (top, always visible) ---------- */
  let slots = null;
  if (action === "location") {
    const binDone = Boolean(binLive?.id);
    slots = (
      <div className="shrink-0 grid grid-cols-2 gap-2.5">
        <SlotCard
          label="Root Card"
          Icon={Package}
          state={binDone ? "done" : "active"}
          value={binLive?.code}
          meta={binMeta(binLive)}
          emptyText="Scan Root Card first"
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
          emptyText={binDone ? `Scan location for ${binLive.code}` : "Scan Root Card first"}
          saving={saving}
          accent={accent}
          onClear={() => setLocationLive(null)}
        />
      </div>
    );
  } else if (action === "assign") {
    slots = (
      <div className="shrink-0 grid grid-cols-2 gap-2.5">
        <SlotCard
          label="Root Card"
          Icon={Package}
          state={fromLive?.id ? "done" : "active"}
          value={fromLive?.code}
          meta={binMeta(fromLive)}
          emptyText="Scan Root Card without a bin"
          saving={saving}
          accent={accent}
          onClear={() => setFromLive(null)}
        />
        <SlotCard
          label="Bin"
          Icon={Package}
          state={fromLive?.id ? "active" : "waiting"}
          emptyText={fromLive?.id ? `Scan empty bin for ${fromLive.code}` : "Scan Root Card first"}
          saving={saving}
          accent={accent}
        />
      </div>
    );
  } else if (action === "transfer") {
    const fromDone = Boolean(fromLive?.id);
    const toDone = Boolean(binLive?.id);
    slots = (
      <div className="shrink-0 grid grid-cols-2 gap-2.5">
        <SlotCard
          label="From Root Card"
          Icon={Package}
          state={fromDone ? "done" : "active"}
          value={fromLive?.code}
          meta={binMeta(fromLive)}
          emptyText="Scan Root Card"
          saving={saving}
          accent={accent}
          onClear={() => {
            setFromLive(null);
            setBinLive(null);
            setLines([]);
            setScanWhich("from");
          }}
        />
        <SlotCard
          label={transferTo === "root" ? "To Root Card" : "To Bin"}
          Icon={Package}
          state={toDone || binsReady ? "done" : fromDone ? "active" : "waiting"}
          value={binsReady ? `${binNeed} bins selected` : binLive?.code}
          meta={binsReady ? null : binMeta(binLive)}
          emptyText={fromDone ? (transferTo === "root" ? `From ${fromLive.code} → scan Root Card` : `From ${fromLive.code} → bin ${lines.length + 1} of ${binNeed || "?"}`) : "Scan Root Card first"}
          saving={saving}
          accent={accent}
          onClear={() => {
            setBinLive(null);
            if (transferTo !== "root") setLines([]);
            setScanWhich("to");
          }}
        />
      </div>
    );
  }

  const usedQty = lines.reduce((s, L) => s + (Number(L.qty) || 0), 0);
  const leftQty = Math.max(0, (Number(fromLive?.qty) || 0) - usedQty);
  const modeChip =
    action === "transfer" && fromLive?.id ? (
      <span className={`ml-auto shrink-0 rounded-lg border border-white/60 bg-white px-2 py-1 text-[10px] font-black uppercase tracking-wide ${accent.chip}`}>
        Left {leftQty}
      </span>
    ) : null;

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-2">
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

      {action === "transfer" && fromLive?.id && Number(fromLive.qty) > 0 ? (
        <div className="shrink-0 space-y-2">
          {transferTo !== "root" ? (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 ml-0.5 block">How many bins?</span>
              <input
                type="number"
                min="1"
                step="1"
                value={binCount}
                onChange={(e) => setBinCount(e.target.value)}
                className={`w-full h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm outline-none focus:ring-2 ${accent.focus}`}
                placeholder="How many bins"
              />
              {binNeed > 0 ? <span className="block text-[11px] font-semibold text-slate-500">Selected {lines.length} of {binNeed} bins</span> : null}
            </label>
          ) : null}
          {binsReady ? (
            <div className="grid grid-cols-2 gap-2">
              {["equal", "random"].map((mode) => (
                <button
                  key={mode}
                  type="button"
                  disabled={saving}
                  onClick={() => setSplitMode(mode)}
                  className={`h-10 rounded-xl border text-xs font-bold ${
                    splitMode === mode ? "border-indigo-300 bg-indigo-50 text-indigo-800" : "border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  {mode === "equal" ? "Same qty" : "Different qty"}
                </button>
              ))}
            </div>
          ) : null}
          {transferTo === "root" || (binsReady && splitMode === "equal") ? (
            <div className="flex items-end gap-2">
              <label className="flex-1 space-y-1.5">
                <span className="text-xs font-medium text-slate-600 ml-0.5 block">{transferTo === "root" ? "Qty to move" : "Qty on each bin"}</span>
                <input
                  type="number"
                  min="0"
                  max={transferTo === "root" ? Number(fromLive.qty) : Math.floor((Number(fromLive.qty) || 0) / Math.max(1, binNeed))}
                  step="1"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className={`w-full h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm outline-none focus:ring-2 ${accent.focus}`}
                  placeholder={transferTo === "root" ? "Qty for this Root Card" : "Same qty on each bin"}
                />
              </label>
              {transferTo === "root" && binLive?.id ? (
                <button
                  type="button"
                  onClick={addTransferLine}
                  disabled={saving}
                  className="h-11 px-4 shrink-0 rounded-xl border border-indigo-200 bg-indigo-50 text-xs font-bold uppercase text-indigo-800 hover:bg-indigo-100 disabled:opacity-40"
                >
                  Add
                </button>
              ) : null}
            </div>
          ) : null}
          {binsReady && splitMode === "equal" ? (
            <p className="text-[11px] font-semibold text-slate-500">
              {Number(qty) > 0
                ? `${binNeed} bins × ${qty} = ${binNeed * Number(qty)}${binNeed * Number(qty) > Number(fromLive.qty) ? ` · only ${fromLive.qty} on this Root Card` : ` · left ${Math.max(0, Number(fromLive.qty) - binNeed * Number(qty))}`}`
                : `Each bin will get the same qty. Total cannot be more than ${fromLive.qty}.`}
            </p>
          ) : null}
          {binsReady && splitMode === "random" ? (
            <p className="text-[11px] font-semibold text-slate-500">Type qty next to each bin. Total cannot be more than {fromLive.qty}.</p>
          ) : null}
        </div>
      ) : null}

      {/* Scan field */}
      {showScanRow ? (
        <SmartSelectInput
          key={`${action}-${scanPrompt}`}
          className="shrink-0"
          label={scanPrompt || "Code"}
          disabled={saving || hydrating}
          scanning={scanning}
          placeholder={`${input.enableDropdown ? "Select, scan or type" : "Scan or type"} ${String(scanPrompt || "code").toLowerCase()}`}
          enableDropdown={input.enableDropdown}
          enableType={input.enableType}
          enableLaser={input.enableLaser}
          enableQr={input.enableQr}
          laserActive={open && input.enableLaser}
          qrOn={cameraOn}
          onToggleQr={() => {
            if (cameraOn) return setCameraOn(false);
            void prepareQrScanSession().then((prep) => {
              if (prep.cameraOk) setCameraOn(true);
              else toast.error(prep.cameraDenied ? SCAN_SNACK_MSG.CAMERA_DENIED : SCAN_SNACK_MSG.CAMERA);
            });
          }}
          fetchService={fetchOptions}
          getByIdService={async (id) => ({ id, label: String(id) })}
          onSelect={(id) => id && void processScan(id)}
          onEnterCode={(v) => void processScan(v)}
        />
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

      {action !== "transfer" ? (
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
      ) : null}

      {/* Queued / Linked — always visible like Manage Tray */}
      <div className="flex flex-col flex-1 min-h-[120px] border border-slate-200 rounded-xl overflow-hidden bg-white">
        <div className="shrink-0 flex items-center justify-between px-3 py-2 border-b border-slate-100 bg-slate-50">
          <p className="text-[10px] font-medium text-slate-500 uppercase">
            {action === "transfer" && transferTo !== "root" && binNeed > 0
              ? `Selected bins ${lines.length} / ${binNeed}${usedQty > 0 ? ` · total ${usedQty}` : ""}`
              : queueTitle}
          </p>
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
                {action === "assign"
                  ? "No links yet — scan Root Card, then empty bin"
                  : action === "handover"
                  ? "No Root Cards yet — scan Root Cards to hand over"
                  : action === "complete"
                  ? "No Root Cards yet — scan Root Cards to complete"
                  : action === "relieve"
                  ? "No Root Cards yet — scan Root Cards to relieve"
                  : action === "location"
                    ? "No links yet — scan Root Card, then location"
                    : transferTo === "root"
                      ? "No move yet — scan Root Card, enter qty, then scan destination Root Card"
                      : "No bins yet. Enter how many bins, then select that many empty bins."}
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
                    {action === "transfer" && transferTo !== "root" ? (
                      <>
                        <span className={`truncate ${accent.chip}`}>{L.end_code || L.end_bin}</span>
                        {binsReady && splitMode === "random" ? (
                          <input
                            type="number"
                            min="0"
                            step="1"
                            disabled={saving}
                            value={L.qty || ""}
                            onChange={(e) => {
                              const source = Number(fromLive?.qty) || 0;
                              setLines((prev) => {
                                const others = prev.reduce((sum, row, i) => (i === idx ? sum : sum + (Number(row.qty) || 0)), 0);
                                const next = Math.min(Math.max(0, Math.floor(Number(e.target.value) || 0)), Math.max(0, source - others));
                                return prev.map((row, i) => (i === idx ? { ...row, qty: next } : row));
                              });
                            }}
                            className="ml-auto w-24 h-8 shrink-0 rounded-lg border border-slate-200 bg-white px-2 text-right text-[11px] font-bold outline-none focus:border-indigo-500"
                            placeholder="Qty"
                          />
                        ) : (
                          <span className="ml-auto text-slate-500 shrink-0">{Number(L.qty) > 0 ? `Qty ${L.qty}` : binsReady ? "Qty pending" : ""}</span>
                        )}
                      </>
                    ) : action === "transfer" || (L.start_bin && L.end_bin) ? (
                      <>
                        <span className="text-slate-600 truncate">{L.start_code || L.start_bin}</span>
                        <span className="text-slate-300 shrink-0">→</span>
                        <span className={`truncate ${accent.chip}`}>{L.end_code || L.end_bin}</span>
                        {Number(L.qty) > 0 ? <span className="text-slate-500 shrink-0">· {L.qty}</span> : null}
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
                        <span className="min-w-0">
                          <span className="block text-slate-800 truncate">{L.code || L.end_bin}</span>
                          {L.meta ? <span className="block font-sans text-[10px] font-medium text-slate-500">{L.meta}</span> : null}
                        </span>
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

      {action === "transfer" ? (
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
      ) : null}
    </div>
  );
}
