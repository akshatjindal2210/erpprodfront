"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Edit3, Trash2, RefreshCcw, ClipboardPen } from "lucide-react";
import { toast } from "react-toastify";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import { useListDrawerHotkeys } from "@/platform/hooks/list/useListDrawerHotkeys";
import { useListPageExport } from "@/platform/hooks/list/useListPageExport";
import { formatDateTime } from "@/platform/utils/core/utilHelper";
import { applyClientSearch, sortRowsByKey } from "@/ui/common/list/clientListSearch";
import DataTable from "@/ui/primitives/DataTable";
import ActionButton from "@/ui/primitives/ActionButton";
import DeleteModal from "@/ui/common/modals/DeleteModal";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import { ListPageToolbar, ListPageToolbarLayout } from "@/ui/common/list/ListPageToolbar";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import AppListFooter from "@/ui/common/list/listPageFooter";
import { IMS_LIST_PAGE_SHELL } from "@/ui/common/list/listPageShellClasses";
import { entryService } from "@/apps/production/lib/services/entry";
import EntryModal from "./EntryModal";

const MODULE = "production_entry";
const BTN = "rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none shrink-0";

const HEADERS = [
  ["Doc", "docno", (v) => <span className="font-mono text-indigo-600 font-bold text-[10px]">{v}</span>, { width: "80px", fixed: true }],
  ["Date", "docdt", (v) => <span className="text-[11px] font-bold text-slate-800">{String(v || "").slice(0, 10) || "—"}</span>, { width: "100px" }],
  ["Shift", "shift", (v) => <span className="text-[11px] font-bold">{v ?? "—"}</span>, { width: "60px", align: "center" }],
  ["JC", "jc", (v) => <span className="font-bold text-slate-800 uppercase text-[11px]">{v || "—"}</span>, { width: "120px" }],
  ["Machine", "machine_name", (v, row) => (
    <div className="flex flex-col leading-tight py-0.5">
      <span className="text-[11px] font-bold text-slate-800">{v || "—"}</span>
      <span className="text-[9px] text-slate-400">#{row.machine}{row.machine_no ? ` · ${row.machine_no}` : ""}</span>
    </div>
  ), { width: "160px", copyValue: (r) => `${r.machine_name || ""} (${r.machine})` }],
  ["Cavity", "cavity", (v) => <span className="text-[10px] tabular-nums">{v ?? "—"}</span>, { width: "70px" }],
  ["Cycle", "cycle", (v) => <span className="text-[10px] tabular-nums">{v ?? "—"}</span>, { width: "70px" }],
  ["Prd Qty", "prd_qty", (v) => <span className="font-bold text-[11px] tabular-nums">{v ?? "—"}</span>, { width: "80px" }],
  ["Rej Qty", "rej_qty", (v) => <span className="text-[10px] tabular-nums">{v ?? "—"}</span>, { width: "80px" }],
  ["Operator", "operator", (v) => <span className="text-[10px] text-slate-600 truncate block max-w-[140px]">{v || "—"}</span>, { width: "140px" }],
  ["By", "created_by", (v) => (
    <span className={`text-[9px] font-black uppercase ${String(v || "").toLowerCase() === "system" ? "text-indigo-600" : "text-slate-500"}`}>
      {v || "—"}
    </span>
  ), { width: "90px" }],
  ["Created", "created_at", (v) => <span className="text-[10px] text-slate-400 font-medium">{formatDateTime(v)}</span>, { width: "140px" }],
];

