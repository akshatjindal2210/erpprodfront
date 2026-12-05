"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { History, RefreshCcw } from "lucide-react";
import { toast } from "react-toastify";
import DataTable from "@/ui/primitives/DataTable";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import { useListPageExport } from "@/platform/hooks/list/useListPageExport";
import { ListPageToolbar, ListPageToolbarLayout } from "@/ui/common/list/ListPageToolbar";
import { useViewDateFilterDefaults } from "@/ui/common/list/dateFilterDefaults";
import { applyClientSearch, fetchAllListPages, sortRowsByKey } from "@/ui/common/list/clientListSearch";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { formatDateTime } from "@/platform/utils/core/utilHelper";
import { IMS_LIST_PAGE_SHELL, IMS_TABLE_CELL_DATE, IMS_TABLE_CELL_TEXT } from "@/ui/common/list/listPageShellClasses";
import ActivityLogModuleEntityCell from "@/ui/common/list/ActivityLogModuleEntityCell";
import ActivityLogDetailPills, { entryLogPills, entryLogTitle } from "@/ui/common/list/ActivityLogDetailPills";
import { entryService } from "@/apps/production/lib/services/entry";

const MOD = "production_entry";
const LIST_PAGE_SIZE = 1000;
const DISPLAY_CHUNK = 100;

const TYPE_LABEL = {
  create: "Create",
  update: "Update",
  delete: "Delete",
  bin: "Bin",
};

const TYPE_BADGE = {
  create: "bg-violet-50 text-violet-700 border-violet-200",
  update: "bg-sky-50 text-sky-700 border-sky-200",
  delete: "bg-rose-50 text-rose-700 border-rose-200",
  bin: "bg-indigo-50 text-indigo-700 border-indigo-200",
};

function typeLabel(t) {
  const key = String(t || "").toLowerCase();
  return TYPE_LABEL[key] || key || "—";
}

function typeBadgeClass(t) {
  return TYPE_BADGE[String(t || "").toLowerCase()] || "bg-slate-50 text-slate-600 border-slate-200";
}

