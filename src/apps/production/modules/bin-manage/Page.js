"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Edit3, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "react-toastify";
import { binManageService } from "@/apps/production/lib/services/binManage";
import { binManageEndDisplay, binManageLocationDisplay, binManageStartDisplay, binManageTransferModeLabel, binManageTypeLabel, binManageTypeTone } from "@/apps/production/lib/helpers/binManageHelper";
import BinManageStartModal from "@/apps/production/modules/bin-manage/BinManageStartModal";
import { IMS_LIST_PAGE_SHELL } from "@/ui/common/list/listPageShellClasses";
import AppListFooter from "@/ui/common/list/listPageFooter";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import { useListDrawerHotkeys } from "@/platform/hooks/list/useListDrawerHotkeys";
import ActionButton from "@/ui/primitives/ActionButton";
import { ListPageToolbar, ListPageToolbarLayout, LIST_PAGE_ACTION_CLASS } from "@/ui/common/list/ListPageToolbar";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import { useViewDateFilterDefaults } from "@/ui/common/list/dateFilterDefaults";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { applyClientSearch, nextSortParams, sortRowsByKey } from "@/ui/common/list/clientListSearch";
import DataTable from "@/ui/primitives/DataTable";
import DeleteModal from "@/ui/common/modals/DeleteModal";
import { auditPair } from "@/platform/utils/list/auditListUi";

const MOD = "production_bin_manage";
const TYPE_OPTIONS = [
  { label: "All types", value: "" },
  { label: "Assign", value: "assign" },
  { label: "Transfer", value: "transfer" },
  { label: "Relieve", value: "relieve" },
  { label: "Location", value: "location" },
];

const cell = (v) => <span className="text-[10px] text-slate-700 truncate block">{v || "—"}</span>;
const mono = (v) => (
  <span className="font-mono font-bold text-slate-800 text-[10px] tracking-tight truncate block">{v || "—"}</span>
);

