"use client";

import { useState, useCallback, useMemo, useEffect, useDeferredValue } from "react";
import { AlertTriangle, RefreshCcw } from "lucide-react";
import AppListFooter, { ListFooterColorLegend, ListPageFooterContextStrip } from "@/ui/common/list/listPageFooter";
import { CURRENT_MONTH_LEGEND, OLD_MONTH_LEGEND, OLD_MONTH_TONE, isOldMonthRow, placeOldMonthRows } from "@/apps/ims/modules/shortage/shortageStatus";
import { imsSelectionLabel } from "@/apps/ims/lib/imsSelectionLabel";
import { toast } from "react-toastify";
import dayjs from "dayjs";

import { shortageService, SHORTAGE_LIST_TYPES } from "@/apps/purchase/lib/services/shortage";
import { PURCHASE_GROUP_NAME } from "@/apps/purchase/lib/config/groupFilter";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { IMS_LIST_PAGE_SHELL } from "@/ui/common/list/listPageShellClasses";
import { useCrudList } from "@/apps/purchase/lib/crud/useCrudList";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import { useListPageExport } from "@/platform/hooks/list/useListPageExport";
import { ListPageToolbar, ListPageToolbarLayout } from "@/ui/common/list/ListPageToolbar";
import DataTable from "@/ui/primitives/DataTable";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import ImsSegmentedTabs from "@/ui/common/list/ImsSegmentedTabs";
import { useViewDateFilterDefaults } from "@/ui/common/list/dateFilterDefaults";
import { applyClientSearch, sortRowsByKey } from "@/ui/common/list/clientListSearch";
import {
  SCHEDULE_REPORT_FILTER, REPORT_MODE, REPORT_MODE_OPTIONS, MONTH_OPTIONS, YEAR_OPTIONS,
  CURRENT_MONTH, CURRENT_YEAR, monthYearRange,
} from "@/apps/purchase/lib/config/reportFilters";
import { getSelectedFinancialYear } from "@/platform/utils/global/financialYear";
import { clampMonthFieldRange, resolveShortageListDateRange } from "@/platform/utils/core/indianFinancialYear";
import { SHORTAGE_PAGE_TABS, buildShortageMasterHeaders, buildShortageItemWiseHeaders, formatShortageMonthDate, shortageYearMonthKey, shortageMasterSearchParts, shortageItemWiseSearchParts } from "@/apps/purchase/modules/shortage/shortageColumns";

const TYPE_FILTER_OPTIONS = [
  { label: "All Types", value: "all" },
  ...SHORTAGE_LIST_TYPES.map((t) => ({ label: t, value: t })),
];

const STATUS_FILTER_OPTIONS = [
  { label: "All Status", value: "all" },
  { label: "Authorized", value: "approved" },
  { label: "Pending", value: "pending" },
];

const DEFAULT_PAGE_TAB = "master";
const DEFAULT_ITEM_WISE_STATUS = "pending";
const MASTER_STATUS = "approved";

const buildShortageListFilters = (params, viewBounds = {}, groupName = null) => {
  // Month mode → that month of that year; otherwise Default / Date range.
  const monthRange = params.reportMode === REPORT_MODE.MONTH ? monthYearRange(params.month, params.year) : null;
  const { from, to } = monthRange
    ? clampMonthFieldRange(monthRange, viewBounds)
    : resolveShortageListDateRange(params, getSelectedFinancialYear().name, viewBounds);
  const grpname = String(groupName || "").trim();
  // Default report → every open entry, any month (Complete lines hidden)
  const isDefault = !monthRange && String(params.reportType ?? "default").toLowerCase() !== "custom";
  return {
    ...(params.type !== "all" && { type: params.type }),
    ...(params.status === "approved" && { approved: true }),
    ...(params.status === "pending" && { approved: false }),
    ...(from && { from_date: `${from} 00:00:00` }),
    ...(to && { to_date: `${to} 23:59:59` }),
    ...(grpname && { grpname }),
    ...(isDefault && { open_only: true }),
  };
};