export default function ProductionEntryLogPage() {
  const canAccess = useCanAccess();
  const viewAccess = useMemo(() => canAccess(MOD, "view"), [canAccess]);
  const [viewMode, handleViewMode] = useViewMode();
  const dateDefaults = useViewDateFilterDefaults(viewAccess);
  const loadGen = useRef(0);

  const [params, setParams] = useState({
    fromDate: dateDefaults.from,
    toDate: dateDefaults.to,
    sortKey: "datec",
    sortDir: "desc",
  });
  const [tempSearch, setTempSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [allRows, setAllRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [displayLimit, setDisplayLimit] = useState(DISPLAY_CHUNK);
  const [expandedId, setExpandedId] = useState(null);

  useEffect(() => {
    if (!dateDefaults.from && !dateDefaults.to) return;
    setParams((prev) => ({
      ...prev,
      fromDate: dateDefaults.from,
      toDate: dateDefaults.to,
    }));
  }, [dateDefaults.from, dateDefaults.to]);

  const fetchRows = useCallback(async () => {
    if (!params.fromDate && !params.toDate) {
      setAllRows([]);
      setLoading(false);
      return;
    }
    const gen = ++loadGen.current;
    setLoading(true);
    try {
      const { data } = await fetchAllListPages(async (page, limit) => {
        const body = await entryService.getLog({
          page,
          limit,
          filters: {
            ...(params.fromDate && { fromDate: params.fromDate }),
            ...(params.toDate && { toDate: params.toDate }),
          },
        });
        return { data: body?.data ?? [], total: body?.total ?? 0 };
      }, LIST_PAGE_SIZE);
      if (gen !== loadGen.current) return;
      setAllRows(data);
      setDisplayLimit(DISPLAY_CHUNK);
      setExpandedId(null);
    } catch (err) {
      if (gen !== loadGen.current) return;
      toast.error(err?.message || "Unable to load production log.");
      setAllRows([]);
    } finally {
      if (gen === loadGen.current) setLoading(false);
    }
  }, [params.fromDate, params.toDate]);

  useEffect(() => {
    void fetchRows();
  }, [fetchRows]);

  useEffect(() => {
    setDisplayLimit(DISPLAY_CHUNK);
    setExpandedId(null);
  }, [tempSearch, typeFilter]);

  const filteredItems = useMemo(() => {
    const typed = typeFilter
      ? allRows.filter((r) => String(r.type || "").toLowerCase() === typeFilter)
      : allRows;
    const searched = applyClientSearch(typed, tempSearch);
    return sortRowsByKey(searched, params.sortKey, params.sortDir);
  }, [allRows, tempSearch, typeFilter, params.sortKey, params.sortDir]);

  const rows = useMemo(() => filteredItems.slice(0, displayLimit), [filteredItems, displayLimit]);
  const totalItems = filteredItems.length;

  const handleLoadMore = useCallback(() => {
    if (!loading && rows.length < totalItems) {
      setDisplayLimit((n) => n + DISPLAY_CHUNK);
    }
  }, [loading, rows.length, totalItems]);

  const extraFilters = useMemo(
    () => [
      {
        label: "Action",
        key: "type",
        value: typeFilter,
        variant: "quick",
        options: [
          { label: "All Actions", value: "" },
          { label: "Create", value: "create" },
          { label: "Update", value: "update" },
          { label: "Delete", value: "delete" },
        ],
      },
    ],
    [typeFilter]
  );

  const handleFilterApply = (data) => {
    if (data?.type !== undefined) setTypeFilter(String(data.type || ""));
    const nextFrom = data?.fromDate ?? params.fromDate;
    const nextTo = data?.toDate ?? params.toDate;
    const datesChanged = nextFrom !== params.fromDate || nextTo !== params.toDate;
    setDisplayLimit(DISPLAY_CHUNK);
    if (!datesChanged && data?.type !== undefined) return;
    setParams((prev) => ({
      ...prev,
      fromDate: nextFrom,
      toDate: nextTo,
    }));
  };

  const handleReset = () => {
    setTempSearch("");
    setTypeFilter("");
    setDisplayLimit(DISPLAY_CHUNK);
    setParams((prev) => ({
      ...prev,
      fromDate: dateDefaults.from,
      toDate: dateDefaults.to,
      sortKey: "datec",
      sortDir: "desc",
    }));
  };

  const HEADERS = useMemo(
    () => [
      [
        "#",
        "_row",
        (_v, _row, i) => <span className={IMS_TABLE_CELL_TEXT}>{i + 1}</span>,
        {
          fixed: true,
          width: "50px",
          align: "center",
          sortable: false,
          copyValue: (_row, _val, rowIndex) => String((rowIndex ?? 0) + 1),
        },
      ],
      [
        "Action",
        "type",
        (v) => (
          <span className={`px-2 py-0.5 border text-[9px] font-black uppercase tracking-widest ${typeBadgeClass(v)}`}>
            {typeLabel(v)}
          </span>
        ),
        { width: "100px", align: "center", copyValue: (row) => typeLabel(row.type) },
      ],
      [
        "Module / Entity",
        "entrydoc",
        (_v, row) => (
          <ActivityLogModuleEntityCell
            row={row}
            appType="production"
            moduleKey="production_entry"
            moduleLabel="Entry"
            refValue={row.entrydoc != null ? String(row.entrydoc) : null}
          />
        ),
        {
          width: "160px",
          copyValue: (row) => (row.entrydoc != null ? `Entry REF: ${row.entrydoc}` : "Entry"),
        },
      ],
      [
        "Details",
        "summary",
        (_v, row) => {
          const isOpen = expandedId === row.docno;
          const pills = entryLogPills(row);
          return (
            <ActivityLogDetailPills
              title={entryLogTitle(row)}
              pills={pills}
              open={isOpen}
              onToggle={() => setExpandedId(isOpen ? null : row.docno)}
            />
          );
        },
        {
          width: "360px",
          wrap: true,
          copyValue: (row) => row.summary || entryLogTitle(row),
        },
      ],
      [
        "Created By",
        "userc",
        (v) => <span className={IMS_TABLE_CELL_TEXT}>{v || "—"}</span>,
        { width: "120px" },
      ],
      [
        "Created At",
        "datec",
        (v) => <span className={IMS_TABLE_CELL_DATE}>{v ? formatDateTime(v) : "—"}</span>,
        { width: "150px" },
      ],
    ],
    [expandedId]
  );

  const { exporting, handleExport, exportDisabled } = useListPageExport({
    moduleName: "Production Log",
    rows,
    headers: HEADERS,
    onExport: async () => filteredItems,
  });

  return (
    <div className={IMS_LIST_PAGE_SHELL}>
      <div className="bg-white border border-slate-300 flex flex-col flex-1 min-h-0 rounded-none shadow-sm overflow-hidden">
        <ListPageToolbar>
          <ListPageToolbarLayout
            actions={
              <button
                type="button"
                onClick={() => void fetchRows()}
                disabled={loading}
                className="h-9 shrink-0 px-3 border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 inline-flex items-center justify-center gap-2 transition-all disabled:opacity-60 touch-manipulation"
                aria-label="Refresh"
              >
                <RefreshCcw size={14} className={`shrink-0 ${loading ? "animate-spin text-indigo-600" : ""}`} aria-hidden />
              </button>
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
            key={`${params.fromDate}-${params.toDate}-${typeFilter}`}
            fromDate={params.fromDate}
            toDate={params.toDate}
            extraFilters={extraFilters}
            onApply={handleFilterApply}
            onReset={handleReset}
            searchValue={tempSearch}
            onSearchChange={setTempSearch}
            searchPlaceholder="Search by user, entry, action, or change"
            searchLabel="Quick Search"
            searchVariant="quick"
            applyOnSearchEnter
            applyExtrasOnChange={false}
            minDate={dateDefaults.minDate}
            maxDate={dateDefaults.maxDate}
          />
        </ListPageFilterStrip>

        <div className="flex-1 min-h-0 h-0 relative bg-white flex flex-col overflow-hidden isolate z-0">
          <DataTable
            headers={HEADERS}
            data={rows}
            loading={loading}
            allowCopy
            viewMode={viewMode}
            onSort={(key) =>
              setParams((p) => ({
                ...p,
                sortKey: key,
                sortDir: p.sortKey === key && p.sortDir === "desc" ? "asc" : "desc",
              }))
            }
            sortKey={params.sortKey}
            sortDir={params.sortDir}
            showSelection={false}
            getRowId={(r) => r.docno}
            emptyIcon={History}
            emptyMessage="No production log records found"
            onLoadMore={handleLoadMore}
            hasMore={rows.length < totalItems}
            totalItems={totalItems}
            cardConfig={{
              titleKey: "userc",
              badgeIndices: [1],
              detailIndices: [2, 3],
              footerKey: "datec",
              className: "rounded-none border border-slate-200 shadow-none",
            }}
          />
        </div>

        <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
            Showing {rows.length} of {totalItems} Production Logs
          </span>
        </div>
      </div>
    </div>
  );
}
