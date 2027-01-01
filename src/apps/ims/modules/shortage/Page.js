"use client";

import { useState, useCallback, useMemo, useEffect, useDeferredValue } from "react";
import { useSelector } from "react-redux";
import { Plus, AlertTriangle, RefreshCcw, Edit3, Trash2, CheckCircle, CheckCheck, XCircle } from "lucide-react";
import { toast } from "react-toastify";

import { shortageService, SHORTAGE_TYPES } from "@/apps/ims/lib/services/shortage";
import { isImsSuperAdmin } from "@/apps/ims/lib/utils/imsSpecialPermissions";
import { selectUser } from "@/platform/store/slices/authSlice";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { IMS_LIST_PAGE_SHELL } from "@/ui/common/list/listPageShellClasses";
import AppListFooter, { ListFooterColorLegend, ListPageFooterContextStrip } from "@/ui/common/list/listPageFooter";
import { imsSelectionLabel } from "@/apps/ims/lib/imsSelectionLabel";
import { useImsCrudList } from "@/apps/ims/lib/crud/useImsCrudList";
import ActionButton from "@/ui/primitives/ActionButton";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import { useListPageExport } from "@/platform/hooks/list/useListPageExport";
import { ListPageToolbar, ListPageToolbarLayout } from "@/ui/common/list/ListPageToolbar";
import DeleteModal from "@/ui/common/modals/DeleteModal";
import DataTable from "@/ui/primitives/DataTable";
import ShortageModal from "@/apps/ims/modules/shortage/ShortageModal";
import ShortageBulkImport from "@/apps/ims/modules/shortage/ShortageBulkImport";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import { LIST_FILTER_TYPES } from "@/ui/common/filters";
import ImsSegmentedTabs from "@/ui/common/list/ImsSegmentedTabs";
import { useViewDateFilterDefaults } from "@/ui/common/list/dateFilterDefaults";
import { useListDrawerHotkeys } from "@/platform/hooks/list/useListDrawerHotkeys";
import { applyClientSearch, sortRowsByKey } from "@/ui/common/list/clientListSearch";
import { SHORTAGE_PAGE_TABS, buildShortageMasterHeaders, buildShortageItemWiseHeaders, buildShortagePrimeHeaders, REPORT_SHORTAGE_NO_COL, REPORT_TRACK_COLS, shortageMasterSearchParts, shortageItemWiseSearchParts, shortagePrimeSearchParts } from "@/apps/ims/modules/shortage/shortageColumns";
import { SHORTAGE_STATUS, canCancelShortage, canCompleteShortage, isOldMonthRow, isShortageApprovalDone, isShortageLocked, shortageLockedMessage, shortageStatusOf } from "@/apps/ims/modules/shortage/shortageStatus";

/*
 * IMS → Shortage
 *   Reports  — View: Action Pending (one row per entry: Pending + Rejected) · Report (item + month totals) ·
 *              Primary Report (grouped by prime item, like Maintain Job Card → New Shortage). Reports allow actions on single-entry rows.
 *   Register — every entry · Status (checkboxes) · Type · From / To (created date)
 * Reports show every open entry (no date filter). Open rows from an earlier month use Pending color.
 */

const PAGE_CHUNK = 100;

const TYPE_OPTIONS = [{ label: "All Types", value: "all" }, ...SHORTAGE_TYPES.map((t) => ({ label: t, value: t }))];
/** Group filter. Value = ims_shortage.grpname (server compares case-insensitively). */
const GROUP_OPTIONS = [
  { label: "All Groups", value: "all" },
  { label: "Production", value: "PRODUCTION" },
  { label: "BOP", value: "BOP" },
];

const VIEW_OPTIONS = [
  { label: "Action Pending", value: "action" },
  { label: "Report", value: "report" },
  { label: "Primary Report", value: "primary_report" },
];

/** Action Pending = entries IMS still has to act on: Pending (0) and Rejected by Production / Purchase (3). */
const ACTION_CODES = [SHORTAGE_STATUS.PENDING, SHORTAGE_STATUS.REJECTED];

