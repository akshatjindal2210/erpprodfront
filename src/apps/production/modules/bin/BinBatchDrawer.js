"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Ban, Check, Download, Loader2, Printer, RotateCcw, Search, Trash2, X } from "lucide-react";
import { useEscapeKey } from "@/platform/hooks/system/useEscapeKey";
import { toast } from "react-toastify";
import { formatDateTime } from "@/platform/utils/core/utilHelper";
import Drawer from "@/ui/primitives/Drawer";
import OverlayModal from "@/ui/primitives/OverlayModal";
import ActionButton from "@/ui/primitives/ActionButton";
import PrintActionButton from "@/ui/primitives/PrintActionButton";
import DataTable from "@/ui/primitives/DataTable";
import { binService } from "@/apps/production/lib/services/bin";
import { getBinEffectiveStatus, getBinStatusMeta, isBinApproved, isBinDeleted, isBinHeld, isBinInUse, isBinPrintable, isBinUsable, sortBinsAsc } from "@/apps/production/lib/helpers/binHelper";
import { runBinLabelBulkExport } from "@/apps/production/lib/helpers/binQrLabel";
import { nextSortParams, sortRowsByKey } from "@/ui/common/list/clientListSearch";
import { OK_INPUT } from "@/ui/common/Constants";

const IMS_BTN = "rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none";
const IMS_OUT = "rounded-none h-9 bg-white text-[11px] font-bold uppercase px-4 border border-slate-300 shadow-none";
const IMS_DANGER = "rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none";
/** ActionButton fades disabled controls to 40% opacity — keep drawer toolbar readable. */
const BTN_NO_FADE = "disabled:!opacity-100";
const CHECK = "h-3.5 w-3.5 shrink-0 rounded border-slate-300 accent-indigo-600";
const badge = (text, cls) => <span className={`px-2 py-0.5 text-[9px] font-black uppercase border ${cls}`}>{text}</span>;
const countLabel = (base, n) => (n ? `${base} (${n})` : base);

function binSearchParts(row) {
  const status = getBinEffectiveStatus(row);
  const meta = getBinStatusMeta(status);
  return [
    row?.code,
    status,
    meta.label,
    row?.updated_by_name,
    row?.updated_by_name ? formatDateTime(row?.updated_at) : "",
  ]
    .map((v) => String(v || "").trim())
    .filter(Boolean);
}

function rowMatchesSearch(row, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  const token = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const word = new RegExp(`(^|[^a-z0-9])${token}`);
  return binSearchParts(row).some((part) => {
    const p = part.toLowerCase();
    return p === q || p.startsWith(q) || word.test(p);
  });
}

