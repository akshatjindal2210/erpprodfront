"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle, Download, Edit3, Info, Layers, Plus, Printer, RefreshCcw, Trash2, X } from "lucide-react";
import { toast } from "react-toastify";
import { formatDateTime } from "@/platform/utils/core/utilHelper";
import { IMS_LIST_PAGE_SHELL } from "@/ui/common/list/listPageShellClasses";
import AppListFooter from "@/ui/common/list/listPageFooter";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import { fetchAllListPages, applyClientSearch, sortRowsByKey } from "@/ui/common/list/clientListSearch";
import { useListPageExport } from "@/platform/hooks/list/useListPageExport";
import { useListDrawerHotkeys } from "@/platform/hooks/list/useListDrawerHotkeys";
import ActionButton from "@/ui/primitives/ActionButton";
import PrintActionButton from "@/ui/primitives/PrintActionButton";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import { ListPageToolbar, ListPageToolbarLayout } from "@/ui/common/list/ListPageToolbar";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import DataTable from "@/ui/primitives/DataTable";
import DeleteModal from "@/ui/common/modals/DeleteModal";
import BinModal from "./BinModal";
import BinBatchDrawer from "./BinBatchDrawer";
import BinBulkQRDrawer from "./BinBulkQRDrawer";
import { binService } from "@/apps/production/lib/services/bin";
import { getBatchNonDeletedCount, getBatchPendingCount, isBinPrintable, sortBinsAsc } from "@/apps/production/lib/helpers/binHelper";
import { runBinLabelBulkExport, binLabelSizeText } from "@/apps/production/lib/helpers/binQrLabel";
import { binMaterialLabel } from "@/apps/production/lib/config/binMaterials";

const batchStatusBadge = (row) => {
  const approved = row?.approved === true || row?.approved === 1 || String(row?.approved).toLowerCase() === "true";
  if (approved) {
    return <span className="px-2 py-0.5 text-[9px] font-black uppercase border bg-emerald-50 text-emerald-600 border-emerald-100">● AUTHORIZED</span>;
  }
  return <span className="px-2 py-0.5 text-[9px] font-black uppercase border bg-amber-50 text-amber-600 border-amber-100">○ PENDING</span>;
};

const batchDeleteService = { delete: (batch_id) => binService.deleteBatch(batch_id) };
const IMS_BTN = "rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none";
const IMS_OUT = `${IMS_BTN} bg-white border border-slate-300`;

function buildBatchRowFromCreate(created) {
  const batch = created?.batch;
  if (!batch?.batch_id) return null;
  const qty = Number(batch.quantity || 0);
  return {
    batch_id: batch.batch_id,
    type: batch.type,
    class: batch.class || batch.letter || batch.category || null,
    b_type: batch.b_type ?? null,
    letter: batch.letter ?? batch.class ?? null,
    start_code: batch.start_code,
    end_code: batch.end_code,
    start_serial_number: batch.start_serial_number,
    end_serial_number: batch.end_serial_number,
    bin_count: qty,
    active_count: qty,
    pending_count: qty,
    approved_count: 0,
    remark: batch.remark || "",
  };
}