export default function BinManagePage() {
  const canAccess = useCanAccess();
  const viewAccess = useMemo(() => canAccess(MOD, "view"), [canAccess]);
  const dateFilterDefaults = useViewDateFilterDefaults(viewAccess);

  const [viewMode, handleViewMode] = useViewMode();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tempSearch, setTempSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [sort, setSort] = useState({ sortKey: "created_at", sortDir: "desc" });
  const [selected, setSelected] = useState(null);
  const [startOpen, setStartOpen] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [deleteItem, setDeleteItem] = useState(null);
  const [fromDate, setFromDate] = useState(dateFilterDefaults.from);
  const [toDate, setToDate] = useState(dateFilterDefaults.to);

  useEffect(() => {
    if (!dateFilterDefaults.from && !dateFilterDefaults.to) return;
    setFromDate(dateFilterDefaults.from);
    setToDate(dateFilterDefaults.to);
  }, [dateFilterDefaults.from, dateFilterDefaults.to]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await binManageService.getAll({
        page: 1,
        limit: 1000,
        filters: {
          type: typeFilter || null,
          from_date: fromDate || null,
          to_date: toDate || null,
        },
        search: tempSearch || null,
      });
      setRows(Array.isArray(res?.data) ? res.data : []);
    } catch (err) {
      toast.error(err?.message || "Failed to load");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [typeFilter, fromDate, toDate, tempSearch]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const searched = applyClientSearch(rows, tempSearch, {
      getParts: (r) => [
        r.id,
        r.type,
        binManageTypeLabel(r.type),
        r.start_bin,
        r.end_bin,
        r.mode,
        r.pjobcardno,
        r.qty,
        r.remark,
        r.created_by,
        r.updated_by,
        r.data?.code,
        r.data?.start_code,
        r.data?.end_code,
        r.data?.lid,
        r.data?.location_no,
        r.location_no,
      ],
      skipSort: Boolean(sort.sortKey),
    });
    if (!sort.sortKey) return searched;
    return sortRowsByKey(searched, sort.sortKey, sort.sortDir);
  }, [rows, tempSearch, sort]);

  const selectedRow = useMemo(
    () => filtered.find((r) => String(r.id) === String(selected)) ?? null,
    [filtered, selected]
  );
  const getSelectedRow = useCallback(
    () => filtered.find((r) => String(r.id) === String(selected)) ?? null,
    [filtered, selected]
  );

  const canDeleteSelection = useMemo(
    () => Boolean(selectedRow && Number(selectedRow?.id) > 0 && !selectedRow?.is_deleted),
    [selectedRow]
  );

  const canEditSelection = useMemo(
    () => Boolean(selectedRow && Number(selectedRow?.id) > 0 && !selectedRow?.is_deleted),
    [selectedRow]
  );

  const selectionLabel = useCallback((r) => {
    const bin = binManageStartDisplay(r) || binManageEndDisplay(r) || "—";
    return `Selected: #${r?.id ?? "—"} · ${binManageTypeLabel(r?.type)} · ${bin}${r?.pjobcardno ? ` · ${r.pjobcardno}` : ""}`;
  }, []);

  const openAdd = useCallback(() => {
    setEditItem(null);
    setStartOpen(true);
  }, []);

  const openEdit = useCallback((row) => {
    if (!row?.id) {
      toast.info("Select a row to edit.");
      return;
    }
    setEditItem(row);
    setStartOpen(true);
  }, []);

  const { openNewModal, tableHotkeyProps } = useListDrawerHotkeys({
    module: MOD,
    modalOpen: startOpen || !!deleteItem,
    selectedId: selected,
    getSelectedRow,
    openAdd,
    openEdit,
    canEditSelection: useCallback(() => canEditSelection, [canEditSelection]),
    openDelete: useCallback((row) => setDeleteItem(row), []),
    canDeleteSelection: useCallback(() => canDeleteSelection, [canDeleteSelection]),
  });

  const HEADERS = useMemo(
    () => [
      [
        "Type",
        "type",
        (v) => (
          <span className={`px-2 py-0.5 text-[9px] font-black uppercase border ${binManageTypeTone(v)}`}>
            {binManageTypeLabel(v)}
          </span>
        ),
        { width: "88px", fixed: true },
      ],
      [
        "Start",
        "start_bin",
        (_v, row) => mono(binManageStartDisplay(row)),
        { width: "130px", copyValue: (r) => binManageStartDisplay(r) || "" },
      ],
      [
        "End",
        "end_bin",
        (_v, row) => mono(binManageEndDisplay(row)),
        { width: "130px", copyValue: (r) => binManageEndDisplay(r) || "" },
      ],
      [
        "Mode",
        "mode",
        (v, row) => cell(row.type === "transfer" ? binManageTransferModeLabel(v) : null),
        { width: "72px" },
      ],
      [
        "Job Card",
        "pjobcardno",
        (v) => <span className="font-mono font-bold text-slate-800 text-[10px]">{v || "—"}</span>,
        { width: "110px" },
      ],
      [
        "Qty",
        "qty",
        (v, row) => {
          if (row?.data?.setup && !(Number(v) > 0)) return cell(null);
          return (
            <span className="text-[10px] font-bold tabular-nums text-slate-800">
              {v != null && v !== "" ? v : "—"}
            </span>
          );
        },
        { width: "70px" },
      ],
      [
        "Location",
        "location_no",
        (_v, row) => cell(binManageLocationDisplay(row)),
        { width: "100px", copyValue: (r) => binManageLocationDisplay(r) || "" },
      ],
      ["Remark", "remark", cell, { width: "160px" }],
      ...auditPair("Created", "created_by", "created_at"),
      ...auditPair("Updated", "updated_by", "updated_at", { hideUnlessNameKey: "updated_by" }),
    ],
    []
  );

  const extraFilters = useMemo(
    () => [
      {
        label: "Type",
        key: "registerType",
        value: typeFilter,
        preserveOrder: true,
        variant: "quick",
        options: TYPE_OPTIONS,
      },
    ],
    [typeFilter]
  );

  return (
    <div className={IMS_LIST_PAGE_SHELL}>
      <div className="bg-white border border-slate-300 flex flex-col flex-1 min-h-0 overflow-hidden rounded-none shadow-sm">
        <ListPageToolbar>
          <ListPageToolbarLayout
            actions={
              <>
                <ActionButton
                  module={MOD}
                  action="add"
                  label="New"
                  icon={Plus}
                  disabled={startOpen}
                  onClick={openNewModal}
                  title="Assign, transfer, relieve, or set location"
                  className={`${LIST_PAGE_ACTION_CLASS} px-3 sm:px-4`}
                />
                <ActionButton
                  module={MOD}
                  action="edit"
                  label="Edit"
                  icon={Edit3}
                  disabled={!canEditSelection || startOpen}
                  onClick={() => openEdit(selectedRow)}
                  title="Edit selected register"
                  className={`${LIST_PAGE_ACTION_CLASS} px-3 sm:px-4`}
                />
                <ActionButton
                  module={MOD}
                  action="delete"
                  variant="danger"
                  label="Delete"
                  icon={Trash2}
                  disabled={!canDeleteSelection || startOpen}
                  onClick={() => selectedRow && setDeleteItem(selectedRow)}
                  title="Remove register log. Setup (qty 0) also clears JC stamp if no other setup remains."
                  className={`${LIST_PAGE_ACTION_CLASS} px-3 sm:px-4`}
                />
                <div className="hidden sm:block w-px h-6 bg-slate-300 mx-0.5 shrink-0" />
                <button
                  type="button"
                  onClick={load}
                  aria-label="Refresh"
                  className={`${LIST_PAGE_ACTION_CLASS} px-3 border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 flex items-center justify-center`}
                >
                  <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
                </button>
              </>
            }
            viewToggle={<ListPageExportToggle viewMode={viewMode} setMode={handleViewMode} disabled={loading} />}
          />
        </ListPageToolbar>

        <ListPageFilterStrip>
          <DateRangeFilter
            key={`${fromDate}-${toDate}`}
            showDate
            fromDate={fromDate || ""}
            toDate={toDate || ""}
            minDate={dateFilterDefaults.minDate}
            maxDate={dateFilterDefaults.maxDate}
            instantClientExtras
            searchVariant="quick"
            applyOnSearchEnter={false}
            extraFilters={extraFilters}
            searchValue={tempSearch}
            onSearchChange={setTempSearch}
            onReset={() => {
              setTempSearch("");
              setTypeFilter("");
              setFromDate(dateFilterDefaults.from);
              setToDate(dateFilterDefaults.to);
              setSelected(null);
            }}
            onApply={(data) => {
              setFromDate(String(data?.fromDate || "").slice(0, 10));
              setToDate(String(data?.toDate || "").slice(0, 10));
            }}
            onExtraFilterChange={(key, value) => {
              if (key === "registerType") {
                setTypeFilter(String(value ?? ""));
                setSelected(null);
              }
            }}
            searchPlaceholder="Bin, JC, type, remark…"
            searchLabel="Quick Search"
          />
        </ListPageFilterStrip>

        <div className="flex-1 min-h-0 h-0 relative bg-white flex flex-col overflow-hidden isolate z-0">
          <DataTable
            key={`${typeFilter}-${viewMode}`}
            headers={HEADERS}
            data={filtered}
            loading={loading}
            viewMode={viewMode}
            selectedId={selected}
            onSelect={setSelected}
            getRowId={(r) => String(r.id)}
            allowCopy
            sortKey={sort.sortKey}
            sortDir={sort.sortDir}
            onSort={(key) => setSort((prev) => nextSortParams(prev, key))}
            emptyMessage="No bin movements yet."
            {...tableHotkeyProps}
          />
        </div>

        <AppListFooter
          shown={filtered.length}
          total={rows.length}
          noun="register rows"
          selected={selected}
          selectedRecord={selectedRow}
          selectionLabel={selectionLabel}
          onClearSelection={() => setSelected(null)}
        />
      </div>

      <BinManageStartModal
        open={startOpen}
        editItem={editItem}
        onClose={() => {
          setStartOpen(false);
          setEditItem(null);
        }}
        onDone={() => {
          toast.success(editItem?.id ? "Updated successfully." : "Saved successfully.");
          setEditItem(null);
          void load();
        }}
      />

      {deleteItem ? (
        <DeleteModal
          item={deleteItem}
          onClose={() => setDeleteItem(null)}
          onSuccess={() => {
            setDeleteItem(null);
            setSelected(null);
            load();
          }}
          service={binManageService}
          entityLabel="Bin register"
          idKey="id"
          titleKey="end_bin"
          warningMessage="Removes the register log. Setup assign (qty 0) also clears the JC stamp on the bin when no other setup remains. Qty moves are not reversed."
          moduleSlug={MOD}
        />
      ) : null}
    </div>
  );
}