function ConfirmDialog({ title, subtitle, body, busy, confirmLabel, busyLabel = "Saving...", confirmClass, onClose, onConfirm, icon: Icon = AlertTriangle, iconWrap = "bg-slate-50 border-slate-200", iconClass = "text-slate-600" }) {
  return (
    <OverlayModal open zIndex={1150} onBackdropClick={() => !busy && onClose()}>
      <form
        className="relative z-10 w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl"
        onSubmit={(e) => {
          e.preventDefault();
          void onConfirm();
        }}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${iconWrap}`}>
              <Icon size={14} className={iconClass} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-800 truncate">{title}</h3>
              {subtitle ? <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p> : null}
            </div>
          </div>
          <button type="button" onClick={onClose} disabled={busy} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100">
            <X size={16} />
          </button>
        </div>
        <div className="px-5 py-4">
          <div className="flex gap-2.5 p-3 bg-slate-50 border border-slate-100 rounded-xl">
            <AlertTriangle size={15} className="text-slate-500 shrink-0 mt-0.5" />
            <p className="text-xs text-slate-600 leading-snug">{body}</p>
          </div>
        </div>
        <div className="px-5 py-4 border-t border-slate-100 flex justify-end gap-3">
          <button type="button" onClick={onClose} disabled={busy} className="px-4 py-2 text-sm font-medium text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50 disabled:opacity-50">
            Cancel
          </button>
          <button type="submit" disabled={busy} title="Ctrl+S" className={`px-4 py-2 text-sm font-medium text-white rounded-xl disabled:opacity-60 ${confirmClass}`}>
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </form>
    </OverlayModal>
  );
}

export default function BinBatchDrawer({
  isOpen,
  onClose,
  batch,
  formatTypeLabel,
  bins,
  loading = false,
  viewMode,
  selectedBinId,
  onSelectBin,
  onUpdated,
  hotkeysDisabled = false,
}) {
  const [statusTarget, setStatusTarget] = useState(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [checkedBinIds, setCheckedBinIds] = useState(() => new Set());
  const [printBusy, setPrintBusy] = useState(false);
  const [binSearch, setBinSearch] = useState("");
  const [sort, setSort] = useState({ sortKey: "", sortDir: "asc" });
  const [weightDraft, setWeightDraft] = useState({});
  const [bulkWeight, setBulkWeight] = useState("");
  const [weightBusy, setWeightBusy] = useState(false);
  const selectAllRef = useRef(null);
  const weightInputRefs = useRef({});

  useEffect(() => {
    if (!isOpen) {
      setWeightDraft({});
      setBulkWeight("");
      return;
    }
    const next = {};
    for (const row of bins) {
      if (row?.id != null) {
        next[row.id] = row.weight != null && row.weight !== "" ? String(row.weight) : "";
      }
    }
    setWeightDraft(next);
    setBulkWeight("");
  }, [isOpen, bins]);

  const applyBulkWeight = useCallback(
    (raw) => {
      const value = String(raw ?? "");
      setBulkWeight(value);
      setWeightDraft((prev) => {
        const next = { ...prev };
        for (const row of bins) {
          if (row?.id == null || isBinDeleted(row)) continue;
          next[row.id] = value;
        }
        return next;
      });
    },
    [bins]
  );

  const selectedBin = useMemo(() => bins.find((row) => row.id === selectedBinId), [bins, selectedBinId]);
  const visibleBins = useMemo(() => {
    const q = String(binSearch || "").trim();
    const filtered = q ? bins.filter((row) => rowMatchesSearch(row, q)) : bins;
    if (!sort.sortKey) return filtered;
    const rows = sort.sortKey === "status"
      ? filtered.map((row) => ({ ...row, status: getBinEffectiveStatus(row) }))
      : filtered;
    return sortRowsByKey(rows, sort.sortKey, sort.sortDir);
  }, [bins, binSearch, sort.sortDir, sort.sortKey]);
  const selectableBins = useMemo(() => bins.filter((row) => !isBinDeleted(row)), [bins]);
  const visibleSelectable = useMemo(() => visibleBins.filter((row) => !isBinDeleted(row)), [visibleBins]);
  const checkedRows = useMemo(() => selectableBins.filter((row) => checkedBinIds.has(row.id)), [selectableBins, checkedBinIds]);
  const checkedHeldRows = useMemo(() => checkedRows.filter(isBinHeld), [checkedRows]);
  const checkedActiveRows = useMemo(() => checkedRows.filter(isBinUsable), [checkedRows]);
  const checkedPrintRows = useMemo(() => sortBinsAsc(checkedRows.filter(isBinPrintable)), [checkedRows]);
  const allChecked = visibleSelectable.length > 0 && visibleSelectable.every((row) => checkedBinIds.has(row.id));
  const someChecked = visibleSelectable.some((row) => checkedBinIds.has(row.id));
  const deleteRows = checkedRows.length ? checkedRows : selectedBin ? [selectedBin] : [];
  const inactiveTargets = checkedActiveRows.length ? checkedActiveRows : selectedBin && isBinUsable(selectedBin) ? [selectedBin] : [];
  const inUseBlocked = (rows) => rows.filter(isBinInUse);
  const batchApproved = isBinApproved(batch);
  const canActivate = batchApproved && (checkedHeldRows.length > 0 || (selectedBin && isBinHeld(selectedBin)));
  const canInactive = batchApproved && inactiveTargets.length > 0 && inUseBlocked(inactiveTargets).length === 0;
  const canDelete = deleteRows.length > 0 && inUseBlocked(deleteRows).length === 0;

  const saveWeights = useCallback(async () => {
    const weights = [];
    for (const row of bins) {
      const id = Number(row?.id);
      if (!Number.isInteger(id) || id <= 0) continue;
      const draft = String(weightDraft[id] ?? "").trim();
      const prev =
        row?.weight != null && row.weight !== "" && Number.isFinite(Number(row.weight))
          ? String(row.weight)
          : "";
      if (draft === prev) continue;
      if (!draft) continue;
      const w = Number(draft);
      if (!Number.isFinite(w) || w < 0) continue;
      weights.push({ id, weight: w });
    }
    if (!weights.length) {
      toast.error("Change at least one weight, then save.");
      return;
    }
    setWeightBusy(true);
    try {
      const res = await binService.updateWeights(weights);
      toast.success(res?.message || "Weights saved.");
      onUpdated?.();
    } catch (err) {
      toast.error(err?.message || "Save failed");
    } finally {
      setWeightBusy(false);
    }
  }, [bins, weightDraft, onUpdated]);

  useEffect(() => {
    if (isOpen) return;
    setCheckedBinIds(new Set());
    setPrintBusy(false);
    setStatusTarget(null);
    setDeleteTarget(null);
    setBinSearch("");
    setSort({ sortKey: "", sortDir: "asc" });
  }, [isOpen]);

  useEffect(() => {
    setCheckedBinIds((prev) => new Set([...prev].filter((id) => selectableBins.some((row) => row.id === id))));
  }, [selectableBins]);

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someChecked && !allChecked;
  }, [someChecked, allChecked]);

  const pickStatusTarget = useCallback(
    (status) => {
      if (!isBinApproved(batch)) {
        toast.info("Approve this batch first. Bins become active after authorization.");
        return null;
      }
      const toActive = status === "active";
      const checked = toActive ? checkedHeldRows : checkedActiveRows;
      const blocked = toActive ? [] : inUseBlocked(checked.length ? checked : selectedBin ? [selectedBin] : []);
      if (blocked.length) {
        toast.error(`Cannot deactivate. Bin ${blocked.map((row) => row.code).filter(Boolean).join(", ")} is already in use.`);
        return null;
      }
      if (checked.length) {
        return { scope: "ids", ids: checked.map((row) => row.id), title: `${checked.length} bin(s)`, status, count: checked.length };
      }
      if (selectedBin && (toActive ? isBinHeld(selectedBin) : isBinUsable(selectedBin))) {
        return { scope: "bin", id: selectedBin.id, title: selectedBin.code, status };
      }
      toast.info(toActive ? "Select an inactive bin to activate." : "Select an active bin to mark it inactive.");
      return null;
    },
    [batch, checkedActiveRows, checkedHeldRows, selectedBin]
  );

  const confirmStatus = useCallback(async () => {
    if (!statusTarget || statusBusy) return;
    setStatusBusy(true);
    try {
      if (statusTarget.scope === "ids") await binService.updateStatusByIds(statusTarget.ids, statusTarget.status);
      else await binService.updateStatus(statusTarget.id, statusTarget.status);
      toast.success(statusTarget.count > 1 ? `${statusTarget.count} bins updated` : "Bin status updated");
      setStatusTarget(null);
      setCheckedBinIds(new Set());
      onUpdated?.();
    } catch (err) {
      toast.error(err?.message || "Status update failed");
    } finally {
      setStatusBusy(false);
    }
  }, [onUpdated, statusBusy, statusTarget]);

  const confirmDelete = useCallback(async () => {
    if (!deleteTarget?.ids?.length || statusBusy) return;
    setStatusBusy(true);
    try {
      const res = await binService.deleteByIds(deleteTarget.ids);
      toast.success(res?.message || (deleteTarget.count > 1 ? `Deleted ${deleteTarget.count} bin(s)` : "Bin deleted"));
      setDeleteTarget(null);
      setCheckedBinIds(new Set());
      onUpdated?.();
    } catch (err) {
      toast.error(err?.message || "Delete failed");
    } finally {
      setStatusBusy(false);
    }
  }, [deleteTarget, onUpdated, statusBusy]);

  const handleBinSelect = useCallback(
    (item, id) => {
      if (isBinDeleted(item)) return;
      onSelectBin?.(id);
      setCheckedBinIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    },
    [onSelectBin]
  );

  const focusBinWeight = useCallback(
    (item, id) => {
      if (isBinDeleted(item)) return;
      onSelectBin?.(id);
      requestAnimationFrame(() => {
        const el = weightInputRefs.current[id];
        el?.focus();
        el?.select();
      });
    },
    [onSelectBin]
  );

  const runCheckedExport = useCallback(
    async (mode) => {
      if (!checkedPrintRows.length) return;
      setPrintBusy(true);
      try {
        const result = await runBinLabelBulkExport(mode, checkedPrintRows);
        if (result.ok) toast.success(mode === "print" ? `Printing ${result.count} label(s)...` : `Downloaded ${result.count} label(s).`);
        else if (result.reason === "popup") toast.error("Allow pop-ups for this site.");
      } catch (err) {
        toast.error(err?.message || `${mode === "print" ? "Print" : "Download"} failed`);
      } finally {
        setPrintBusy(false);
      }
    },
    [checkedPrintRows]
  );

  useEffect(() => {
    if ((!statusTarget && !deleteTarget) || statusBusy) return undefined;
    const onKeyDown = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "s") return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation?.();
      if (deleteTarget) void confirmDelete();
      else void confirmStatus();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [confirmDelete, confirmStatus, deleteTarget, statusBusy, statusTarget]);

  useEffect(() => {
    if (!isOpen || statusTarget || deleteTarget || weightBusy || statusBusy) return undefined;
    const onKeyDown = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "s") return;
      e.preventDefault();
      e.stopPropagation();
      void saveWeights();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [deleteTarget, isOpen, saveWeights, statusBusy, statusTarget, weightBusy]);

  const headers = useMemo(
    () => [
      [
        <span className="flex w-full min-w-0 items-center justify-center">
          <input
            key="all"
            ref={selectAllRef}
            type="checkbox"
            checked={allChecked}
            disabled={!visibleSelectable.length || printBusy || statusBusy}
            onClick={(e) => e.stopPropagation()}
            onChange={() => {
              setCheckedBinIds((prev) => {
                const next = new Set(prev);
                if (allChecked) visibleSelectable.forEach((row) => next.delete(row.id));
                else visibleSelectable.forEach((row) => next.add(row.id));
                return next;
              });
            }}
            className={CHECK}
          />
        </span>,
        "_select",
        (_v, row) => (
          <span className="flex w-full min-w-0 items-center justify-center">
            <input
              type="checkbox"
              readOnly
              checked={checkedBinIds.has(row.id)}
              disabled={isBinDeleted(row) || printBusy || statusBusy}
              className={`${CHECK} pointer-events-none disabled:opacity-40`}
            />
          </span>
        ),
        { width: "44px", align: "center", sortable: false, cellClass: "align-middle" },
      ],
      ["Code", "code", (v) => <span className="font-mono font-black text-indigo-600 text-[11px] uppercase">{v || "—"}</span>, { fixed: true, width: "120px" }],
      [
        <div
          key="weight-hdr"
          className="flex flex-col gap-1 normal-case tracking-normal"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="text-[10px] font-bold uppercase tracking-tight text-slate-500">Weight</span>
          <input
            type="number"
            min="0"
            step="0.001"
            className={`${OK_INPUT} h-7 w-full max-w-[5.5rem] px-2 text-[11px] font-mono rounded-lg`}
            value={bulkWeight}
            placeholder="All kg"
            title="Type once — applies to all bins. Change any row after if needed."
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onChange={(e) => applyBulkWeight(e.target.value)}
          />
        </div>,
        "weight",
        (_v, row) => (
          <input
            ref={(el) => {
              if (row?.id != null) weightInputRefs.current[row.id] = el;
            }}
            type="number"
            min="0"
            step="0.001"
            className={`${OK_INPUT} h-8 w-full max-w-[5.5rem] px-2 text-[11px] font-mono rounded-lg`}
            value={weightDraft[row.id] ?? ""}
            placeholder="kg"
            disabled={isBinDeleted(row)}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onChange={(e) => setWeightDraft((prev) => ({ ...prev, [row.id]: e.target.value }))}
          />
        ),
        { width: "120px", sortable: false },
      ],
      ["Bin Status", "status", (_v, row) => {
        const meta = getBinStatusMeta(getBinEffectiveStatus(row));
        return badge(meta.label, meta.badgeClass);
      }, { width: "110px" }],
      ["Updated By", "updated_by_name", (v) => <span className="text-[10px] text-slate-500">{v || "—"}</span>, { width: "110px" }],
      ["Updated At", "updated_at", (v, row) => <span className="text-[10px] text-slate-400">{row?.updated_by_name ? formatDateTime(v) : "—"}</span>, { width: "140px" }],
    ],
    [allChecked, visibleSelectable, checkedBinIds, printBusy, statusBusy, weightDraft, bulkWeight, applyBulkWeight]
  );

  useEscapeKey(() => {
    if (deleteTarget) setDeleteTarget(null);
    else setStatusTarget(null);
  }, (!!statusTarget || !!deleteTarget) && !statusBusy);

  if (!isOpen) return null;
  const statusMeta = statusTarget ? getBinStatusMeta(statusTarget.status) : null;
  const searching = String(binSearch || "").trim();

  return (
    <>
      <Drawer
        isOpen={isOpen}
        onClose={onClose}
        closeOnOutside
        title={`Batch ${batch?.batch_id || ""}`}
        description={`${String(batch?.b_type || batch?.class || batch?.kind || "").trim().toUpperCase() || "—"} | ${searching ? `${visibleBins.length} of ${bins.length}` : bins.length} bins`}
        maxWidth="max-w-6xl"
        bodyScrollable={false}
      >
        <div className="flex h-full min-h-0 flex-col gap-3">
          <div className="flex items-center gap-2 shrink-0">
            <div className="relative h-9 w-[200px] shrink-0">
              <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 z-[1] -translate-y-1/2 text-indigo-400" />
              <input
                type="text"
                value={binSearch}
                onChange={(e) => setBinSearch(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="Search"
                className="h-9 w-full rounded-none border border-indigo-300 bg-indigo-50 pl-8 pr-8 text-[11px] font-semibold text-slate-700 placeholder:font-medium placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
              {binSearch ? (
                <button type="button" onClick={() => setBinSearch("")} className="absolute right-2 top-1/2 z-[1] -translate-y-1/2 text-slate-400 hover:text-slate-600" aria-label="Clear search">
                  <X size={14} />
                </button>
              ) : null}
            </div>
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <ActionButton module="production_bin_master" action="edit" variant="outline" label={countLabel("Activate", checkedHeldRows.length)} icon={RotateCcw} disabled={!canActivate || statusBusy} onClick={() => { const t = pickStatusTarget("active"); if (t) setStatusTarget(t); }} className={`${IMS_OUT} text-emerald-700 ${BTN_NO_FADE}`} />
              <ActionButton module="production_bin_master" action="edit" variant="outline" label={countLabel("Inactive", checkedActiveRows.length)} icon={Ban} disabled={!canInactive || statusBusy} onClick={() => { const t = pickStatusTarget("inactive"); if (t) setStatusTarget(t); }} className={`${IMS_OUT} ${BTN_NO_FADE}`} />
              <ActionButton module="production_bin_master" action="delete" variant="danger" label={countLabel("Delete", deleteRows.length)} icon={Trash2} disabled={!canDelete || statusBusy} onClick={() => setDeleteTarget({ ids: deleteRows.map((row) => row.id), count: deleteRows.length, title: deleteRows.length === 1 ? deleteRows[0].code : `${deleteRows.length} bin(s)` })} className={`${IMS_DANGER} ${BTN_NO_FADE}`} />
              <div className="hidden sm:block w-px h-6 bg-slate-300 mx-1" />
              <PrintActionButton module="production_bin_master" variant="outline" label={countLabel("Print", checkedPrintRows.length)} icon={printBusy ? Loader2 : Printer} disabled={!checkedPrintRows.length || printBusy} onClick={() => void runCheckedExport("print")} className={`${IMS_OUT} ${BTN_NO_FADE}`} />
              <PrintActionButton module="production_bin_master" variant="outline" label={countLabel("Download", checkedPrintRows.length)} icon={printBusy ? Loader2 : Download} disabled={!checkedPrintRows.length || printBusy} onClick={() => void runCheckedExport("download")} className={`${IMS_OUT} ${BTN_NO_FADE}`} />
              <ActionButton module="production_bin_master" action="edit" variant="primary" label={weightBusy ? "Saving..." : "Save"} icon={weightBusy ? Loader2 : Check} title="Ctrl+S" disabled={weightBusy || statusBusy} onClick={() => void saveWeights()} className={`${IMS_BTN} ${BTN_NO_FADE}`} />
            </div>
          </div>
          <div className="flex flex-1 min-h-0 flex-col overflow-hidden">
            <DataTable
              headers={headers}
              data={visibleBins}
              loading={loading}
              viewMode={viewMode}
              allowCopy
              emptyMessage={searching ? "No bins match search" : "No records found"}
              sortKey={sort.sortKey}
              sortDir={sort.sortDir}
              onSort={(key) => setSort((prev) => nextSortParams(prev, key))}
              hotkeysDisabled={hotkeysDisabled || printBusy || !!statusTarget || !!deleteTarget}
              showSelection={false}
              selectedId={selectedBinId}
              onRowClick={handleBinSelect}
              onRowDoubleClick={focusBinWeight}
              getRowId={(item) => item.id}
              cardConfig={{ titleKey: "code", badgeIndices: [2], detailIndices: [], className: "rounded-none border border-slate-200 shadow-none" }}
            />
          </div>
        </div>
      </Drawer>

      {statusTarget && statusMeta ? (
        <ConfirmDialog
          title={`${statusMeta.actionLabel}${statusTarget.scope === "ids" ? ` (${statusTarget.count})` : ""}`}
          subtitle={`Mark as ${statusMeta.label} · ${statusTarget.title}`}
          body={<>Confirm to mark <span className="font-semibold text-slate-800">{statusTarget.title}</span> as {statusMeta.label}.</>}
          busy={statusBusy}
          confirmLabel={statusMeta.actionLabel}
          confirmClass={statusMeta.buttonClass}
          onClose={() => setStatusTarget(null)}
          onConfirm={confirmStatus}
        />
      ) : null}

      {deleteTarget ? (
        <ConfirmDialog
          title={`Delete Bin${deleteTarget.count > 1 ? "s" : ""}`}
          subtitle={deleteTarget.title}
          body={<>Delete <span className="font-semibold text-slate-800">{deleteTarget.title}</span>?</>}
          busy={statusBusy}
          confirmLabel="Delete"
          busyLabel="Deleting..."
          confirmClass="bg-rose-600 hover:bg-rose-700"
          onClose={() => setDeleteTarget(null)}
          onConfirm={confirmDelete}
          icon={Trash2}
          iconWrap="bg-rose-50 border-rose-100"
          iconClass="text-rose-600"
        />
      ) : null}
    </>
  );
}
