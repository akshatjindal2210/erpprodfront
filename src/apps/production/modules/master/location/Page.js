"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { Plus, Copy, MapPin, RefreshCcw, Printer, Edit3, Trash2, CheckCircle, X, Info, Layers } from "lucide-react";
import { toast } from "react-toastify";

import { productionLocationService as locationService } from "@/apps/production/lib/services/location";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import { LIST_PAGE_SHELL } from "@/ui/common/list/listPageShellClasses";

// Components
import ActionButton from "@/ui/primitives/ActionButton";
import PrintActionButton from "@/ui/primitives/PrintActionButton";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import AppListFooter, { appListFooterFromClientFilter } from "@/ui/common/list/listPageFooter";
import { auditHeaders } from "@/platform/utils/list/auditListUi";
import { useListPageExport } from "@/platform/hooks/list/useListPageExport";
import { ListPageToolbar, ListPageToolbarLayout } from "@/ui/common/list/ListPageToolbar";
import DeleteModal from "@/ui/common/modals/DeleteModal";
import DataTable from "@/ui/primitives/DataTable";
import LocationModal from "./LocationModal";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import { getProductionLocationCode, parseProductionAreaTag } from "./productionLocationDisplay";
import LocationQRDrawer from "./LocationQRDrawer";
import LocationBulkQRDrawer from "./LocationBulkQRDrawer";

import { useListDrawerHotkeys } from "@/platform/hooks/list/useListDrawerHotkeys";
import { applyClientSearch, fetchAllListPages, sortRowsByKey } from "@/ui/common/list/clientListSearch";
import { isRowApproved } from "@/apps/rmstore/lib/helpers/RmStoreDrawerFooter";
import { rmLocationLabelSizeText } from "@/apps/rmstore/lib/helpers/locationQrLabel";

