"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { History, RefreshCcw } from "lucide-react";
import { toast } from "react-toastify";
import AppListFooter, { appListFooterFromClientFilter } from "@/ui/common/list/listPageFooter";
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
import { binManageService } from "@/apps/production/lib/services/binManage";
import { BIN_TX_SOURCES, BIN_TX_TYPES, binTxBinText, binTxDetailText, binTxJcText, binTxNoteText, binTxSourceLabel, getBinTxTypeBadgeClass, resolveBinTxTypeLabel } from "@/apps/production/lib/utils/prodBinTransactionVisuals";

const MOD = "production_bin_manage";
/** Same page/chunk sizes as IMS Box / RM Coil transaction logs. */
const LIST_PAGE_SIZE = 1000;
const DISPLAY_CHUNK = 100;

function binTxSelectionLabel(row) {
  const id = row?.docno ?? row?.id ?? "—";
  const type = resolveBinTxTypeLabel(row?.type);
  return `Selected: Log #${id} · ${type}`;
}

export default function BinTransactionLogPage() {
  const canAccess = useCanAccess();
  const viewAccess = useMemo(() => canAccess(MOD, "view"), [canAccess]);
  const [viewMode, handleViewMode] = useViewMode();
  const dateDefaults = useViewDateFilterDefaults(viewAccess);
  const loadGen = useRef(0);

  const [params, setParams] = useState({
    fromDate: dateDefaults.from,
    toDate: dateDefaults.to,
    sortKey: "created_at",
    sortDir: "desc",
  });
  const [tempSearch, setTempSearch] = useState("");
  const [journeyInput, setJourneyInput] = useState("");
  const [appliedJourney, setAppliedJourney] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [allRows, setAllRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [displayLimit, setDisplayLimit] = useState(DISPLAY_CHUNK);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    if (!dateDefaults.from && !dateDefaults.to) return;
    // Keep date filter values in sync when view-based defaults become available.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setParams((prev) => ({
      ...prev,
      fromDate: dateDefaults.from,
      toDate: dateDefaults.to,
    }));
  }, [dateDefaults.from, dateDefaults.to]);

  const journeyTyping = Boolean(String(journeyInput ?? "").trim());
  const isJourneyMode = Boolean(String(appliedJourney ?? "").trim());

  const fetchRows = useCallback(async () => {
    const journey = String(appliedJourney ?? "").trim();
    if (!journey && !params.fromDate && !params.toDate) {
      setAllRows([]);
      setLoading(false);
      return;
    }
    const gen = ++loadGen.current;
    setLoading(true);
    try {
      const { data } = await fetchAllListPages(async (page, limit) => {
        const body = await binManageService.getTxLog({
          page,
          limit,
          filters: journey
            ? {
                journey,
                type: typeFilter || null,
                source: sourceFilter || null,
              }
            : {
                type: typeFilter || null,
                source: sourceFilter || null,
                from_date: params.fromDate || null,
                to_date: params.toDate || null,
              },
        });
        return { data: body?.data ?? [], total: body?.total ?? 0 };
      }, LIST_PAGE_SIZE);
      if (gen !== loadGen.current) return;
      setAllRows(data);
      setDisplayLimit(DISPLAY_CHUNK);
      setSelected(null);
    } catch (err) {
      if (gen !== loadGen.current) return;
      toast.error(err?.message || "Unable to load Bin Transaction Log.");
      setAllRows([]);
    } finally {
      if (gen === loadGen.current) setLoading(false);
    }
  }, [params.fromDate, params.toDate, typeFilter, sourceFilter, appliedJourney]);

  useEffect(() => {
    // Initial + dependency-driven fetch for server-backed list data.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchRows();
  }, [fetchRows]);

  const filteredItems = useMemo(() => {
    const searched = applyClientSearch(allRows, tempSearch, {
      getParts: (row) => [
        row.docno,
        row.type,
        row.pjobcardno,
        row.startcode,
        row.endcode,
        row.bincode,
        row.aqty,
        row.mqty,
        row.note,
        row.userc,
        binTxSourceLabel(row),
        binTxDetailText(row),
      ],
    });
    return sortRowsByKey(searched, params.sortKey, params.sortDir);
  }, [allRows, tempSearch, params.sortKey, params.sortDir]);

  const rows = useMemo(() => filteredItems.slice(0, displayLimit), [filteredItems, displayLimit]);
  const totalItems = filteredItems.length;

  const selectedRecord = useMemo(
    () => rows.find((r) => String(r.docno) === String(selected)),
    [rows, selected]
  );

  useEffect(() => {
    setDisplayLimit(DISPLAY_CHUNK);
  }, [tempSearch]);

  useEffect(() => {
    setSelected(null);
  }, [tempSearch]);

  const handleLoadMore = useCallback(() => {
    if (!loading && rows.length < totalItems) {
      setDisplayLimit((n) => n + DISPLAY_CHUNK);
    }
  }, [loading, rows.length, totalItems]);

  const extraFilters = useMemo(
    () => [
      {
        type: "text",
        label: "Journey",
        placeholder: "JC, bin code, or entry #",
        value: journeyInput,
        onChange: setJourneyInput,
      },
      {
        label: "Type",
        key: "type",
        value: typeFilter,
        options: [
          { label: "All types", value: "" },
          { label: "Assign", value: BIN_TX_TYPES.ASSIGN },
          { label: "Transfer", value: BIN_TX_TYPES.TRANSFER },
          { label: "Relieve", value: BIN_TX_TYPES.RELIEVE },
          { label: "Location", value: BIN_TX_TYPES.LOCATION },
          { label: "Delete", value: BIN_TX_TYPES.DELETE },
        ],
      },
      {
        label: "Source",
        key: "source",
        value: sourceFilter,
        options: [
          { label: "All sources", value: "" },
          { label: "Production Entry", value: BIN_TX_SOURCES.PRODUCTION_ENTRY },
          { label: "Material Handling", value: BIN_TX_SOURCES.BIN_MANAGE },
        ],
      },
    ],
    [journeyInput, typeFilter, sourceFilter]
  );

  const handleFilterApply = (data) => {
    const journey = String(journeyInput ?? "").trim();
    if (data?.type !== undefined) setTypeFilter(String(data.type || ""));
    if (data?.source !== undefined) setSourceFilter(String(data.source || ""));
    setDisplayLimit(DISPLAY_CHUNK);
    setSelected(null);
    if (journey) {
      setAppliedJourney(journey);
      return;
    }
    setAppliedJourney("");
    setParams((prev) => ({
      ...prev,
      fromDate: data?.fromDate ?? prev.fromDate,
      toDate: data?.toDate ?? prev.toDate,
    }));
  };

  const handleReset = () => {
    setTempSearch("");
    setJourneyInput("");
    setAppliedJourney("");
    setTypeFilter("");
    setSourceFilter("");
    setDisplayLimit(DISPLAY_CHUNK);
    setSelected(null);
    setParams((prev) => ({
      ...prev,
      fromDate: dateDefaults.from,
      toDate: dateDefaults.to,
      sortKey: "created_at",
      sortDir: "desc",
    }));
  };

  /** One row = one bin: what came in (AQTY, green) / went out (MQTY, red). Zero is left blank. */
  const qtyCell = (v, sign, tone) =>
    v ? <span className={`tabular-nums text-[11px] font-bold ${tone}`}>{`${sign}${Math.abs(v)}`}</span> : null;
  const entryBin = (row) => row.bincode || binTxBinText(row); // old / delete rows have no bincode

  const HEADERS = useMemo(
    () => [
      [
        "#",
        "_row",
        (_v, _row, i) => <span className={IMS_TABLE_CELL_TEXT}>{i + 1}</span>,
        { fixed: true, width: "50px", align: "center", sortable: false, copyValue: (_row, _val, rowIndex) => String((rowIndex ?? 0) + 1) },
      ],
      [
        "Type",
        "type",
        (v) => (
          <span className={`px-2 py-0.5 border text-[9px] font-bold uppercase tracking-widest ${getBinTxTypeBadgeClass(v)}`}>
            {resolveBinTxTypeLabel(v)}
          </span>
        ),
        { width: "100px", align: "center", copyValue: (row) => resolveBinTxTypeLabel(row.type) },
      ],
      [
        "Bin",
        "bincode",
        (_v, row) => <span className="font-mono text-[11px] font-bold text-slate-800">{entryBin(row)}</span>,
        { width: "110px", copyValue: (row) => entryBin(row) },
      ],
      [
        "AQTY",
        "aqty",
        // negative = undo of an earlier in
        (v) => qtyCell(v, v < 0 ? "−" : "+", "text-emerald-700"),
        { width: "90px", align: "right", copyValue: (row) => (row.aqty ? String(row.aqty) : "") },
      ],
      [
        "MQTY",
        "mqty",
        // negative = undo of an earlier out
        (v) => qtyCell(v, v < 0 ? "+" : "−", "text-rose-700"),
        { width: "90px", align: "right", copyValue: (row) => (row.mqty ? String(row.mqty) : "") },
      ],
      [
        "JC",
        "pjobcardno",
        (_v, row) => <span className="font-mono text-[10px] font-bold text-slate-800">{binTxJcText(row)}</span>,
        { width: "120px", copyValue: (row) => binTxJcText(row) },
      ],
      [
        "Ref",
        "source",
        (_v, row) => <span className={IMS_TABLE_CELL_TEXT}>{binTxSourceLabel(row)}</span>,
        { width: "150px", sortable: false, copyValue: (row) => binTxSourceLabel(row) },
      ],
      [
        "Note",
        "note",
        (_v, row) => <span className={IMS_TABLE_CELL_TEXT}>{binTxNoteText(row)}</span>,
        { width: "160px", sortable: false, copyValue: (row) => binTxNoteText(row) },
      ],
      [
        "By",
        "userc",
        (v) => <span className={IMS_TABLE_CELL_TEXT}>{v || "—"}</span>,
        { width: "130px" },
      ],
      [
        "Date",
        "created_at",
        (v, row) => <span className={IMS_TABLE_CELL_DATE}>{formatDateTime(v || row?.datec)}</span>,
        { width: "150px", copyValue: (row) => (formatDateTime(row.created_at || row.datec) === "—" ? "" : formatDateTime(row.created_at || row.datec)) },
      ],
    ],
    []
  );

  const footerFilter = useMemo(
    () =>
      appListFooterFromClientFilter({
        tempSearch,
        sourceRows: allRows,
        filteredRows: filteredItems,
      }),
    [tempSearch, allRows, filteredItems]
  );

  const { exporting, handleExport, exportDisabled } = useListPageExport({
    moduleName: "Bin Transaction Log",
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
                className="h-8 px-3 border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 inline-flex items-center justify-center gap-2 transition-all disabled:opacity-60"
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
                viewToggleClassName="h-8"
              />
            }
          />
        </ListPageToolbar>

        <ListPageFilterStrip>
          <DateRangeFilter
            key={`${params.fromDate}-${params.toDate}-${typeFilter}-${sourceFilter}-${appliedJourney}`}
            fromDate={params.fromDate}
            toDate={params.toDate}
            dateDisabled={journeyTyping}
            extraFilters={extraFilters}
            onApply={handleFilterApply}
            onReset={handleReset}
            searchValue={tempSearch}
            onSearchChange={setTempSearch}
            searchPlaceholder="Search JC, bin, PE, type…"
            searchLabel="Search"
            applyOnSearchEnter={false}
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
            showSelection
            selectedId={selected}
            onSelect={setSelected}
            idKey="docno"
            emptyIcon={History}
            emptyMessage="No bin transactions found"
            onLoadMore={handleLoadMore}
            hasMore={rows.length < totalItems}
            totalItems={totalItems}
            cardConfig={{
              titleKey: "bincode",
              badgeIndices: [1],
              detailIndices: [2, 3, 4, 5, 6],
              footerKey: "created_at",
              className: "rounded-none border border-slate-200 shadow-none",
            }}
          />
        </div>

        <AppListFooter
          shown={rows.length}
          total={totalItems}
          noun={isJourneyMode ? "journey matches" : "bin transactions"}
          journeyMode={isJourneyMode}
          selected={selected}
          selectedRecord={selectedRecord}
          selectionLabel={binTxSelectionLabel}
          onClearSelection={() => setSelected(null)}
          {...footerFilter}
        />
      </div>
    </div>
  );
}