export default function BinPage() {
  const [loading, setLoading] = useState(true);
  const [viewMode, handleViewMode] = useViewMode();
  const [batchRows, setBatchRows] = useState([]);
  const [batchBins, setBatchBins] = useState([]);
  const [materialOptions, setMaterialOptions] = useState([]);
  const [displayLimit, setDisplayLimit] = useState(100);
  const [tempSearch, setTempSearch] = useState("");
  const [selectedBatchId, setSelectedBatchId] = useState(null);
  const [drawerBatch, setDrawerBatch] = useState(null);
  const [batchDetailOpen, setBatchDetailOpen] = useState(false);
  const [selectedBinId, setSelectedBinId] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState("add");
  const [editBatch, setEditBatch] = useState(null);
  const [deleteBatchItem, setDeleteBatchItem] = useState(null);
  const [bulkQrOpen, setBulkQrOpen] = useState(false);
  const [bulkQrBins, setBulkQrBins] = useState([]);
  const [bulkQrLoading, setBulkQrLoading] = useState(false);
  const [printBusy, setPrintBusy] = useState(false);
  const [batchBinsLoading, setBatchBinsLoading] = useState(false);
  const binCacheRef = useRef(new Map());
  const binLoadRef = useRef({ batchId: null, promise: null });
  const prefetchTimerRef = useRef(null);

  const [params, setParams] = useState({
    pageSize: 1000,
    sortKey: "created_at",
    sortDir: "desc",
    binType: "all",
    status: "all",
  });

  const fetchTypes = useCallback(async () => {
    try {
      const body = await binService.getTypes();
      const payload = body?.data?.data ?? body?.data ?? {};
      if (Array.isArray(payload)) {
        setMaterialOptions(payload);
        return;
      }
      setMaterialOptions(Array.isArray(payload.materials) ? payload.materials : []);
    } catch {
      setMaterialOptions([]);
    }
  }, []);

  const fetchBins = useCallback(async () => {
    setLoading(true);
    try {
      const filters = {
        status: "all",
        ...(params.binType !== "all" && { b_type: params.binType }),
      };
      const base = {
        sortBy: params.sortKey,
        order: params.sortDir.toUpperCase(),
        filters,
        view: "batch",
      };
      const { data } = await fetchAllListPages(async (page, limit) => {
        const body = await binService.getAll({ ...base, page, limit });
        const list = body?.data?.data ?? body?.data ?? [];
        return {
          data: Array.isArray(list) ? list : [],
          total: body?.data?.total ?? body?.total ?? 0,
        };
      }, params.pageSize);

      setBatchRows(data || []);
      setSelectedBatchId((prev) => {
        const exists = prev && (data || []).some((row) => row.batch_id === prev);
        if (!exists) {
          setBatchDetailOpen(false);
          setBatchBins([]);
          setSelectedBinId(null);
          return null;
        }
        return prev;
      });
    } catch (err) {
      toast.error(err?.message || "Failed to load bin batches");
      setBatchRows([]);
      setBatchBins([]);
    } finally {
      setLoading(false);
    }
  }, [params.pageSize, params.sortDir, params.sortKey, params.binType]);

  useEffect(() => {
    fetchTypes();
  }, [fetchTypes]);

  useEffect(() => {
    fetchBins();
  }, [fetchBins]);

  useEffect(() => {
    setDisplayLimit(100);
  }, [tempSearch, params.binType, params.status]);

  const filteredBatchRows = useMemo(() => {
    const q = String(tempSearch || "").trim();
    let data = batchRows;
    if (params.status === "approved") {
      data = data.filter((row) => Number(row.pending_count || 0) === 0);
    } else if (params.status === "pending") {
      data = data.filter((row) => Number(row.pending_count || 0) > 0);
    }
    if (q) data = applyClientSearch(data, tempSearch, { skipSort: !!params.sortKey });
    return sortRowsByKey(data, params.sortKey, params.sortDir);
  }, [batchRows, tempSearch, params.sortDir, params.sortKey, params.status]);

  const batchItems = useMemo(() => filteredBatchRows.slice(0, displayLimit), [filteredBatchRows, displayLimit]);
  const totalItems = filteredBatchRows.length;
  const selectedBatch = useMemo(() => {
    if (!selectedBatchId) return null;
    return (
      batchRows.find((row) => row.batch_id === selectedBatchId) ??
      filteredBatchRows.find((row) => row.batch_id === selectedBatchId) ??
      (drawerBatch?.batch_id === selectedBatchId ? drawerBatch : null)
    );
  }, [batchRows, filteredBatchRows, selectedBatchId, drawerBatch]);

  const activeDrawerBatch = drawerBatch || selectedBatch;
  const handleLoadMore = useCallback(() => {
    if (!loading && batchItems.length < totalItems) setDisplayLimit((n) => n + 100);
  }, [loading, batchItems.length, totalItems]);

  const resolveBatchBins = useCallback(async (batchId, { force = false } = {}) => {
    if (!batchId) return [];
    if (!force && binCacheRef.current.has(batchId)) return binCacheRef.current.get(batchId);
    const body = await binService.getAll({
      view: "bin",
      page: 1,
      limit: 5000,
      sortBy: "serial_number",
      order: "ASC",
          filters: { batch_id: batchId, status: "all" },
    });
    const rows = body?.data?.data ?? body?.data ?? [];
    const list = sortBinsAsc(Array.isArray(rows) ? rows : []);
    binCacheRef.current.set(batchId, list);
    return list;
  }, []);

  const loadBatchBins = useCallback(async (batchId, { force = false } = {}) => {
    if (!batchId) return;

    if (!force && binCacheRef.current.has(batchId)) {
      setBatchBins(binCacheRef.current.get(batchId));
      setBatchBinsLoading(false);
      return;
    }

    if (!force && binLoadRef.current.batchId === batchId && binLoadRef.current.promise) {
      setBatchBinsLoading(true);
      try {
        await binLoadRef.current.promise;
      } catch {
        /* handled in source request */
      }
      return;
    }

    setBatchBinsLoading(true);
    const request = resolveBatchBins(batchId, { force });

    binLoadRef.current = { batchId, promise: request };

    try {
      const rows = await request;
      if (binLoadRef.current.batchId === batchId) {
        setBatchBins(rows);
        setSelectedBinId(null);
      }
    } catch (err) {
      if (binLoadRef.current.batchId === batchId) {
        toast.error(err?.message || "Failed to load bins for batch");
        setBatchBins([]);
        setSelectedBinId(null);
      }
    } finally {
      if (binLoadRef.current.batchId === batchId) {
        binLoadRef.current = { batchId: null, promise: null };
        setBatchBinsLoading(false);
      }
    }
  }, [resolveBatchBins]);

  const closeBatchDetail = useCallback(() => {
    setBatchDetailOpen(false);
    setDrawerBatch(null);
    setSelectedBinId(null);
  }, []);

  const clearSelection = useCallback(() => {
    clearTimeout(prefetchTimerRef.current);
    setSelectedBatchId(null);
    setDrawerBatch(null);
    setSelectedBinId(null);
    setBatchDetailOpen(false);
    setBatchBins([]);
    setBatchBinsLoading(false);
  }, []);

  const handleBatchSelect = useCallback(
    (batchId) => {
      if (!batchId) {
        clearSelection();
        return;
      }
      setSelectedBatchId(batchId);
      const cached = binCacheRef.current.get(batchId);
      if (cached) {
        setBatchBins(cached);
        return;
      }
      clearTimeout(prefetchTimerRef.current);
      prefetchTimerRef.current = setTimeout(() => {
        void loadBatchBins(batchId);
      }, 320);
    },
    [clearSelection, loadBatchBins]
  );

  const handleBatchOpen = useCallback(
    (row) => {
      const batchId = row?.batch_id;
      if (!batchId) return;
      clearTimeout(prefetchTimerRef.current);
      setSelectedBatchId(batchId);
      setDrawerBatch(row);
      setBatchDetailOpen(true);
      const cached = binCacheRef.current.get(batchId);
      if (cached) {
        setBatchBins(cached);
        setBatchBinsLoading(false);
      }
      void loadBatchBins(batchId);
    },
    [loadBatchBins]
  );

  useEffect(() => {
    if (!batchDetailOpen || !selectedBatchId) return;
    const next = batchRows.find((row) => row.batch_id === selectedBatchId);
    if (next) setDrawerBatch(next);
  }, [batchRows, selectedBatchId, batchDetailOpen]);

  const refreshBatchDetail = useCallback(async () => {
    if (selectedBatchId) {
      binCacheRef.current.delete(selectedBatchId);
      await loadBatchBins(selectedBatchId, { force: true });
    }
    await fetchBins();
  }, [selectedBatchId, loadBatchBins, fetchBins]);

  const handleBatchDeleted = useCallback(async () => {
    clearSelection();
    await fetchBins();
  }, [clearSelection, fetchBins]);

  const getSelectedBatchRow = useCallback(
    () =>
      batchRows.find((row) => row.batch_id === selectedBatchId) ??
      (drawerBatch?.batch_id === selectedBatchId ? drawerBatch : null) ??
      selectedBatch,
    [batchRows, selectedBatchId, drawerBatch, selectedBatch],
  );

  const openBatchEdit = useCallback(
    (row) => {
      const batch = row || getSelectedBatchRow();
      if (!batch?.batch_id) return;
      setEditBatch(batch);
      setModalMode("edit");
      setModalOpen(true);
    },
    [getSelectedBatchRow]
  );

  const handleModalSuccess = useCallback(
    async (result) => {
      await Promise.all([fetchBins(), fetchTypes()]);

      if (modalMode === "add") {
        const batchRow = buildBatchRowFromCreate(result);
        if (!batchRow?.batch_id) {
          clearSelection();
          return;
        }
        clearTimeout(prefetchTimerRef.current);
        setSelectedBatchId(batchRow.batch_id);
        setDrawerBatch(batchRow);
        setBatchDetailOpen(true);
        setSelectedBinId(null);
        binCacheRef.current.delete(batchRow.batch_id);
        await loadBatchBins(batchRow.batch_id, { force: true });
        return;
      }

      const nextBatchId = result?.batch_id || editBatch?.batch_id || selectedBatchId;
      if (nextBatchId) {
        if (nextBatchId !== selectedBatchId) {
          setSelectedBatchId(nextBatchId);
        }
        binCacheRef.current.delete(editBatch?.batch_id);
        binCacheRef.current.delete(nextBatchId);
        if (batchDetailOpen) {
          await loadBatchBins(nextBatchId, { force: true });
        }
      }
      setEditBatch(null);
    },
    [modalMode, fetchBins, fetchTypes, loadBatchBins, clearSelection, editBatch?.batch_id, selectedBatchId, batchDetailOpen]
  );

  const formatTypeLabel = useCallback(
    (code) => binMaterialLabel(code, materialOptions),
    [materialOptions]
  );

  const binBatchSelectionLabel = useCallback(
    (r) =>
      `Selected: ${r?.batch_id ?? "—"} | ${r?.category ? `${r.category} · ` : ""}${formatTypeLabel(r?.b_type || r?.class || r?.kind || r?.subtype || r?.material_type || r?.material)} · Double-click to open bins`,
    [formatTypeLabel]
  );

  const openBatchApprove = useCallback(
    (row) => {
      const batch = row || getSelectedBatchRow();
      if (!batch?.batch_id) return;
      if (getBatchPendingCount(batch) <= 0) {
        toast.info("This batch is already authorized. Edit it before approving again.");
        return;
      }
      setEditBatch(batch);
      setModalMode("approve");
      setModalOpen(true);
    },
    [getSelectedBatchRow]
  );

  const batchFullyAuthorized = useMemo(() => {
    if (!selectedBatch) return false;
    return Number(selectedBatch.pending_count || 0) === 0 && Number(selectedBatch.active_count || 0) > 0;
  }, [selectedBatch]);

  const fetchAllPrintableBins = useCallback(async () => {
    const filters = {
      status: "active",
      approved: true,
      ...(params.binType !== "all" && { b_type: params.binType }),
    };
    const { data } = await fetchAllListPages(async (page, limit) => {
      const body = await binService.getAll({
        view: "bin",
        page,
        limit,
        sortBy: "serial_number",
        order: "ASC",
        filters,
      });
      const list = body?.data?.data ?? body?.data ?? [];
      return {
        data: Array.isArray(list) ? list : [],
        total: body?.data?.total ?? body?.total ?? 0,
      };
    }, params.pageSize);
    return sortBinsAsc(data.filter(isBinPrintable));
  }, [params.pageSize, params.binType]);

  const handleBatchPrintQr = useCallback(async () => {
    if (!selectedBatchId || !batchFullyAuthorized) {
      toast.info("Select an authorized batch to print QR.");
      return;
    }
    setPrintBusy(true);
    try {
      const rows = await resolveBatchBins(selectedBatchId);
      const printable = sortBinsAsc(rows.filter(isBinPrintable));
      if (!printable.length) {
        toast.info("No printable bins in this batch.");
        return;
      }
      const result = await runBinLabelBulkExport("print", printable);
      if (result.ok) toast.success(`Printing ${result.count} label(s)...`);
      else if (result.reason === "popup") toast.error("Allow pop-ups for this site.");
    } catch (err) {
      toast.error(err?.message || "Print failed");
    } finally {
      setPrintBusy(false);
    }
  }, [batchFullyAuthorized, resolveBatchBins, selectedBatchId]);

  const openBulkQr = useCallback(async () => {
    setBulkQrOpen(true);
    setBulkQrLoading(true);
    try {
      const rows = await fetchAllPrintableBins();
      setBulkQrBins(rows);
    } catch (err) {
      toast.error(err?.message || "Failed to load bins");
      setBulkQrBins([]);
    } finally {
      setBulkQrLoading(false);
    }
  }, [fetchAllPrintableBins]);

  const { openNewModal, openEditModal, openApproveModal, openPrintModal, tableHotkeyProps } = useListDrawerHotkeys({
    module: "production_bin_master",
    modalOpen: modalOpen || batchDetailOpen || !!deleteBatchItem || bulkQrOpen,
    selectedId: selectedBatchId,
    getSelectedRow: getSelectedBatchRow,
    openAdd: useCallback(() => {
      setEditBatch(null);
      setModalMode("add");
      setModalOpen(true);
    }, []),
    openEdit: openBatchEdit,
    openApprove: openBatchApprove,
    canApproveSelection: useCallback(
      () => Boolean(selectedBatchId && selectedBatch && Number(selectedBatch.pending_count || 0) > 0),
      [selectedBatchId, selectedBatch]
    ),
    onApproveBlocked: useCallback(() => {
      if (batchFullyAuthorized) {
        toast.info("This batch is already authorized. Edit it before approving again.");
        return;
      }
      toast.info("Select a pending batch to open approve (Ctrl+A).");
    }, [batchFullyAuthorized]),
    openDelete: useCallback((row) => setDeleteBatchItem(row || getSelectedBatchRow()), [getSelectedBatchRow]),
    canDeleteSelection: useCallback(() => Boolean(selectedBatchId), [selectedBatchId]),
    onPrint: useCallback(() => void handleBatchPrintQr(), [handleBatchPrintQr]),
    canPrintSelection: useCallback(
      () => Boolean(selectedBatchId && batchFullyAuthorized),
      [batchFullyAuthorized, selectedBatchId]
    ),
    printBlockedMessage: "Select an authorized batch to print QR (Ctrl+Alt+P).",
    printModule: "production_bin_master",
  });

  const BATCH_HEADERS = [
    ["Batch", "batch_id", (v) => <span className="font-mono font-black text-indigo-600 text-[11px]">{v || "—"}</span>, { fixed: true, width: "200px" }],
    ["Letter", "class", (v, row) => (
      <span className="font-bold text-slate-800 text-[11px] uppercase">
        {v || row?.letter || row?.category || "—"}
      </span>
    ), { width: "70px", align: "center" }],
    ["Category", "b_type", (v, row) => (
      <span className="font-bold text-slate-800 text-[11px]">
        {formatTypeLabel(v || row?.b_type || row?.class || row?.kind || row?.subtype || row?.material_type || row?.material)}
      </span>
    ), { width: "150px" }],
    ["Qty", "bin_count", (v) => <span className="font-bold text-slate-800 text-[11px]">{v ?? 0}</span>, { width: "70px", align: "center" }],
    ["Status", "status", (_v, row) => batchStatusBadge(row), { width: "110px" }],
    ["Remark", "remark", (v) => <span className="text-[10px] text-slate-600 line-clamp-2">{v || "—"}</span>, { width: "180px" }],
    ["Created By", "created_by_name", (v) => <span className="text-[10px] text-slate-500">{v || "—"}</span>, { width: "110px" }],
    ["Created At", "created_at", (v) => <span className="text-[10px] text-slate-400">{formatDateTime(v)}</span>, { width: "140px" }],
    ["Updated By", "updated_by_name", (v) => <span className="text-[10px] text-slate-500">{v || "—"}</span>, { width: "110px" }],
    ["Updated At", "updated_at", (v, row) => <span className="text-[10px] text-slate-400">{row?.updated_by_name ? formatDateTime(v) : "—"}</span>, { width: "140px" }],
    ["Approved By", "approved_by_name", (v) => <span className="text-[10px] text-slate-500">{v || "—"}</span>, { width: "110px" }],
    ["Approved At", "approved_at", (v) => <span className="text-[10px] text-slate-400">{formatDateTime(v)}</span>, { width: "140px" }],
  ];

  const { exporting, handleExport, exportDisabled } = useListPageExport({
    moduleName: "Bin Master Batches",
    rows: filteredBatchRows,
    headers: BATCH_HEADERS,
  });

  const binTypeFilterOptions = useMemo(
    () => [
      { label: "All categories", value: "all" },
      ...(materialOptions || []).map((row) => ({ label: row.label, value: row.code })),
    ],
    [materialOptions]
  );

  const handleFilterApply = (data) => {
    setParams((prev) => ({
      ...prev,
      binType: data.binType || prev.binType,
      status: data.approvedStatus || prev.status,
    }));
  };

  const handleReset = () => {
    setTempSearch("");
    setParams({ pageSize: 1000, sortKey: "created_at", sortDir: "desc", binType: "all", status: "all" });
  };

  const extraFilters = [
    { label: "Category", key: "binType", value: params.binType, options: binTypeFilterOptions },
    {
      label: "Status",
      key: "approvedStatus",
      value: params.status,
      options: [
        { label: "All Status", value: "all" },
        { label: "Authorized", value: "approved" },
        { label: "Pending", value: "pending" },
      ],
    },
  ];

  return (
    <div className={IMS_LIST_PAGE_SHELL}>
      <div className="bg-white border border-slate-300 flex flex-col flex-1 min-h-0 rounded-none shadow-sm overflow-hidden">
        <ListPageToolbar>
          <ListPageToolbarLayout
            actions={
              <>
                <ActionButton module="production_bin_master" action="add" label="New" icon={Plus} onClick={openNewModal} title="Ctrl+Alt+N" className={IMS_BTN} />
                <ActionButton module="production_bin_master" action="edit" variant="outline" label="Edit" icon={Edit3} disabled={!selectedBatch} record={selectedBatch} onClick={() => openEditModal()} className={IMS_OUT} />
                <ActionButton module="production_bin_master" action="authorize" variant="outline" label="Approve" icon={CheckCircle} disabled={!selectedBatch || batchFullyAuthorized} onClick={() => openApproveModal()} className={`${IMS_OUT} text-emerald-600`} />
                <ActionButton module="production_bin_master" action="delete" variant="danger" label="Delete" icon={Trash2} disabled={!selectedBatch || !getBatchNonDeletedCount(selectedBatch) || Number(selectedBatch.in_use_count) > 0}
                title={Number(selectedBatch?.in_use_count) > 0 ? "Cannot delete. A bin in this batch is already in use." : undefined} onClick={() => setDeleteBatchItem(selectedBatch)} className={IMS_BTN} />
                <div className="hidden sm:block w-px h-6 bg-slate-300 mx-1" />
                <PrintActionButton module="production_bin_master" variant="outline" label="Print QR" icon={Printer} disabled={!selectedBatch || !batchFullyAuthorized || printBusy} onClick={() => void handleBatchPrintQr()} title={`Print all QR labels in selected batch (${binLabelSizeText()}) (Ctrl+Alt+P)`} className={IMS_OUT} />
                <ActionButton module="production_bin_master" action="view" variant="outline" label="Bulk QR" icon={Layers} onClick={() => void openBulkQr()} title={`Select multiple bins — print or download QR labels (${binLabelSizeText()})`} className={IMS_OUT} />
                <button type="button" onClick={() => fetchBins()} className="h-9 px-3 border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 rounded-none flex items-center justify-center gap-2 text-[11px] font-bold uppercase transition-all shadow-none">
                  <RefreshCcw size={14} className={loading ? "animate-spin" : ""} />
                  <span className="hidden xs:inline">Refresh</span>
                </button>
              </>
            }
            viewToggle={
              <ListPageExportToggle
                viewMode={viewMode}
                setMode={handleViewMode}
                exporting={exporting}
                disabled={loading || exportDisabled}
                onExport={handleExport}
              />
            }
          />

        </ListPageToolbar>

        <ListPageFilterStrip>
          <DateRangeFilter
            showDate={false}
            extraFilters={extraFilters}
            onApply={handleFilterApply}
            onReset={handleReset}
            searchValue={tempSearch}
            onSearchChange={setTempSearch}
            searchPlaceholder="Search code, type, batch..."
            searchLabel="Search Database"
          />
        </ListPageFilterStrip>

        <div className="flex-1 min-h-0 h-0 relative bg-white flex flex-col overflow-hidden isolate z-0">
          <DataTable
            headers={BATCH_HEADERS}
            data={batchItems}
            loading={loading}
            viewMode={viewMode}
            allowCopy={true}
            {...tableHotkeyProps}
            hotkeysDisabled={modalOpen || batchDetailOpen || !!deleteBatchItem || bulkQrOpen}
            showSelection={true}
            emptyIcon={Download}
            sortKey={params.sortKey ?? ""}
            sortDir={params.sortDir}
            onSort={(key) => {
              setDisplayLimit(100);
              setParams((p) => ({
                ...p,
                sortKey: key,
                sortDir: p.sortKey === key && p.sortDir === "asc" ? "desc" : "asc",
              }));
            }}
            selectedId={selectedBatchId}
            onSelect={handleBatchSelect}
            onRowDoubleClick={handleBatchOpen}
            getRowId={(item) => item.batch_id}
            onLoadMore={handleLoadMore}
            hasMore={batchItems.length < totalItems}
            totalItems={totalItems}
            cardConfig={{
              titleKey: "batch_id",
              badgeIndices: [3],
              detailIndices: [1, 2, 5, 7, 9],
              footerKey: "created_at",
              className: "rounded-none border border-slate-200 shadow-none",
            }}
          />
        </div>

        <AppListFooter
          shown={batchItems.length}
          total={totalItems}
          noun="Batches"
          selected={selectedBatchId}
          selectedRecord={selectedBatch}
          selectionLabel={binBatchSelectionLabel}
          onClearSelection={clearSelection}
        />
      </div>

      <BinBatchDrawer
        isOpen={batchDetailOpen}
        onClose={closeBatchDetail}
        batch={activeDrawerBatch}
        formatTypeLabel={formatTypeLabel}
        bins={batchBins}
        loading={batchBinsLoading}
        viewMode={viewMode}
        selectedBinId={selectedBinId}
        onSelectBin={setSelectedBinId}
        onUpdated={refreshBatchDetail}
        hotkeysDisabled={modalOpen || !!deleteBatchItem}
      />

      {modalOpen ? (
        <BinModal
          open={modalOpen}
          onClose={() => {
            setModalOpen(false);
            setEditBatch(null);
            setModalMode("add");
          }}
          onSuccess={handleModalSuccess}
          editData={editBatch}
          mode={modalMode}
          stackLevel={batchDetailOpen ? 1 : 0}
        />
      ) : null}

      {deleteBatchItem ? (
        <DeleteModal
          item={deleteBatchItem}
          onClose={() => setDeleteBatchItem(null)}
          onSuccess={handleBatchDeleted}
          service={batchDeleteService}
          entityLabel="Bin Batch"
          idKey="batch_id"
          titleKey="batch_id"
          warningMessage={`This will delete all ${getBatchNonDeletedCount(deleteBatchItem)} bin(s) in batch ${deleteBatchItem.batch_id}.`}
          moduleSlug="production_bin_master"
        />
      ) : null}

      <BinBulkQRDrawer
        isOpen={bulkQrOpen}
        onClose={() => setBulkQrOpen(false)}
        bins={bulkQrBins}
        loading={bulkQrLoading}
        stackLevel={batchDetailOpen ? 1 : 0}
      />
    </div>
  );
}