export default function LocationMasterPage() {
  const [loading, setLoading] = useState(true);
  const [viewMode, handleViewMode] = useViewMode();

  const [params, setParams] = useState({
    pageSize: 1000,
    status: "all",
    sortKey: "location_id",
    sortDir: "desc",
  });

  const [tempSearch, setTempSearch] = useState("");
  const [allRows, setAllRows] = useState([]);
  const [displayLimit, setDisplayLimit] = useState(100);
  const [selected, setSelected] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState("add"); 
  const [editItem, setEditItem] = useState(null);
  const [deleteItem, setDeleteItem] = useState(null);

  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrData, setQrData] = useState(null);
  const [bulkQrOpen, setBulkQrOpen] = useState(false);

  const fetchLocations = useCallback(async () => {
    setLoading(true);
    try {
      const base = {
        sortBy: params.sortKey || "location_id",
        order: params.sortDir.toUpperCase(),
        filters: {},
      };
      const { data } = await fetchAllListPages(async (page, limit) => {
        const body = await locationService.getAll({ ...base, page, limit });
        const list = body.data?.data ?? body.data ?? [];
        return { data: Array.isArray(list) ? list : [], total: body.data?.total ?? body.total ?? 0 };
      }, params.pageSize);
      setAllRows(data);
      setDisplayLimit(100);
    } catch (err) {
      toast.error(err?.message || "Could not load the store locations. Please try again.");
      setAllRows([]);
    } finally {
      setLoading(false);
    }
  }, [params.pageSize, params.sortKey, params.sortDir]);

  useEffect(() => {
    fetchLocations();
  }, [fetchLocations]);

  const filteredRows = useMemo(() => {
    const q = String(tempSearch || "").trim();
    let data = allRows;
    if (params.status === "approved") {
      data = data.filter((row) => row.approved === true);
    } else if (params.status === "pending") {
      data = data.filter((row) => row.approved !== true);
    }
    if (q) {
      data = applyClientSearch(data, tempSearch, { skipSort: !!params.sortKey });
    }
    return sortRowsByKey(data, params.sortKey, params.sortDir);
  }, [allRows, tempSearch, params.sortKey, params.sortDir, params.status]);

  const items = useMemo(() => filteredRows.slice(0, displayLimit), [filteredRows, displayLimit]);
  const totalItems = filteredRows.length;
  const footerFilter = useMemo(
    () =>
      appListFooterFromClientFilter({
        tempSearch,
        sourceRows: allRows,
        filteredRows,
      }),
    [tempSearch, allRows, filteredRows]
  );

  const handleLoadMore = useCallback(() => {
    if (!loading && items.length < totalItems) {
      setDisplayLimit((n) => n + 100);
    }
  }, [loading, items.length, totalItems]);

  const handleFilterApply = (data) => {
    setParams((prev) => ({
      ...prev,
      status: data.approvedStatus || prev.status,
    }));
  };

  const handleReset = () => {
    setTempSearch("");
    setParams({
      pageSize: 1000,
      status: "all",
      sortKey: "location_id",
      sortDir: "desc",
    });
  };

  const extraFilters = useMemo(() => [
    { 
      label: "Status", key: "approvedStatus", value: params.status, 
      options: [
        { label: "All Status", value: "all" }, 
        { label: "Authorized", value: "approved" }, 
        { label: "Pending", value: "pending" }
      ] 
    },
  ], [params.status]);

  const selectedRecord = useMemo(() => filteredRows.find((u) => u.location_id === selected), [filteredRows, selected]);

  const getSelectedRow = useCallback(
    () => filteredRows.find((u) => u.location_id === selected),
    [filteredRows, selected]
  );

  const { openNewModal, openEditModal, openPrintModal, openDeleteModal, tableHotkeyProps } = useListDrawerHotkeys({
    module: "production_location_master",
    modalOpen: modalOpen || qrModalOpen || bulkQrOpen || !!deleteItem,
    selectedId: selected,
    getSelectedRow,
    openAdd: useCallback(() => {
      setEditItem(null);
      setModalMode("add");
      setModalOpen(true);
    }, []),
    openEdit: useCallback((row) => {
      setEditItem(row);
      setModalMode("edit");
      setModalOpen(true);
    }, []),
    openApprove: useCallback((row) => {
      if (isRowApproved(row)) {
        toast.info("This record is already approved. Edit it before approving again.");
        return;
      }
      setEditItem(row);
      setModalMode("approve");
      setModalOpen(true);
    }, []),
    canApproveSelection: useCallback(
      () => Boolean(selected && selectedRecord && !isRowApproved(selectedRecord)),
      [selected, selectedRecord]
    ),
    onApproveBlocked: useCallback(() => {
      if (isRowApproved(selectedRecord)) {
        toast.info("This record is already approved. Edit it before approving again.");
        return;
      }
      toast.info("Select a pending row to open approve (Ctrl+A).");
    }, [selectedRecord]),
    onPrint: useCallback((row) => {
      setQrData(row);
      setQrModalOpen(true);
    }, []),
    canPrintSelection: useCallback(
      () => Boolean(selected) && Boolean(selectedRecord?.approved),
      [selected, selectedRecord?.approved]
    ),
    printBlockedMessage: "Select an authorized location to print its QR label (Ctrl+Alt+P).",
    printModule: "production_location_master",
    printAction: "view",
    openDelete: useCallback((row) => {
      setDeleteItem(row);
    }, []),
    canDeleteSelection: useCallback(() => !!selected, [selected]),
  });

  const HEADERS = [
    ["Code", "location_no", (_v, row) => (
      <div className="flex flex-col leading-tight py-1">
        <span className="font-mono text-indigo-600 font-bold text-[10px] uppercase">
          {getProductionLocationCode(row) || "—"}
        </span>
      </div>
    ), { fixed: true, width: "100px" }],
    ["Area", "process_tag", (v, row) => (
      <span className="font-mono text-[10px] font-bold text-slate-800 uppercase">
        {parseProductionAreaTag(row) || "—"}
      </span>
    ), { width: "72px" }],
    ["Zone", "row_no", (v) => <span className="font-bold text-slate-800 uppercase text-[11px]">{(v || "—").toString().toUpperCase()}</span>, { width: "55px" }],
    ["Number", "rack_no", (v) => <span className="font-bold text-slate-800 uppercase text-[11px]">{v || "—"}</span>, { width: "70px" }],
    ["Item Code", "item_code", (v, row) => (
      <div className="flex flex-col leading-tight min-w-0">
        <span className="font-mono text-[10px] font-bold tracking-tighter truncate" title={v || ""}>{v || "—"}</span>
      </div>
    ), { width: "160px" }],
    ["Item Description", "item_desc", (v) => (
      <div className="flex flex-col leading-tight min-w-0">
        <span className="text-[10px] truncate" title={v || ""}>{v || "—"}</span>
      </div>
    ), { width: "160px" }],
    ["Details", "location_description", (v) => <span className="text-[10px] text-slate-500 italic whitespace-normal break-words leading-tight">{v || "—"}</span>, { width: "180px", wrap: true }],
    ["Status", "approved", (v) => (
      <span className={`px-2 py-0.5 text-[9px] font-black uppercase border ${v ? "bg-emerald-50 text-emerald-600 border-emerald-100" : "bg-amber-50 text-amber-600 border-amber-100"}`}>
        {v ? "● AUTHORIZED" : "○ PENDING"}
      </span>
    ), { width: "120px" }],
    ...auditHeaders(),
  ];

  const { exporting, handleExport, exportDisabled } = useListPageExport({
    moduleName: "Production Location Master",
    rows: filteredRows,
    headers: HEADERS,
  });

  return (
    <div className={LIST_PAGE_SHELL}>
      <div className="bg-white border border-slate-300 flex flex-col flex-1 min-h-0 rounded-none shadow-sm overflow-hidden">
        
        <ListPageToolbar>
          <ListPageToolbarLayout
            actions={
              <>
              <ActionButton module="production_location_master" action="add" label="New" icon={Plus} onClick={openNewModal} className="rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none" />
              <ActionButton
                module="production_location_master"
                action="add"
                variant="outline"
                label="Clone"
                icon={Copy}
                disabled={!selected}
                onClick={() => {
                  if (!selectedRecord) return;
                  setEditItem(selectedRecord);
                  setModalMode("add");
                  setModalOpen(true);
                }}
                className="rounded-none h-9 bg-white text-[11px] font-bold uppercase px-4 border-slate-300 shadow-none"
              />
              <ActionButton module="production_location_master" action="edit" variant="outline" label="Edit" icon={Edit3} disabled={!selected} record={selectedRecord} onClick={openEditModal} className="rounded-none h-9 bg-white text-[11px] font-bold uppercase px-4 border-slate-300 shadow-none" />
              <ActionButton module="production_location_master" action="authorize" variant="outline" label="Approve" icon={CheckCircle} disabled={!selected || isRowApproved(selectedRecord)} onClick={() => { if (isRowApproved(selectedRecord)) { toast.info("This record is already approved. Edit it before approving again."); return; } setEditItem(selectedRecord); setModalMode("approve"); setModalOpen(true); }} className="rounded-none h-9 bg-white text-[11px] font-bold uppercase px-4 border-slate-300 text-emerald-600 shadow-none" />
              <ActionButton module="production_location_master" action="delete" variant="danger" label="Delete" icon={Trash2} disabled={!selected} onClick={() => setDeleteItem(selectedRecord)} className="rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none" />
              
              <div className="hidden sm:block w-px h-6 bg-slate-300 mx-1" />
              
              <PrintActionButton module="production_location_master" variant="outline" label="Print QR" icon={Printer} disabled={!selected || !selectedRecord?.approved} onClick={openPrintModal} title="Print QR label (Ctrl+Alt+P / Ctrl+P in app)" className="rounded-none h-9 bg-white text-[11px] font-bold uppercase px-4 border-slate-300 shadow-none" />

              <ActionButton
                module="production_location_master"
                action="view"
                variant="outline"
                label="Bulk QR"
                icon={Layers}
                onClick={() => setBulkQrOpen(true)}
                title={`Select multiple authorized locations to print or download QR labels (${rmLocationLabelSizeText()})`}
                className="rounded-none h-9 bg-white text-[11px] font-bold uppercase px-4 border-slate-300 shadow-none"
              />

              <button onClick={() => fetchLocations()} className="h-9 px-3 border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 rounded-none flex items-center justify-center gap-2 text-[11px] font-bold uppercase transition-all shadow-none">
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
            instantClientExtras
            showSearchButton={false}
            applyOnSearchEnter={false}
            extraFilters={extraFilters}
            onApply={handleFilterApply}
            onReset={handleReset}
            searchValue={tempSearch}
            onSearchChange={setTempSearch}
            searchPlaceholder="Search by code, area, zone, item, or details"
            searchLabel="Search Locations"
            searchVariant="quick"
          />
        </ListPageFilterStrip>

        <div className="flex-1 min-h-0 h-0 relative bg-white flex flex-col overflow-hidden isolate z-0">
            <DataTable
              headers={HEADERS} data={items} loading={loading}
              viewMode={viewMode} allowCopy={true} {...tableHotkeyProps} showSelection={true}
              emptyIcon={MapPin} sortKey={params.sortKey ?? ""} sortDir={params.sortDir}
              onSort={(key) => {
                setDisplayLimit(100);
                setParams((p) => ({
                  ...p,
                  sortKey: key,
                  sortDir: p.sortKey === key && p.sortDir === "asc" ? "desc" : "asc",
                }));
              }}
              selectedId={selected} onSelect={setSelected}
              getRowId={(item) => item.location_id}
              onLoadMore={handleLoadMore}
              hasMore={items.length < totalItems}
              totalItems={totalItems}
              cardConfig={{
                titleKey: "location_no",
                tagsKeys: ["approved"],
                detailKeys: ["process_tag", "row_no", "rack_no", "item_code", "item_desc", "location_description"],
                footerKey: "created_at",
                className: "rounded-none border border-slate-200 shadow-none"
              }}
            />
        </div>

        <AppListFooter
          shown={items.length}
          total={totalItems}
          noun="Locations"
          selected={selected}
          selectedRecord={selectedRecord}
          selectionLabel={(r) => {
            const loc = getProductionLocationCode(r) || "—";
            const area = parseProductionAreaTag(r) || "—";
            const zone = (r?.row_no || "—").toString().toUpperCase();
            return `Selected: ${loc} | Area: ${area} | Zone: ${zone} | No: ${r?.rack_no ?? "—"}`;
          }}
          onClearSelection={() => setSelected(null)}
          {...footerFilter}
        />
      </div>

      {modalOpen && (
        <LocationModal open={modalOpen} onClose={() => setModalOpen(false)} onSuccess={() => { fetchLocations(); setSelected(null); }} editData={editItem} mode={modalMode} />
      )}
      
      {deleteItem && (
        <DeleteModal item={deleteItem} onClose={() => setDeleteItem(null)} onSuccess={() => { fetchLocations(); setSelected(null); }} service={locationService} entityLabel="Location" idKey="location_id" moduleSlug="production_location_master" />
      )}

      {qrModalOpen && (
        <LocationQRDrawer isOpen={qrModalOpen} onClose={() => { setQrModalOpen(false); setQrData(null); }} data={qrData} />
      )}

      <LocationBulkQRDrawer
        isOpen={bulkQrOpen}
        onClose={() => setBulkQrOpen(false)}
        locations={filteredRows}
      />
    </div>
  );
}