export default function ShortagePage() {
  const [pageTab, setPageTab] = useState(DEFAULT_PAGE_TAB);
  const canAccess = useCanAccess();
  const viewAccess = useMemo(() => canAccess("purchase_shortage", "view"), [canAccess]);
  const dateFilterDefaults = useViewDateFilterDefaults(viewAccess);
  const [viewMode, handleViewMode] = useViewMode();
  const [itemWiseItemdcodeFilter, setItemWiseItemdcodeFilter] = useState(null);
  const [draftReportType, setDraftReportType] = useState(REPORT_MODE.DEFAULT);
  const [selected, setSelected] = useState(null);
  const [masterLoading, setMasterLoading] = useState(false);
  const [masterRows, setMasterRows] = useState([]);
  const [masterDisplayLimit, setMasterDisplayLimit] = useState(100);

  const isMasterTab = pageTab === "master";

  const viewDateBounds = useMemo(
    () => ({ minDate: dateFilterDefaults.minDate, maxDate: dateFilterDefaults.maxDate }),
    [dateFilterDefaults.minDate, dateFilterDefaults.maxDate]
  );

  const shortageBuildFilters = useCallback(
    (listParams) => buildShortageListFilters(listParams, viewDateBounds, PURCHASE_GROUP_NAME),
    [viewDateBounds]
  );

  const {
    loading,
    params,
    setParams,
    tempSearch,
    setTempSearch,
    allRows,
    fetchRows,
    handleSort: handleItemSort,
  } = useCrudList({
    service: shortageService,
    buildFilters: shortageBuildFilters,
    errorMessage: "Failed to load shortage records",
    extraParams: {
      type: "all",
      status: DEFAULT_ITEM_WISE_STATUS,
      reportType: SCHEDULE_REPORT_FILTER.DEFAULT,
      reportMode: REPORT_MODE.DEFAULT,
      fromDate: "",
      toDate: "",
      month: "all",
      year: "",
    },
  });

  const deferredSearch = useDeferredValue(tempSearch);

  // Master report only depends on these filters (not on sort), and counts only authorized entries.
  const { type, reportType, reportMode, month, year, fromDate, toDate } = params;
  const masterFilters = useMemo(
    () => shortageBuildFilters({ type, reportType, reportMode, month, year, fromDate, toDate, status: MASTER_STATUS }),
    [shortageBuildFilters, type, reportType, reportMode, month, year, fromDate, toDate]
  );

  const fetchMasterRows = useCallback(async () => {
    setMasterLoading(true);
    try {
      const res = await shortageService.getMasterList({ filters: masterFilters });
      setMasterRows(Array.isArray(res?.data) ? res.data : []);
      setMasterDisplayLimit(100);
      if (res && res.success === false) {
        toast.warning(res?.message || "Could not load master shortage report.");
      }
    } catch (err) {
      toast.error(err?.message || "Failed to load master shortage report");
      setMasterRows([]);
    } finally {
      setMasterLoading(false);
    }
  }, [masterFilters]);

  useEffect(() => {
    if (isMasterTab) void fetchMasterRows();
  }, [isMasterTab, fetchMasterRows]);

  const refreshAll = useCallback(() => {
    if (isMasterTab) void fetchMasterRows();
    else fetchRows();
  }, [isMasterTab, fetchRows, fetchMasterRows]);

  const isMonthReport = draftReportType === REPORT_MODE.MONTH;
  const isDateReport = draftReportType === REPORT_MODE.DATE;

  const handleReset = () => {
    setTempSearch("");
    setDraftReportType(REPORT_MODE.DEFAULT);
    setItemWiseItemdcodeFilter(null);
    setPageTab(DEFAULT_PAGE_TAB);
    setSelected(null);
    setParams((prev) => ({
      ...prev,
      type: "all",
      status: DEFAULT_ITEM_WISE_STATUS,
      reportType: SCHEDULE_REPORT_FILTER.DEFAULT,
      reportMode: REPORT_MODE.DEFAULT,
      fromDate: "",
      toDate: "",
      month: "all",
      year: "",
      sortKey: "year_month",
      sortDir: "desc",
    }));
  };

  const extraFilters = useMemo(() => {
    // Compact widths — only as wide as the label/value needs (no flex-grow stretch).
    const compact = (w) => ({ className: `${w} md:shrink-0 md:grow-0 md:min-w-0` });
    const filters = [
      { label: "Type", key: "typeFilter", value: params.type, options: TYPE_FILTER_OPTIONS, ...compact("md:w-[7rem]") },
      { label: "Report", key: "reportType", value: draftReportType, options: REPORT_MODE_OPTIONS, preserveOrder: true, ...compact("md:w-[6.25rem]") },
    ];
    if (!isMasterTab) {
      filters.splice(1, 0, {
        label: "Status",
        key: "approvedStatus",
        value: params.status,
        options: STATUS_FILTER_OPTIONS,
        ...compact("md:w-[7.5rem]"),
      });
    }
    if (isMonthReport) {
      filters.push(
        { label: "Month", key: "month", value: params.month && params.month !== "all" ? params.month : CURRENT_MONTH, options: MONTH_OPTIONS, preserveOrder: true, ...compact("md:w-[8rem]") },
        { label: "Year", key: "year", value: params.year || CURRENT_YEAR, options: YEAR_OPTIONS, preserveOrder: true, ...compact("md:w-[5.5rem]") }
      );
    }
    return filters;
  }, [params.type, params.status, params.month, params.year, draftReportType, isMonthReport, isMasterTab]);

  const extraFiltersBeforeDate = useMemo(() => {
    const keys = isMasterTab ? ["typeFilter", "reportType"] : ["typeFilter", "approvedStatus", "reportType"];
    if (isMonthReport) keys.push("month", "year");
    return keys;
  }, [isMonthReport, isMasterTab]);

  const drillToItemWise = useCallback((masterRow) => {
    const code = masterRow?.itemdcode;
    const ym = String(masterRow?.year_month ?? "").trim();
    if (code == null || String(code).trim() === "") return;
    setItemWiseItemdcodeFilter(String(code).trim());
    if (/^\d{4}-\d{2}$/.test(ym)) {
      const from = `${ym}-01`;
      const to = dayjs(from).endOf("month").format("YYYY-MM-DD");
      setDraftReportType(REPORT_MODE.DATE);
      setParams((prev) => ({
        ...prev,
        reportType: SCHEDULE_REPORT_FILTER.CUSTOM,
        reportMode: REPORT_MODE.DATE,
        month: "all",
        year: "",
        fromDate: from,
        toDate: to,
        status: MASTER_STATUS,
        sortKey: "id",
        sortDir: "desc",
      }));
    }
    setPageTab("item-wise");
    setSelected(null);
  }, [setParams]);

  // Group (BOP) is already enforced by the backend, so rows are used as returned.
  const masterFilteredRows = useMemo(() => {
    const data = applyClientSearch(masterRows, deferredSearch, {
      getParts: shortageMasterSearchParts,
      skipSort: true,
    });
    // Old pending at OLD_MONTH_POSITION (top / bottom), then the chosen sort
    return placeOldMonthRows(sortRowsByKey(data, params.sortKey || "year_month", params.sortDir || "desc"), isOldMonthRow);
  }, [masterRows, deferredSearch, params.sortKey, params.sortDir]);

  const masterItems = useMemo(
    () => masterFilteredRows.slice(0, masterDisplayLimit),
    [masterFilteredRows, masterDisplayLimit]
  );

  const itemFilteredRows = useMemo(() => {
    let data = allRows;
    if (itemWiseItemdcodeFilter) {
      const code = String(itemWiseItemdcodeFilter).trim();
      const ym = shortageYearMonthKey(params.fromDate || params.toDate);
      data = data.filter((row) => {
        if (String(row.itemdcode ?? "").trim() !== code) return false;
        return !ym || shortageYearMonthKey(row.month) === ym;
      });
    }
    data = applyClientSearch(data, deferredSearch, {
      getParts: shortageItemWiseSearchParts,
      skipSort: true,
    });
    // Old pending at OLD_MONTH_POSITION (top / bottom), then the chosen sort
    return placeOldMonthRows(sortRowsByKey(data, params.sortKey || "id", params.sortDir || "desc"), isOldMonthRow);
  }, [allRows, itemWiseItemdcodeFilter, params.fromDate, params.toDate, deferredSearch, params.sortKey, params.sortDir]);

  const [itemDisplayLimit, setItemDisplayLimit] = useState(100);
  useEffect(() => {
    setItemDisplayLimit(100);
  }, [deferredSearch, pageTab, itemWiseItemdcodeFilter, params.type, params.status, params.reportMode, params.month, params.year, params.fromDate, params.toDate]);

  const itemItems = useMemo(
    () => itemFilteredRows.slice(0, itemDisplayLimit),
    [itemFilteredRows, itemDisplayLimit]
  );

  const tableRows = isMasterTab ? masterItems : itemItems;
  const tableTotal = isMasterTab ? masterFilteredRows.length : itemFilteredRows.length;
  const tableLoading = isMasterTab ? masterLoading : loading;

  // Only Item-wise rows can be selected.
  const selectedRecord = useMemo(
    () => (isMasterTab ? null : itemFilteredRows.find((row) => row.id === selected) ?? null),
    [isMasterTab, itemFilteredRows, selected]
  );

  const masterHeaders = useMemo(
    () => buildShortageMasterHeaders({ onDrillToItems: drillToItemWise }),
    [drillToItemWise]
  );
  const itemHeaders = useMemo(() => buildShortageItemWiseHeaders(), []);
  const HEADERS = isMasterTab ? masterHeaders : itemHeaders;

  const handleSort = useCallback(
    (key) => {
      if (isMasterTab) {
        setMasterDisplayLimit(100);
        setParams((p) => ({
          ...p,
          sortKey: key,
          sortDir: p.sortKey === key && p.sortDir === "asc" ? "desc" : "asc",
        }));
        return;
      }
      setItemDisplayLimit(100);
      handleItemSort(key);
    },
    [isMasterTab, handleItemSort, setParams]
  );

  const handleLoadMore = useCallback(() => {
    if (tableLoading || tableRows.length >= tableTotal) return;
    if (isMasterTab) {
      setMasterDisplayLimit((n) => n + 100);
    } else {
      setItemDisplayLimit((n) => n + 100);
    }
  }, [tableLoading, tableRows.length, tableTotal, isMasterTab]);

  const { exporting, handleExport, exportDisabled } = useListPageExport({
    moduleName: isMasterTab ? "Shortage Master" : "Shortage",
    rows: isMasterTab ? masterFilteredRows : itemFilteredRows,
    headers: HEADERS,
  });

  const drillBannerText = useMemo(() => {
    if (!itemWiseItemdcodeFilter) return "";
    const code = String(itemWiseItemdcodeFilter).trim();
    const hit = masterRows.find((r) => String(r.itemdcode).trim() === code) || allRows.find((r) => String(r.itemdcode).trim() === code);
    const label = hit?.item_code || hit?.itemcode || itemWiseItemdcodeFilter;
    const month = formatShortageMonthDate(params.fromDate || params.toDate);
    return month !== "—" ? `${label} · ${month}` : label;
  }, [itemWiseItemdcodeFilter, masterRows, allRows, params.fromDate, params.toDate]);

  const shortageFooterContext = useMemo(() => {
    if (isMasterTab || !itemWiseItemdcodeFilter) return null;
    return (
      <ListPageFooterContextStrip
        tone="cyan"
        onClear={() => setItemWiseItemdcodeFilter(null)}
        clearLabel="Show all entries"
      >
        {`Item-wise · ${drillBannerText}`}
      </ListPageFooterContextStrip>
    );
  }, [isMasterTab, itemWiseItemdcodeFilter, drillBannerText]);

  return (
    <div className={IMS_LIST_PAGE_SHELL}>
      <div className="bg-white border border-slate-300 flex flex-col flex-1 min-h-0 rounded-none shadow-sm overflow-hidden">
        <ListPageToolbar>
          <ListPageToolbarLayout
            tabs={
              <ImsSegmentedTabs
                active={pageTab}
                onChange={(id) => {
                  setPageTab(id);
                  setSelected(null);
                  if (id === "master") setItemWiseItemdcodeFilter(null);
                  setParams((prev) => ({
                    ...prev,
                    sortKey: id === "master" ? "year_month" : "id",
                    sortDir: "desc",
                    ...(id !== "master" ? { status: DEFAULT_ITEM_WISE_STATUS } : {}),
                  }));
                }}
                tabs={SHORTAGE_PAGE_TABS}
              />
            }
            actions={
              <>
                <button onClick={refreshAll} className="h-9 px-3 border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 rounded-none flex items-center justify-center gap-2 text-[11px] font-bold uppercase shadow-none shrink-0">
                  <RefreshCcw size={14} className={tableLoading ? "animate-spin" : ""} />
                </button>
              </>
            }
            viewToggle={
              <ListPageExportToggle viewMode={viewMode} setMode={handleViewMode} exporting={exporting} disabled={tableLoading || exportDisabled} onExport={handleExport} />
            }
          />

        </ListPageToolbar>

        <ListPageFilterStrip>
          <DateRangeFilter
            key={draftReportType}
            showDate={isDateReport}
            fromDate={isDateReport ? (params.fromDate ?? "") : ""}
            toDate={isDateReport ? (params.toDate ?? "") : ""}
            extraFilters={extraFilters}
            extraFiltersBeforeDate={extraFiltersBeforeDate}
            applyOnSearchEnter={false}
            searchVariant="quick"
            searchFieldClassName="md:w-[12rem]"
            dateFieldClassName="md:w-[8.75rem]"
            onExtraFilterChange={(key, value) => {
              if (key === "reportType") {
                const next = value ?? REPORT_MODE.DEFAULT;
                setDraftReportType(next);
                if (next === REPORT_MODE.DEFAULT) {
                  setParams((prev) => ({
                    ...prev,
                    reportType: SCHEDULE_REPORT_FILTER.DEFAULT,
                    reportMode: REPORT_MODE.DEFAULT,
                    month: "all",
                    year: "",
                    fromDate: "",
                    toDate: "",
                  }));
                }
              }
            }}
            onApply={(data) => {
              const mode = data.reportType ?? REPORT_MODE.DEFAULT;
              const fromDate = String(data.fromDate || "").trim();
              const toDate = String(data.toDate || "").trim();

              if (mode === REPORT_MODE.DATE && !fromDate && !toDate) {
                toast.warning("Select From or To date.");
                return;
              }

              // Month → that month of that year · Date → From/To only · Default → default range.
              const range =
                mode === REPORT_MODE.MONTH
                  ? {
                      reportType: SCHEDULE_REPORT_FILTER.CUSTOM,
                      month: data.month && data.month !== "all" ? data.month : CURRENT_MONTH,
                      year: data.year || CURRENT_YEAR,
                      fromDate: "",
                      toDate: "",
                    }
                  : mode === REPORT_MODE.DATE
                    ? { reportType: SCHEDULE_REPORT_FILTER.CUSTOM, month: "all", year: "", fromDate, toDate }
                    : { reportType: SCHEDULE_REPORT_FILTER.DEFAULT, month: "all", year: "", fromDate: "", toDate: "" };

              setDraftReportType(mode);
              setParams((prev) => ({
                ...prev,
                ...range,
                reportMode: mode,
                type: data.typeFilter || prev.type,
                ...(!isMasterTab ? { status: data.approvedStatus || prev.status } : {}),
              }));
            }}
            onReset={handleReset}
            searchValue={tempSearch}
            onSearchChange={setTempSearch}
            searchPlaceholder={isMasterTab ? "Search item, group..." : "Search item, type..."}
            searchLabel={isMasterTab ? "Search Master" : "Search Shortage"}
            minDate={dateFilterDefaults.minDate}
            maxDate={dateFilterDefaults.maxDate}
          />
        </ListPageFilterStrip>

        <div className="flex-1 min-h-0 h-0 relative bg-white flex flex-col overflow-hidden isolate z-0">
          <DataTable
            headers={HEADERS}
            data={tableRows}
            loading={tableLoading}
            viewMode={viewMode}
            allowCopy
            showSelection={!isMasterTab}
            skeletonCount={params.pageSize || 100}
            emptyIcon={AlertTriangle}
            sortKey={params.sortKey ?? ""}
            sortDir={params.sortDir}
            onSort={handleSort}
            selectedId={isMasterTab ? null : selected}
            onSelect={isMasterTab ? undefined : setSelected}
            getRowId={(row) => row.id}
            getRowClassName={(row) => (isOldMonthRow(row) ? OLD_MONTH_TONE : "")} // server flag old_month → violet
            onLoadMore={handleLoadMore}
            hasMore={tableRows.length < tableTotal}
            totalItems={tableTotal}
            cardConfig={
              isMasterTab
                ? { titleKey: "item_code", badgeIndices: ["year_month", "remaining_balance"], detailIndices: ["item_desc", "type_qty", "total_shortage_qty"], footerKey: "entry_count" }
                : { titleKey: "item_code", badgeIndices: ["statuscode", "type"], detailIndices: ["item_desc", "month", "qty"], footerKey: "created_at" }
            }
          />
        </div>

        <AppListFooter
          shown={tableRows.length}
          total={tableTotal}
          noun={isMasterTab ? "Items" : "Shortage Records"}
          searchHint={isMasterTab ? "Master aggregate" : "Entry snapshot"}
          contextHint={shortageFooterContext}
          centerContent={<ListFooterColorLegend items={[OLD_MONTH_LEGEND, CURRENT_MONTH_LEGEND]} compact scrollStrip />}
          selected={isMasterTab ? null : selected}
          selectedRecord={selectedRecord}
          selectionLabel={imsSelectionLabel.shortage}
          onClearSelection={() => setSelected(null)}
        />
      </div>
    </div>
  );
}
