"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dayjs from "dayjs";
import { Plus, Edit3, Eye, Trash2, RefreshCcw, ClipboardPen } from "lucide-react";
import { toast } from "react-toastify";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import { useListDrawerHotkeys } from "@/platform/hooks/list/useListDrawerHotkeys";
import { useListPageExport } from "@/platform/hooks/list/useListPageExport";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { applyClientSearch, sortRowsByKey } from "@/ui/common/list/clientListSearch";
import DataTable from "@/ui/primitives/DataTable";
import ActionButton from "@/ui/primitives/ActionButton";
import DeleteModal from "@/ui/common/modals/DeleteModal";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import { ListPageToolbar, ListPageToolbarLayout } from "@/ui/common/list/ListPageToolbar";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import AppListFooter from "@/ui/common/list/listPageFooter";
import { IMS_LIST_PAGE_SHELL, IMS_TABLE_CELL_NUMBER } from "@/ui/common/list/listPageShellClasses";
import { auditPair } from "@/platform/utils/list/auditListUi";
import { isMobileDevice } from "@/platform/utils/pwa/pwa";
import { entryService } from "@/apps/production/lib/services/entry";
import EntryModal from "./EntryModal";
import RouteCard from "./RouteCard";

const MODULE = "production_entry";
const BTN = "rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none shrink-0";

/** Inclusive window: today and previous (days-1). days <= 0 → no min. */
function viewDateBounds(days) {
  const max = dayjs().format("YYYY-MM-DD");
  const d = Number(days);
  return { minDate: d > 0 ? dayjs().subtract(d - 1, "day").format("YYYY-MM-DD") : "", maxDate: max };
}

const DEPT_LABEL = { 0: "Production", 1: "Job Work" };

const cell = (v, cls = "") => (
  <span className={`text-[11px] text-slate-700 truncate block ${cls}`.trim()}>{v || "—"}</span>
);
const num = (v) => cell(v == null || v === "" ? "" : String(v), "tabular-nums");
/** Qty + item gweight → kg (info only). */
const qtyWithKg = (v, row) => {
  if (v == null || v === "") return cell("");
  const q = Number(v);
  if (!Number.isFinite(q)) return cell(String(v), "tabular-nums");
  const w = Number(row?.gweight);
  const kg = Number.isFinite(w) && w > 0 && q > 0 ? Math.round(w * q * 1000) / 1000 : null;
  return (
    <span className="text-[11px] text-slate-700 tabular-nums whitespace-nowrap">
      {q}
      {kg != null ? <span className="text-slate-400 font-semibold"> ({kg} kg)</span> : null}
    </span>
  );
};
const BADGE =
  "inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-tight bg-slate-100 text-slate-600 border border-slate-200";
const HEADERS = [
  [
    "Doc No",
    "docno",
    (v) => (
      <span className={`${IMS_TABLE_CELL_NUMBER} font-mono tabular-nums text-slate-700`}>
        {v != null && v !== "" ? String(v) : "—"}
      </span>
    ),
    { width: "80px", fixed: true, align: "right", copyValue: (row) => row.docno ?? "—" },
  ],
  // ["Dept", "dept", (v) => cell(DEPT_LABEL[Number(v)] || String(v ?? "")), { width: "100px" }],
  ["Date", "docdt", (v) => cell(String(v || "").slice(0, 10), "tabular-nums"), { width: "100px", cardLabel: "Date" }],
  [
    "Shift",
    "shift_name",
    (v, row) => cell(v || (Number(row?.shift) >= 1 ? String(row.shift) : "")),
    {
      width: "70px",
      copyValue: (r) => r.shift_name || String(r.shift ?? "—"),
      cardBadgeClass: BADGE,
      cardRender: (v, row) => v || (Number(row?.shift) >= 1 ? String(row.shift) : "—"),
    },
  ],
  [
    "JC",
    "pjobcardno",
    (v, row) => cell(v || row?.jc, "font-bold uppercase text-slate-800"),
    {
      width: "110px",
      copyValue: (r) => r.pjobcardno || r.jc || "—",
      cardRender: (v, row) => (
        <span className="font-black uppercase tracking-wide text-slate-800">{v || row?.jc || "—"}</span>
      ),
    },
  ],
  [
    "Machine",
    "machine_name",
    (v) => cell(v),
    {
      width: "120px",
      copyValue: (r) => r.machine_name || String(r.machine ?? "—"),
      cardBadgeClass: BADGE,
      cardRender: (v, row) => v || (row?.machine != null ? String(row.machine) : "—"),
    },
  ],
  ["Cavity", "cavity", num, { width: "70px", cardLabel: "Cavity" }],
  ["Cycle", "cycle", num, { width: "70px", cardLabel: "Cycle" }],
  ["Target", "tqty", qtyWithKg, { width: "110px", cardLabel: "Target", cardRender: qtyWithKg }],
  ["Prd Qty", "pqty", qtyWithKg, { width: "110px", cardLabel: "Production", cardRender: qtyWithKg }],
  ["Lose", "lqty", qtyWithKg, { width: "100px", cardLabel: "Lose", cardRender: qtyWithKg }],
  ["Rej Qty", "rqty", qtyWithKg, { width: "110px", cardLabel: "Reject", cardRender: qtyWithKg }],
  ["OK Qty", "oqty", qtyWithKg, { width: "110px", cardLabel: "OK", cardRender: qtyWithKg }],
  ["I4 Qty", "i4qty", qtyWithKg, { width: "100px", cardLabel: "I4", cardRender: qtyWithKg }],
  ["Operator", "opname", (v) => cell(v), { width: "140px", cardLabel: "Operator" }],
  ["QC", "qcname", (v) => cell(v), { width: "120px", cardLabel: "QC" }],
  ["Remark", "remark", (v) => cell(v), { width: "180px", cardLabel: "Remark", cardDetailFullWidth: true }],
  ...auditPair("Created", "userc", "datec"),
  ...auditPair("Updated", "usere", "datee", { hideUnlessNameKey: "usere" }),
];