/** Register → Status checkboxes. Value = statuscode as text ("2" = Accepted). */
const STATUS_OPTIONS = [
  { label: "Pending", value: String(SHORTAGE_STATUS.PENDING) },
  { label: "Approved", value: String(SHORTAGE_STATUS.APPROVED) },
  { label: "Accepted", value: String(SHORTAGE_STATUS.ACCEPTED) },
  { label: "Rejected", value: String(SHORTAGE_STATUS.REJECTED) },
  { label: "Cancelled", value: String(SHORTAGE_STATUS.CANCELLED) },
  { label: "Complete", value: String(SHORTAGE_STATUS.COMPLETE) },
];
/** Default ticks: all statuses → ["0", "1", "2", "3", "4", "5"] */
const DEFAULT_STATUSES = STATUS_OPTIONS.map((o) => o.value);

const DEFAULT_PARAMS = { tab: "pending", type: "all", group: "all", statuses: DEFAULT_STATUSES, fromDate: "", toDate: "" };

/* Columns — built once. Action Pending hides Approved By / At (nothing is approved there yet). */
const ITEM_HEADERS = buildShortageItemWiseHeaders();
const ACTION_HEADERS = ITEM_HEADERS.filter((h) => h[1] !== "approved_by_name" && h[1] !== "approved_at");
const ITEM_CARD = { titleKey: "item_code", badgeIndices: ["approved", "type"], detailIndices: ["item_desc", "month", "qty"], footerKey: "created_at" };
const REPORT_CARD = { titleKey: "item_code", badgeIndices: ["total_shortage_qty", "remaining_balance"], detailIndices: ["item_desc", "type_qty", "age_days"], footerKey: "entry_count" };
const PRIME_CARD = { titleKey: "prime_item_code", badgeIndices: ["total_qty", "age_days"], detailIndices: ["prime_item_desc", "items", "total_weight_kg"] };

/** Everything that differs per view, in one place. */
const VIEWS = {
  action: { exportName: "Shortage Action Pending", empty: "No entries pending action", noun: "Shortage Records", sortKey: "id", card: ITEM_CARD, searchParts: shortageItemWiseSearchParts },
  report: { exportName: "Shortage Report", empty: "No shortage in the report", noun: "Items", sortKey: "year_month", card: REPORT_CARD, searchParts: shortageMasterSearchParts },
  primary_report: { exportName: "Shortage Primary Report", empty: "No shortage in the primary report", noun: "Prime Items", sortKey: "total_qty", card: PRIME_CARD, searchParts: shortagePrimeSearchParts },
  register: { exportName: "Shortage Register", empty: "No shortage records", noun: "Shortage Records", sortKey: "id", card: ITEM_CARD, searchParts: shortageItemWiseSearchParts },
};

/** Row tint: Pending yellow · Rejected red · Cancelled grey (Approved / Accepted / Complete plain). */
const ROW_TONE = {
  [SHORTAGE_STATUS.PENDING]: "[&_td]:bg-amber-50 [&_td:first-child]:shadow-[inset_3px_0_0_0_#f59e0b]",
  [SHORTAGE_STATUS.REJECTED]: "[&_td]:bg-rose-50 [&_td:first-child]:shadow-[inset_3px_0_0_0_#f43f5e]",
  [SHORTAGE_STATUS.CANCELLED]: "[&_td]:bg-slate-100 [&_td]:text-slate-500 [&_td:first-child]:shadow-[inset_3px_0_0_0_#94a3b8]",
};
const ROW_LEGEND = [
  { label: "Pending", barColor: "#f59e0b" },
  { label: "Rejected", barColor: "#f43f5e" },
  { label: "Cancelled", barColor: "#94a3b8" },
  { label: "Approved", barColor: "#ffffff" },
];

/** ["0", "2"] → { "0": true, "1": false, "2": true, … } (checkbox filter value). */
const toCheckboxMap = (codes) => Object.fromEntries(STATUS_OPTIONS.map((o) => [o.value, codes.includes(o.value)]));
/** { "0": true, "1": false, … } → ["0"] (ticked codes). */
const fromCheckboxMap = (map) => STATUS_OPTIONS.filter((o) => map[o.value]).map((o) => o.value);