export default function ProductionEntryPage() {
  const [loading, setLoading] = useState(true);
  const [viewMode, handleViewMode] = useViewMode();
  const [params, setParams] = useState({ from_date: "", to_date: "", sortKey: "docdt", sortDir: "desc" });
  const [tempSearch, setTempSearch] = useState("");
  const [allRows, setAllRows] = useState([]);
  const [displayLimit, setDisplayLimit] = useState(100);
  const [selected, setSelected] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState("add");
  const [editItem, setEditItem] = useState(null);
  const [deleteItem, setDeleteItem] = useState(null);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    try {
      const body = await entryService.getAll({
        from_date: params.from_date || undefined,
        to_date: params.to_date || undefined,
      });
      setAllRows(Array.isArray(body?.data) ? body.data : []);
    } catch (err) {
      toast.error(err?.message || "Failed to load entries");
      setAllRows([]);
    } finally {
      setLoading(false);
    }
  }, [params.from_date, params.to_date]);

  useEffect(() => { fetchRows(); }, [fetchRows]);
  useEffect(() => { setDisplayLimit(100); }, [tempSearch, params.from_date, params.to_date]);

  const filteredRows = useMemo(() => {
    let data = allRows;
    if (String(tempSearch || "").trim()) {
      data = applyClientSearch(allRows, tempSearch, { skipSort: !!params.sortKey });
    }
    return sortRowsByKey(data, params.sortKey, params.sortDir);
  }, [allRows, tempSearch, params.sortKey, params.sortDir]);

  const items = useMemo(() => filteredRows.slice(0, displayLimit), [filteredRows, displayLimit]);
  const totalItems = filteredRows.length;
  const selectedRecord = useMemo(() => filteredRows.find((r) => r.docno === selected), [filteredRows, selected]);
  const getSelectedRow = useCallback(() => filteredRows.find((r) => r.docno === selected), [filteredRows, selected]);

  const { openNewModal, openEditModal, tableHotkeyProps } = useListDrawerHotkeys({
    module: MODULE,
    modalOpen: modalOpen || !!deleteItem,
    selectedId: selected,
    getSelectedRow,
    openAdd: useCallback(() => { setEditItem(null); setModalMode("add"); setModalOpen(true); }, []),
    openEdit: useCallback((row) => { setEditItem(row); setModalMode("edit"); setModalOpen(true); }, []),
    openDelete: useCallback((row) => setDeleteItem(row), []),
    canDeleteSelection: useCallback(() => !!selected, [selected]),
  });

  const { exporting, handleExport, exportDisabled } = useListPageExport({
    moduleName: "Production Entry",
    rows: filteredRows,
    headers: HEADERS,
  });

  return (
    <div className={IMS_LIST_PAGE_SHELL}>
      <div className="bg-white border border-slate-300 flex flex-col flex-1 min-h-0 rounded-none shadow-sm overflow-hidden">
        <ListPageToolbar>
          <ListPageToolbarLayout
            actions={
              <>
                <ActionButton module={MODULE} action="add" label="New" icon={Plus} onClick={openNewModal} title="Ctrl+Alt+N" className={BTN} />
                <ActionButton module={MODULE} action="edit" variant="outline" label="Edit" icon={Edit3} disabled={!selected} record={selectedRecord} onClick={openEditModal} className={`${BTN} bg-white border-slate-300`} />
                <ActionButton module={MODULE} action="delete" variant="danger" label="Delete" icon={Trash2} disabled={!selected} onClick={() => setDeleteItem(selectedRecord)} className={BTN} />
                <div className="hidden sm:block w-px h-6 bg-slate-300 mx-1 shrink-0" />
                <button type="button" onClick={fetchRows} className="h-9 px-3 border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 rounded-none flex items-center justify-center gap-2 text-[11px] font-bold uppercase shadow-none shrink-0">
                  <RefreshCcw size={14} className={loading ? "animate-spin" : ""} />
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
            fromDate={params.from_date}
            toDate={params.to_date}
            onApply={(data) => setParams((p) => ({
              ...p,
              from_date: data.fromDate || "",
              to_date: data.toDate || "",
            }))}
            onReset={() => {
              setTempSearch("");
              setParams({ from_date: "", to_date: "", sortKey: "docdt", sortDir: "desc" });
            }}
            searchValue={tempSearch}
            onSearchChange={setTempSearch}
            searchPlaceholder="JC, machine, operator..."
            searchLabel="Search Entry"
          />
        </ListPageFilterStrip>

        <div className="flex-1 min-h-0 h-0 relative bg-white flex flex-col overflow-hidden isolate z-0">
          <DataTable
            headers={HEADERS}
            data={items}
            loading={loading}
            viewMode={viewMode}
            allowCopy
            showSelection
            emptyIcon={ClipboardPen}
            emptyMessage="No production entries"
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
            selectedId={selected}
            onSelect={setSelected}
            getRowId={(r) => r.docno}
            onLoadMore={() => { if (!loading && items.length < totalItems) setDisplayLimit((n) => n + 100); }}
            hasMore={items.length < totalItems}
            totalItems={totalItems}
            {...tableHotkeyProps}
          />
        </div>

        <AppListFooter
          shown={items.length}
          total={totalItems}
          noun="Entries"
          selected={selected}
          selectedRecord={selectedRecord}
          selectionLabel={(row) => row?.jc || (row?.docno != null ? `#${row.docno}` : "—")}
          onClearSelection={() => setSelected(null)}
        />
      </div>

      {modalOpen ? (
        <EntryModal
          open={modalOpen}
          mode={modalMode}
          editData={editItem}
          onClose={() => setModalOpen(false)}
          onSuccess={() => { fetchRows(); setSelected(null); }}
        />
      ) : null}

      {deleteItem ? (
        <DeleteModal
          item={deleteItem}
          onClose={() => setDeleteItem(null)}
          onSuccess={() => { fetchRows(); setSelected(null); }}
          service={entryService}
          entityLabel="Production Entry"
          idKey="docno"
          titleKey="docno"
          moduleSlug={MODULE}
        />
      ) : null}
    </div>
  );
}