/** Card board — only key fields: JC · Doc/Shift/Machine · Date · Prd/OK (+ kg) · Operator. */
const ENTRY_CARD_CONFIG = {
  titleKey: "pjobcardno",
  tagsKeys: ["docno", "shift_name", "machine_name"],
  detailKeys: ["docdt", "pqty", "oqty", "opname"],
  footerKey: "remark",
};

export default function ProductionEntryPage() {
  const canAccess = useCanAccess();
  const dateBounds = useMemo(() => viewDateBounds(canAccess(MODULE, "view").days), [canAccess]);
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
  const [phoneMode, setPhoneMode] = useState(false);

  /** Keep From/To inside view-days window when permission days apply. */
  useEffect(() => {
    const { minDate, maxDate } = dateBounds;
    if (!minDate && !maxDate) return;
    setParams((p) => {
      let from_date = p.from_date || "";
      let to_date = p.to_date || "";
      if (minDate && from_date && from_date < minDate) from_date = minDate;
      if (maxDate && from_date && from_date > maxDate) from_date = maxDate;
      if (minDate && to_date && to_date < minDate) to_date = minDate;
      if (maxDate && to_date && to_date > maxDate) to_date = maxDate;
      if (from_date === p.from_date && to_date === p.to_date) return p;
      return { ...p, from_date, to_date };
    });
  }, [dateBounds]);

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

  const openAddEntry = useCallback(() => {
    setPhoneMode(isMobileDevice());
    setEditItem(null);
    setModalMode("add");
    setModalOpen(true);
  }, []);

  const openViewEntry = useCallback((row) => {
    if (!row) return;
    setPhoneMode(false);
    setEditItem(row);
    setModalMode("view");
    setModalOpen(true);
  }, []);

  const openEditEntry = useCallback((row) => {
    setPhoneMode(isMobileDevice());
    setEditItem(row);
    setModalMode("edit");
    setModalOpen(true);
  }, []);

  const { openNewModal, openEditModal, tableHotkeyProps } = useListDrawerHotkeys({
    module: MODULE,
    modalOpen: modalOpen || !!deleteItem,
    selectedId: selected,
    getSelectedRow,
    openAdd: openAddEntry,
    openEdit: openEditEntry,
    openDelete: useCallback((row) => setDeleteItem(row), []),
    canDeleteSelection: useCallback(
      () => !!selected && canAccess(MODULE, "delete").allowed,
      [selected, canAccess]
    ),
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
                <ActionButton
                  module={MODULE}
                  action="view"
                  variant="outline"
                  label="View"
                  icon={Eye}
                  disabled={!selected}
                  record={selectedRecord}
                  onClick={() => openViewEntry(selectedRecord)}
                  title="View selected entry"
                  className={`${BTN} bg-white border-slate-300`}
                />
                <ActionButton module={MODULE} action="edit" variant="outline" label="Edit" icon={Edit3} disabled={!selected} record={selectedRecord} onClick={openEditModal} className={`${BTN} bg-white border-slate-300`} />
                <RouteCard jc={selectedRecord?.pjobcardno || selectedRecord?.jc || ""} docno={selectedRecord?.docno} />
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
            minDate={dateBounds.minDate || undefined}
            maxDate={dateBounds.maxDate || undefined}
            onApply={(data) => {
              const { minDate, maxDate } = dateBounds;
              let from_date = data.fromDate || "";
              let to_date = data.toDate || "";
              if (minDate && from_date && from_date < minDate) from_date = minDate;
              if (maxDate && from_date && from_date > maxDate) from_date = maxDate;
              if (minDate && to_date && to_date < minDate) to_date = minDate;
              if (maxDate && to_date && to_date > maxDate) to_date = maxDate;
              setParams((p) => ({ ...p, from_date, to_date }));
            }}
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
            cardConfig={ENTRY_CARD_CONFIG}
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
          selectionLabel={(row) => row?.pjobcardno || row?.jc || (row?.docno != null ? `#${row.docno}` : "—")}
          onClearSelection={() => setSelected(null)}
        />
      </div>

      {modalOpen ? (
        <EntryModal
          open={modalOpen}
          mode={modalMode}
          editData={editItem}
          phoneMode={phoneMode}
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