/**
 * API filters for the entry list.
 *   Reports               → { open_only: true }   (every open entry, any month)
 *   Register with dates   → { created_from: "2026-12-11", created_to: "2026-12-17" }
 *   Register, no dates    → {}   (every entry)
 */
function listFilters(params, groupName) {
  const filters = {};
  if (params.type !== "all") filters.type = params.type;
  // Page locked to a group (groupName prop) wins over the Group filter
  if (groupName) filters.grpname = groupName;
  else if (params.group && params.group !== "all") filters.grpname = params.group;

  // Reports: every open entry (Complete lines are hidden)
  if (params.tab !== "register") {
    filters.open_only = true;
    return filters;
  }

  // Register: every status · From / To = the day the entry was created
  if (params.fromDate || params.toDate) {
    filters.created_from = params.fromDate || params.toDate;
    filters.created_to = params.toDate || params.fromDate;
  }
  return filters;
}

export default function ShortagePage({ groupName = null, permissionModule = "shortage", service = shortageService } = {}) {
  const user = useSelector(selectUser);
  const canAccess = useCanAccess();
  const viewAccess = useMemo(() => canAccess(permissionModule, "view"), [canAccess, permissionModule]);
  // From the 1st of the current month to today.
  const dateLimits = useViewDateFilterDefaults(viewAccess, new Date().getDate());
  const [viewMode, handleViewMode] = useViewMode();

  const [pageTab, setPageTab] = useState("pending");
  const [pickedView, setPickedView] = useState(null); // Pending → View picked by the user (null = automatic)
  const [itemFilter, setItemFilter] = useState(null); // Report / Primary Report → Register drill: { ids: [1579, …], label }
  const [selected, setSelected] = useState(null);
  const [modal, setModal] = useState(null); // { mode: "add" | "edit" | "approve" | "reject", item }
  const [deleteItem, setDeleteItem] = useState(null);
  const [checkedIds, setCheckedIds] = useState([]); // Register checkboxes (multi-select) → Complete
  const [completeRows, setCompleteRows] = useState(null); // rows waiting in the Complete confirm box
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  /* ── Entry list (Action Pending + Register) ── */
  const buildFilters = useCallback((p) => listFilters(p, groupName), [groupName]);
  const { loading, params, setParams, tempSearch, setTempSearch, allRows, fetchRows } = useImsCrudList({
    service,
    buildFilters,
    errorMessage: "Failed to load shortage records",
    defaultSort: { key: "", dir: "desc" },
    extraParams: DEFAULT_PARAMS,
  });
  const search = useDeferredValue(tempSearch);
  const isRegister = pageTab === "register";

  const actionRows = useMemo(() => allRows.filter((row) => ACTION_CODES.includes(shortageStatusOf(row))), [allRows]);

  // Current view: register · or the Pending View (not picked → Action Pending, or Report when nothing is pending)
  let view = "register";
  if (!isRegister) {
    view = pickedView || (loading || actionRows.length > 0 ? "action" : "report");
  }
  const isReport = view === "report";
  // Report + Primary Report: grouped rows from the server. Actions are available for single-entry rows.
  const isSummary = isReport || view === "primary_report";
  const config = VIEWS[view];

  /* ── Report rows (item + month) / Primary Report rows (prime item) ── */
  const reportKey = `${view}|${params.type}|${params.group}|${groupName}|${reloadTick}`;
  const [report, setReport] = useState({ key: "", rows: [] });

  useEffect(() => {
    if (!isSummary) return undefined;
    let alive = true;
    // Reports never count Deviation lines (a pending Deviation is approved from Action Pending / Register)
    const filters = { ...listFilters({ ...DEFAULT_PARAMS, type: params.type, group: params.group }, groupName), no_deviation: true };
    const request = isReport ? service.getMasterList({ filters: { ...filters, state: "report" } }) : service.getPrimeList({ filters });
    request
      .then((res) => {
        if (res?.success === false) throw new Error(res.message);
        return Array.isArray(res?.data) ? res.data : [];
      })
      .catch((err) => {
        toast.error(err?.message || "Could not load the shortage report.");
        return [];
      })
      .then((rows) => {
        if (alive) setReport({ key: reportKey, rows });
      });
    return () => {
      alive = false;
    };
  }, [isSummary, isReport, reportKey, params.type, params.group, groupName, service]);

  /* ── Rows of the current view: pick → search → sort ── */
  const rows = useMemo(() => {
    let data = actionRows;
    if (isSummary) data = report.rows;
    if (view === "register") {
      data = allRows.filter((row) => params.statuses.includes(String(shortageStatusOf(row))));
      // Drill from a report row: only its entries. Example: ids [1579, 1604]
      if (itemFilter) data = data.filter((row) => itemFilter.ids.includes(row.id));
    }
    if (search.trim()) data = applyClientSearch(data, search, { getParts: config.searchParts, skipSort: true });
    return sortRowsByKey(data, params.sortKey || config.sortKey, params.sortDir || "desc");
  }, [view, isSummary, actionRows, report.rows, allRows, params.statuses, params.sortKey, params.sortDir, itemFilter, search, config]);

  // 100 rows, +100 on scroll; any change of view / filter / sort starts at 100 again
  const limitKey = [view, search, params.type, params.group, params.statuses.join(), params.fromDate, params.toDate, itemFilter?.label, params.sortKey, params.sortDir].join("|");
  const [shown, setShown] = useState({ key: "", count: PAGE_CHUNK });
  const showCount = shown.key === limitKey ? shown.count : PAGE_CHUNK;
  const tableRows = useMemo(() => rows.slice(0, showCount), [rows, showCount]);

  const tableLoading = isSummary ? report.key !== reportKey : loading;
  const selectedRow = rows.find((row) => row.id === selected) || null;
  // A report row with one shortage entry acts on that entry.
  // For multiple entries, open the item in Register and select an individual entry.
  const singleReportId = isSummary && !tableLoading && selectedRow?.shortage_ids?.length === 1
    ? selectedRow.shortage_ids[0]
    : null;
  const entry = isSummary
    ? (singleReportId != null ? allRows.find((row) => String(row.id) === String(singleReportId)) || null : null)
    : selectedRow;

  /* ── Register checkboxes → Complete ── */
  // Example: tick 1572 + 1573 → checkedIds [1572, 1573] (the last ticked row is also the selected row)
  const checkedSet = new Set(checkedIds.map(String));
  const toggleChecked = (id) => {
    const next = checkedSet.has(String(id)) ? checkedIds.filter((x) => String(x) !== String(id)) : [...checkedIds, id];
    setCheckedIds(next);
    setSelected(next.length ? next[next.length - 1] : null);
  };
  const selectChecked = (ids = []) => {
    setCheckedIds(ids);
    setSelected(ids.length ? ids[ids.length - 1] : null);
  };
  // Rows Complete works on: ticked rows (or the one selected row), only Approved / Accepted
  let picked = isSummary ? [] : rows.filter((row) => checkedSet.has(String(row.id)));
  if (!picked.length && entry) picked = [entry];
  const completable = picked.filter(canCompleteShortage);

  const refresh = () => {
    fetchRows();
    setReloadTick((n) => n + 1);
  };
  const onSaved = () => {
    refresh();
    setSelected(null);
    setCheckedIds([]);
  };

  /* ── Tabs and filters ── */
  // Register From / To default = 1st of this month to today (a user limited to 3 days gets 3)
  const registerDates = { fromDate: dateLimits.from || "", toDate: dateLimits.to || "" };

  const switchTab = (id) => {
    setPageTab(id);
    setSelected(null);
    setCheckedIds([]);
    setItemFilter(null);
    const dates = id === "register" ? registerDates : { fromDate: "", toDate: "" };
    setParams((p) => ({ ...p, ...dates, tab: id, sortKey: "", sortDir: "desc" }));
  };

  /**
   * Report item code / Primary Report prime item click → Register with exactly that row's entries (its Shortage No).
   * The reports leave Deviation out, so Deviation never shows here either. Dates cleared → every entry is loaded.
   * Example: Report row MS074TW (ids [237, 617, 1104, 1636]) → Register shows only those 4 entries.
   */
  const drillToRegister = useCallback(
    (row) => {
      const ids = row?.shortage_ids || [];
      if (!ids.length) return;
      let label = row.item_code || row.itemcode; // Report row = one item, all months
      if (row.prime_item_code) label = `Prime ${row.prime_item_code}`;
      setPageTab("register");
      setSelected(null);
      setCheckedIds([]);
      setItemFilter({ ids, label });
      setParams((p) => ({
        ...p,
        tab: "register",
        statuses: DEFAULT_STATUSES,
        fromDate: "",
        toDate: "",
        sortKey: "",
        sortDir: "desc",
      }));
    },
    [setParams]
  );

  const handleReset = () => {
    setTempSearch("");
    setPickedView(null);
    setItemFilter(null);
    setSelected(null);
    setCheckedIds([]);
    const dates = isRegister ? registerDates : { fromDate: "", toDate: "" };
    setParams((p) => ({ ...p, ...DEFAULT_PARAMS, ...dates, tab: pageTab, sortKey: "", sortDir: "desc" }));
  };

  /** Filter strip → params. Quick filters (View / Status / Type) send only their key; Search sends everything. */
  const applyFilters = (data) => {
    setSelected(null);
    setCheckedIds([]);
    if (data.view) setPickedView(data.view);
    setParams((p) => {
      const next = { ...p };
      if (data.type) next.type = data.type;
      if (data.group) next.group = data.group;
      if (data.statuses) next.statuses = fromCheckboxMap(data.statuses);
      if (isRegister) {
        next.fromDate = String(data.fromDate || "").slice(0, 10);
        next.toDate = String(data.toDate || "").slice(0, 10);
      }
      return next;
    });
  };

  const box = (w) => ({ className: `${w} md:shrink-0 md:grow-0 md:min-w-0` });
  const typeFilter = { label: "Type", key: "type", value: params.type, options: TYPE_OPTIONS, variant: "quick", ...box("md:w-[7rem]") };
  // Locked group page (groupName prop) → no Group filter
  const groupFilter = groupName ? [] : [{ label: "Group", key: "group", value: params.group, options: GROUP_OPTIONS, preserveOrder: true, variant: "quick", ...box("md:w-[8rem]") }];
  const statusFilter = {
    type: LIST_FILTER_TYPES.TRIGGER_SEARCH_MULTI,
    label: "Status",
    key: "statuses",
    value: toCheckboxMap(params.statuses),
    options: STATUS_OPTIONS,
    allLabel: "All statuses",
    variant: "quick",
    className: "md:min-w-[10rem] md:max-w-[12rem]",
  };
  const viewFilter = { label: "View", key: "view", value: view, options: VIEW_OPTIONS, preserveOrder: true, variant: "quick", ...box("md:w-[8.75rem]") };
  const filters = isRegister ? [statusFilter, typeFilter, ...groupFilter] : [viewFilter, typeFilter, ...groupFilter];

  /* ── Actions: New · Edit · Approve · Delete · Cancel ── */
  const act = (mode, row = entry) => {
    if (isSummary && !entry) {
      return toast.info(selectedRow?.shortage_ids?.length > 1
        ? "Click the item code to open its entries in Register, then select one."
        : "Select a row first.");
    }
    if (!row) return toast.info("Select a row first.");
    // Accepted / Complete = Production / Purchase has it → no edit / delete until they remove it
    if ((mode === "edit" || mode === "delete") && isShortageLocked(row)) return toast.warning(shortageLockedMessage(row, mode));
    if (mode === "delete") return setDeleteItem(row);
    if (mode === "reject" && !canCancelShortage(row)) return toast.info("Only Pending, Approved or Rejected entries can be cancelled.");
    if (mode === "approve" && isShortageApprovalDone(row)) return toast.info("Already approved. Edit first, then approve.");
    setModal({ mode, item: row });
  };

  const { openNewModal, tableHotkeyProps } = useListDrawerHotkeys({
    module: permissionModule,
    modalOpen: Boolean(modal || deleteItem || completeRows || bulkImportOpen),
    selectedId: selected,
    getSelectedRow: () => entry,
    openAdd: () => setModal({ mode: "add", item: null }),
    openEdit: (row) => act("edit", row),
    openApprove: (row) => act("approve", row),
    openDelete: (row) => act("delete", row),
    canApproveSelection: () => Boolean(entry && !isShortageApprovalDone(entry)),
    onApproveBlocked: () => toast.info("Select a row to open approve (Ctrl+A)."),
    canDeleteSelection: () => Boolean(entry),
  });

  /* ── Table ── */
  // Report: item columns, then Shortage No · Days · Last Approved · Last Remark
  const reportHeaders = useMemo(
    () => [...buildShortageMasterHeaders({ onDrillToItems: drillToRegister }), REPORT_SHORTAGE_NO_COL, ...REPORT_TRACK_COLS],
    [drillToRegister]
  );
  // Primary Report: prime item click → Register; then Shortage ID · Days · Last Approved · Last Remark
  const primeHeaders = useMemo(
    () => [...buildShortagePrimeHeaders({ onDrillToItems: drillToRegister }), ...REPORT_TRACK_COLS],
    [drillToRegister]
  );
  let headers = ITEM_HEADERS;
  if (view === "action") headers = ACTION_HEADERS;
  if (isReport) headers = reportHeaders;
  if (view === "primary_report") headers = primeHeaders;

  const handleSort = (key) => {
    setParams((p) => ({ ...p, sortKey: key, sortDir: p.sortKey === key && p.sortDir === "asc" ? "desc" : "asc" }));
  };

  const rowTone = (row) => {
    if (isOldMonthRow(row)) return ROW_TONE[SHORTAGE_STATUS.PENDING]; // earlier month, still open → Pending color
    if (isSummary) return "";
    return ROW_TONE[shortageStatusOf(row)] || "";
  };

  const { exporting, handleExport, exportDisabled } = useListPageExport({ moduleName: config.exportName, rows, headers });

  const footerContext =
    isRegister && itemFilter ? (
      <ListPageFooterContextStrip tone="cyan" onClear={() => setItemFilter(null)} clearLabel="Show all entries">
        {`Register · ${itemFilter.label}`}
      </ListPageFooterContextStrip>
    ) : null;

  const btn = "rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none shrink-0";
  const outlineBtn = `${btn} bg-white border-slate-300`;

  return (
    <div className={IMS_LIST_PAGE_SHELL}>
      <div className="bg-white border border-slate-300 flex flex-col flex-1 min-h-0 rounded-none shadow-sm overflow-hidden">
        <ListPageToolbar>
          <ListPageToolbarLayout
            tabs={<ImsSegmentedTabs active={pageTab} onChange={switchTab} tabs={SHORTAGE_PAGE_TABS} />}
            actions={
              <>
                <ActionButton module={permissionModule} action="add" label="New" icon={Plus} onClick={openNewModal} className={btn} />
                {isImsSuperAdmin(user) ? (
                  <ShortageBulkImport service={service} permissionModule={permissionModule} onOpenChange={setBulkImportOpen} onSuccess={onSaved} />
                ) : null}
                <ActionButton module={permissionModule} action="edit" variant="outline" label="Edit" icon={Edit3}
                  disabled={!entry} record={entry} onClick={() => act("edit")} className={outlineBtn} />
                <ActionButton module={permissionModule} action="authorize" variant="outline" label="Approve" icon={CheckCircle}
                  disabled={!entry || isShortageApprovalDone(entry)} record={entry} onClick={() => act("approve")} className={`${outlineBtn} text-emerald-600`} />
                <ActionButton module={permissionModule} action="delete" variant="danger" label="Delete" icon={Trash2}
                  disabled={!entry} record={entry} onClick={() => act("delete")} className={btn} />
                <ActionButton module={permissionModule} action="authorize" variant="outline" label="Cancel" icon={XCircle}
                  disabled={!entry || !canCancelShortage(entry)} record={entry} onClick={() => act("reject")} className={`${outlineBtn} text-rose-600`} />
                {/* Complete: ticked (or selected) Approved / Accepted entries */}
                <ActionButton module={permissionModule} action="authorize" variant="outline" label={completable.length > 1 ? `Complete (${completable.length})` : "Complete"} icon={CheckCheck}
                  disabled={!completable.length} onClick={() => setCompleteRows(completable)} className={`${outlineBtn} text-indigo-600`} />
                <div className="hidden sm:block w-px h-6 bg-slate-300 mx-1 shrink-0" />
                <button onClick={refresh} aria-label="Refresh" className="h-9 px-3 border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 rounded-none flex items-center justify-center shadow-none shrink-0">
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
            key={pageTab}
            showDate={isRegister}
            fromDate={isRegister ? params.fromDate : ""}
            toDate={isRegister ? params.toDate : ""}
            minDate={dateLimits.minDate}
            maxDate={dateLimits.maxDate}
            showSearchButton={isRegister} // dates → Search; View / Status / Type apply at once
            extraFilters={filters}
            extraFiltersBeforeDate={["view", "statuses", "type", "group"]}
            applyOnSearchEnter={false}
            searchVariant="quick"
            searchFieldClassName="md:w-[12rem]"
            dateFieldClassName="md:w-[8.75rem]"
            onApply={applyFilters}
            onReset={handleReset}
            searchValue={tempSearch}
            onSearchChange={setTempSearch}
            searchPlaceholder={isSummary ? "Search item, group..." : "Search item, type..."}
            searchLabel="Search Shortage"
          />
        </ListPageFilterStrip>

        <div className="flex-1 min-h-0 h-0 relative bg-white flex flex-col overflow-hidden isolate z-0">
          <DataTable
            headers={headers}
            data={tableRows}
            loading={tableLoading}
            viewMode={viewMode}
            allowCopy
            {...tableHotkeyProps}
            showSelection
            skeletonCount={PAGE_CHUNK}
            emptyIcon={AlertTriangle}
            emptyMessage={config.empty}
            sortKey={params.sortKey || ""}
            sortDir={params.sortDir}
            onSort={handleSort}
            selectedId={selected}
            onSelect={setSelected}
            getRowId={(row) => row.id}
            // Register: checkboxes (tick many, header ticks all) → Complete
            {...(isRegister
              ? { multiSelect: true, selectedIds: checkedIds, onToggleSelect: toggleChecked, onSelectIds: selectChecked, getSelectAllIds: () => rows.map((row) => row.id) }
              : {})}
            getRowClassName={rowTone}
            onLoadMore={() => setShown({ key: limitKey, count: showCount + PAGE_CHUNK })}
            hasMore={tableRows.length < rows.length}
            totalItems={rows.length}
            cardConfig={config.card}
          />
        </div>

        <AppListFooter
          shown={tableRows.length}
          total={rows.length}
          noun={config.noun}
          contextHint={footerContext}
          centerContent={<ListFooterColorLegend items={ROW_LEGEND} compact scrollStrip />}
          selected={selected}
          selectedRecord={selectedRow}
          selectionLabel={imsSelectionLabel.shortage}
          onClearSelection={() => selectChecked([])}
        />
      </div>

      {modal ? (
        <ShortageModal
          open
          onClose={() => setModal(null)}
          onSuccess={onSaved}
          editData={modal.item}
          mode={modal.mode}
          groupName={groupName}
          permissionModule={permissionModule}
          service={service}
        />
      ) : null}
      {completeRows ? (
        <DeleteModal
          item={{ id: "complete", name: `${completeRows.length} entr${completeRows.length === 1 ? "y" : "ies"}` }}
          onClose={() => setCompleteRows(null)}
          onSuccess={() => {
            setCompleteRows(null);
            onSaved();
          }}
          service={{
            delete: async () => {
              const res = await service.complete(completeRows.map((row) => row.id));
              if (res?.success === false) throw new Error(res.message || "Complete failed.");
            },
          }}
          entityLabel="Shortage"
          moduleSlug={permissionModule}
          tone="complete"
          title="Complete Shortage"
          confirmButtonLabel="Complete"
          confirmPrompt={`Complete ${completeRows.length} Approved / Accepted entr${completeRows.length === 1 ? "y" : "ies"}? They leave the Reports and the Maintain Job Card / BOP lists.`}
          successMessage="Shortage completed."
        />
      ) : null}
      {deleteItem ? (
        <DeleteModal
          item={deleteItem}
          onClose={() => setDeleteItem(null)}
          onSuccess={onSaved}
          service={service}
          entityLabel="Shortage"
          idKey="id"
          titleKey="itemcode"
          moduleSlug={permissionModule}
        />
      ) : null}
    </div>
  );
}
