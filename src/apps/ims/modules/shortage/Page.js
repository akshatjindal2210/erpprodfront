"use client";

import { useState, useCallback, useMemo, useEffect, useDeferredValue, useRef } from "react";
import { useSelector } from "react-redux";
import { Plus, AlertTriangle, RefreshCcw, Edit3, Trash2, CheckCircle, XCircle } from "lucide-react";
import { toast } from "react-toastify";
import dayjs from "dayjs";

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
import ImsSegmentedTabs from "@/ui/common/list/ImsSegmentedTabs";
import { useViewDateFilterDefaults } from "@/ui/common/list/dateFilterDefaults";
import { useListDrawerHotkeys } from "@/platform/hooks/list/useListDrawerHotkeys";
import { applyClientSearch, sortRowsByKey } from "@/ui/common/list/clientListSearch";
import { SCHEDULE_REPORT_FILTER } from "@/apps/ims/modules/schedule-planning/schedulePlanStatus";
import { getSelectedFinancialYear } from "@/platform/utils/global/financialYear";
import { clampMonthFieldRange, resolveShortageListDateRange } from "@/platform/utils/core/indianFinancialYear";
import { SHORTAGE_PAGE_TABS, buildShortageMasterHeaders, buildShortageItemWiseHeaders, formatShortageMonthDate, shortageYearMonthKey, shortageMasterSearchParts, shortageItemWiseSearchParts } from "@/apps/ims/modules/shortage/shortageColumns";
import { SHORTAGE_STATUS, canCancelShortage, shortageStatusOf } from "@/apps/ims/modules/shortage/shortageStatus";

const TYPE_FILTER_OPTIONS = [
  { label: "All Types", value: "all" },
  ...SHORTAGE_TYPES.map((t) => ({ label: t, value: t })),
];

/** Item-wise Status filter. Status 3 = Cancelled. */
const STATUS_FILTER_OPTIONS = [
  { label: "All Status", value: "all" },
  { label: "Approved", value: "approved" },
  { label: "Pending", value: "pending" },
  { label: "Rejected", value: "rejected" },
  { label: "Cancelled", value: "cancelled" },
];
const ITEM_STATUS_STATE = { approved: "report", pending: "pending", rejected: "rejected", cancelled: "cancelled" };

const DEFAULT_PAGE_TAB = "master";
const DEFAULT_ITEM_WISE_STATUS = "all";
const DEFAULT_MASTER_ACTION = "all";
const MASTER_STATUS = "approved";

/**
 * Shortage status: 0 Pending · 1 Approved · 2 Rejected · 3 Cancelled · 4 Accepted (Production).
 * Master View: Action Pending (default) · Report.
 * Action (under Action Pending): All · Approved · Rejected.
 */
const ACTION_FILTER_OPTIONS = [
  { label: "All", value: "all" },
  { label: "Approved", value: "approve" },
  { label: "Rejected", value: "rejected" },
];
/** Master View + Action → state sent to the master list. */
const masterState = (status, action) => {
  if (status !== "pending") return "report";
  if (action === "rejected") return "rejected";
  if (action === "approve") return "pending";
  return "action_pending"; // All = Pending Approve + Rejected
};
/** Internal row state (rejected = Production · cancelled = IMS · report = Approved/Accepted). */
const entryState = (row) => {
  const code = shortageStatusOf(row);
  if (code === SHORTAGE_STATUS.CANCELLED) return "cancelled";
  if (code === SHORTAGE_STATUS.REJECTED) return "rejected";
  if (code === SHORTAGE_STATUS.PENDING) return "pending";
  // Approved (1) + Accepted (4) both show as Report / Approved
  return "report";
};

/** Row tint (same style as Forwarding Note) + footer legend. */
const ROW_TONE = {
  pending: "[&_td]:bg-amber-50 [&_td:first-child]:shadow-[inset_3px_0_0_0_#f59e0b]",
  rejected: "[&_td]:bg-rose-50 [&_td:first-child]:shadow-[inset_3px_0_0_0_#f43f5e]",
  cancelled: "[&_td]:bg-slate-100 [&_td]:text-slate-500 [&_td:first-child]:shadow-[inset_3px_0_0_0_#94a3b8]",
};
const ROW_LEGEND = [
  { label: "Pending", barColor: "#f59e0b" },
  { label: "Rejected", barColor: "#f43f5e" },
  { label: "Cancelled", barColor: "#94a3b8" },
  { label: "Approved", barColor: "#ffffff" },
];

/**
 * Report filter: Default · Month (Month + Year, any year) · Date (From → To, inside the selected FY).
 * Month builds its own range (see buildShortageListFilters); Date sends reportType "custom" with dates only.
 */
const REPORT_MODE = { DEFAULT: SCHEDULE_REPORT_FILTER.DEFAULT, MONTH: "month", DATE: "date" };
const REPORT_MODE_OPTIONS = [
  { value: REPORT_MODE.DEFAULT, label: "Default" },
  { value: REPORT_MODE.MONTH, label: "Month" },
  { value: REPORT_MODE.DATE, label: "Date" },
];

/** January … December (value = month number). */
const MONTH_OPTIONS = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: dayjs().month(i).format("MMMM") }));
/** Years from 2010 up to the current year, newest first — a new year is added on its own (2027 from 1 Jan 2027). */
const FIRST_YEAR = 2010;
const YEAR_OPTIONS = Array.from({ length: dayjs().year() - FIRST_YEAR + 1 }, (_, i) => {
  const y = String(dayjs().year() - i);
  return { value: y, label: y };
});
const CURRENT_MONTH = String(dayjs().month() + 1);
const CURRENT_YEAR = String(dayjs().year());

/** First → last day of month/year (YYYY-MM-DD). */
function monthYearRange(month, year) {
  const start = dayjs(`${year}-${String(month).padStart(2, "0")}-01`);
  return start.isValid() ? { from: start.format("YYYY-MM-DD"), to: start.endOf("month").format("YYYY-MM-DD") } : null;
}

const buildShortageListFilters = (params, viewBounds = {}, groupName = null) => {
  const monthRange = params.reportMode === REPORT_MODE.MONTH ? monthYearRange(params.month, params.year) : null;
  const { from, to } = monthRange
    ? clampMonthFieldRange(monthRange, viewBounds)
    : resolveShortageListDateRange(params, getSelectedFinancialYear().name, viewBounds);
  const grpname = String(groupName || "").trim();
  return {
    ...(params.type !== "all" && { type: params.type }),
    ...((params.status === "approved" || params.status === "cancelled") && { approved: true }),
    ...((params.status === "pending" || params.status === "rejected") && { approved: false }),
    ...(from && { from_date: `${from} 00:00:00` }),
    ...(to && { to_date: `${to} 23:59:59` }),
    ...(grpname && { grpname }),
  };
};

export default function ShortagePage({
  groupName = null,
  permissionModule = "shortage",
  service = shortageService,
} = {}) {
  const user = useSelector(selectUser);
  const canBulkImport = isImsSuperAdmin(user);
  const canAccess = useCanAccess();
  const viewAccess = useMemo(() => canAccess(permissionModule, "view"), [canAccess, permissionModule]);
  const dateFilterDefaults = useViewDateFilterDefaults(viewAccess);
  const [viewMode, handleViewMode] = useViewMode();
  const [pageTab, setPageTab] = useState(DEFAULT_PAGE_TAB);
  const [itemWiseItemdcodeFilter, setItemWiseItemdcodeFilter] = useState(null);
  const [draftReportType, setDraftReportType] = useState(REPORT_MODE.DEFAULT);
  const [selected, setSelected] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [modalMode, setModalMode] = useState("add");
  const [editItem, setEditItem] = useState(null);
  const [deleteItem, setDeleteItem] = useState(null);
  const [masterLoading, setMasterLoading] = useState(false);
  const [masterRows, setMasterRows] = useState([]);
  const [masterDisplayLimit, setMasterDisplayLimit] = useState(100);
  const autoReportDone = useRef(false); // empty Pending Approve → Report only on first load

  const isMasterTab = pageTab === "master";

  const viewDateBounds = useMemo(
    () => ({ minDate: dateFilterDefaults.minDate, maxDate: dateFilterDefaults.maxDate }),
    [dateFilterDefaults.minDate, dateFilterDefaults.maxDate]
  );

  const shortageBuildFilters = useCallback(
    (listParams) => buildShortageListFilters(listParams, viewDateBounds, groupName),
    [viewDateBounds, groupName]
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
  } = useImsCrudList({
    service,
    buildFilters: shortageBuildFilters,
    errorMessage: "Failed to load shortage records",
    extraParams: {
      type: "all",
      status: "pending", // Master opens Action Pending
      action: DEFAULT_MASTER_ACTION, // Action: All | Pending Approve | Rejected
      reportType: SCHEDULE_REPORT_FILTER.DEFAULT,
      reportMode: REPORT_MODE.DEFAULT,
      fromDate: "",
      toDate: "",
      month: "all",
      year: "",
    },
  });

  const deferredSearch = useDeferredValue(tempSearch);

  const fetchMasterRows = useCallback(async () => {
    setMasterLoading(true);
    try {
      // `state` decides the rows on the backend (Report / Pending / Rejected / Action Pending All); date + type filters still apply.
      const state = masterState(params.status, params.action);
      const filters = { ...shortageBuildFilters(params), state };
      const res = await service.getMasterList({ filters });
      const data = Array.isArray(res?.data) ? res.data : [];
      setMasterRows(data);
      setMasterDisplayLimit(100);
      // First load only: empty Action Pending (All / Pending Approve) → Report.
      const emptyActionPending = state === "pending" || state === "action_pending";
      if (isMasterTab && emptyActionPending && !data.length && !autoReportDone.current) {
        setParams((p) => (p.status === MASTER_STATUS ? p : { ...p, status: MASTER_STATUS }));
      }
      autoReportDone.current = true;
      if (res && res.success === false) toast.warning(res?.message || "Could not load master shortage report.");
    } catch (err) {
      toast.error(err?.message || "Failed to load master shortage report");
      setMasterRows([]);
    } finally {
      setMasterLoading(false);
    }
  }, [params, shortageBuildFilters, service, setParams, isMasterTab]);

  useEffect(() => {
    void fetchMasterRows();
  }, [fetchMasterRows]);

  const refreshAll = useCallback(() => {
    fetchRows();
    void fetchMasterRows();
  }, [fetchRows, fetchMasterRows]);

  const isMonthReport = draftReportType === REPORT_MODE.MONTH;
  const isDateReport = draftReportType === REPORT_MODE.DATE;


  const handleReset = () => {
    // Stay on the current tab: Master → Action Pending; Item-wise → All Status.
    const onMaster = pageTab === "master";
    setTempSearch("");
    setDraftReportType(REPORT_MODE.DEFAULT);
    setItemWiseItemdcodeFilter(null);
    setSelected(null);
    setParams((prev) => ({
      ...prev,
      type: "all",
      status: onMaster ? "pending" : DEFAULT_ITEM_WISE_STATUS,
      action: DEFAULT_MASTER_ACTION,
      reportType: SCHEDULE_REPORT_FILTER.DEFAULT,
      reportMode: REPORT_MODE.DEFAULT,
      fromDate: "",
      toDate: "",
      month: "all",
      year: "",
      sortKey: onMaster ? "year_month" : "id",
      sortDir: "desc",
    }));
  };

  const extraFilters = useMemo(() => {
    // Compact widths — only as wide as the label/value needs (no flex-grow stretch).
    const compact = (w) => ({ className: `${w} md:shrink-0 md:grow-0 md:min-w-0` });
    const filters = [
      {
        label: isMasterTab ? "View" : "Status",
        key: "approvedStatus",
        value: isMasterTab && params.status !== "pending" ? MASTER_STATUS : params.status,
        options: isMasterTab
          ? [{ label: "Action Pending", value: "pending" }, { label: "Report", value: MASTER_STATUS }]
          : STATUS_FILTER_OPTIONS,
        ...compact(isMasterTab ? "md:w-[8.75rem]" : "md:w-[7.5rem]"),
        ...(isMasterTab ? { preserveOrder: true, variant: "quick" } : {}),
      },
      ...(isMasterTab && params.status === "pending"
        ? [{
            label: "Action",
            key: "actionFilter",
            value: params.action || DEFAULT_MASTER_ACTION,
            options: ACTION_FILTER_OPTIONS,
            preserveOrder: true,
            variant: "quick",
            ...compact("md:w-[6.5rem]"),
          }]
        : []),
      { label: "Type", key: "typeFilter", value: params.type, options: TYPE_FILTER_OPTIONS, ...compact("md:w-[7rem]") },
      { label: "Report", key: "reportType", value: draftReportType, options: REPORT_MODE_OPTIONS, preserveOrder: true, ...compact("md:w-[6.25rem]") },
    ];
    if (isMonthReport) {
      filters.push(
        { label: "Month", key: "month", value: params.month && params.month !== "all" ? params.month : CURRENT_MONTH, options: MONTH_OPTIONS, preserveOrder: true, ...compact("md:w-[8rem]") },
        { label: "Year", key: "year", value: params.year || CURRENT_YEAR, options: YEAR_OPTIONS, preserveOrder: true, ...compact("md:w-[5.5rem]") }
      );
    }
    return filters;
  }, [params.type, params.status, params.action, params.month, params.year, draftReportType, isMonthReport, isMasterTab]);

  const extraFiltersBeforeDate = useMemo(() => {
    const keys = ["typeFilter", "approvedStatus", "actionFilter", "reportType"];
    if (isMonthReport) keys.push("month", "year");
    return keys;
  }, [isMonthReport]);

  const drillToItemWise = useCallback((masterRow, { keepStatus } = {}) => {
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
        // keepStatus: carry the master Action into Item-wise (Rejected → Rejected; Approved → Pending).
        status: keepStatus
          ? (prev.status === "pending" && prev.action === "rejected"
            ? "rejected"
            : prev.status === "pending" && prev.action === "approve"
              ? "pending"
              : DEFAULT_ITEM_WISE_STATUS)
          : DEFAULT_ITEM_WISE_STATUS,
        sortKey: "id",
        sortDir: "desc",
      }));
    }
    setPageTab("item-wise");
    setSelected(null);
  }, [setParams]);

  const lockedGroup = String(groupName || "").trim().toLowerCase();

  const masterFilteredRows = useMemo(() => {
    let data = lockedGroup
      ? masterRows.filter((row) => String(row?.grpname || "").trim().toLowerCase() === lockedGroup)
      : masterRows;
    if (String(deferredSearch || "").trim()) {
      data = applyClientSearch(data, deferredSearch, {
        getParts: shortageMasterSearchParts,
        skipSort: true,
      });
    }
    return sortRowsByKey(data, params.sortKey || "year_month", params.sortDir || "desc");
  }, [masterRows, deferredSearch, params.sortKey, params.sortDir, lockedGroup]);

  const masterItems = useMemo(
    () => masterFilteredRows.slice(0, masterDisplayLimit),
    [masterFilteredRows, masterDisplayLimit]
  );

  const itemFilteredRows = useMemo(() => {
    let data = lockedGroup
      ? allRows.filter((row) => String(row?.grpname || "").trim().toLowerCase() === lockedGroup)
      : allRows;
    // Item-wise Status: exact entry state (Approved excludes Cancelled; Pending excludes Rejected).
    if (!isMasterTab && ITEM_STATUS_STATE[params.status]) {
      data = data.filter((row) => entryState(row) === ITEM_STATUS_STATE[params.status]);
    }
    if (itemWiseItemdcodeFilter) {
      const code = String(itemWiseItemdcodeFilter).trim();
      const ym = shortageYearMonthKey(params.fromDate || params.toDate);
      data = data.filter((row) => {
        if (String(row.itemdcode ?? "").trim() !== code) return false;
        return !ym || shortageYearMonthKey(row.month) === ym;
      });
    }
    if (String(deferredSearch || "").trim()) {
      data = applyClientSearch(data, deferredSearch, {
        getParts: shortageItemWiseSearchParts,
        skipSort: true,
      });
    }
    return sortRowsByKey(data, params.sortKey || "id", params.sortDir || "desc");
  }, [allRows, itemWiseItemdcodeFilter, params.fromDate, params.toDate, deferredSearch, params.sortKey, params.sortDir, lockedGroup, isMasterTab, params.status]);

  const [itemDisplayLimit, setItemDisplayLimit] = useState(100);
  useEffect(() => {
    setItemDisplayLimit(100);
  }, [deferredSearch, pageTab, itemWiseItemdcodeFilter, params.type, params.status, params.reportType, params.month, params.fromDate, params.toDate]);

  const itemItems = useMemo(
    () => itemFilteredRows.slice(0, itemDisplayLimit),
    [itemFilteredRows, itemDisplayLimit]
  );

  const tableRows = isMasterTab ? masterItems : itemItems;
  const tableTotal = isMasterTab ? masterFilteredRows.length : itemFilteredRows.length;
  const tableLoading = isMasterTab ? masterLoading : loading;

  const selectedRecord = useMemo(() => {
    const rows = isMasterTab ? masterFilteredRows : itemFilteredRows;
    return rows.find((row) => row.id === selected) || null;
  }, [isMasterTab, masterFilteredRows, itemFilteredRows, selected]);

  const masterView = masterState(params.status, params.action);

  /** Master aggregate → its real shortage entries (same itemdcode + YYYY-MM, matching Action filter). */
  const masterEntries = useCallback(
    (m) => {
      const code = String(m?.itemdcode ?? "").trim();
      const ym = String(m?.year_month ?? "").trim();
      if (!code || !ym) return [];
      return allRows.filter((r) => {
        if (String(r.itemdcode ?? "").trim() !== code || shortageYearMonthKey(r.month) !== ym) return false;
        const st = entryState(r);
        if (masterView === "action_pending") return st === "pending" || st === "rejected";
        return st === masterView;
      });
    },
    [allRows, masterView]
  );

  const actionEntry = useMemo(() => {
    if (!selectedRecord || !isMasterTab) return selectedRecord;
    const list = masterEntries(selectedRecord);
    return list.length === 1 ? list[0] : null;
  }, [isMasterTab, selectedRecord, masterEntries]);

  /** Item-wise: row as-is. Master: 1 entry → modal; many → Item-wise. */
  const act = useCallback(
    (mode, row = selectedRecord) => {
      if (!row) return toast.info("Select a row first.");
      let entry = row;
      if (isMasterTab) {
        const list = masterEntries(row);
        if (!list.length) return toast.warning("No shortage entry found. Refresh and try again.");
        if (list.length > 1) {
          toast.info(`${list.length} entries — pick one in Item-wise.`);
          return drillToItemWise(row, { keepStatus: true });
        }
        entry = list[0];
      }
      if (mode === "delete") return setDeleteItem(entry);
      if (mode === "reject" && !canCancelShortage(entry)) return toast.info("Only Pending, Approved or Rejected entries can be cancelled.");
      if (mode === "approve" && entry.approved) return toast.info("Already approved. Edit first, then approve.");
      setEditItem(entry);
      setModalMode(mode);
      setModalOpen(true);
    },
    [isMasterTab, selectedRecord, masterEntries, drillToItemWise]
  );

  const { openNewModal, tableHotkeyProps } = useListDrawerHotkeys({
    module: permissionModule,
    modalOpen: modalOpen || bulkImportOpen || !!deleteItem,
    selectedId: selected,
    getSelectedRow: useCallback(() => selectedRecord, [selectedRecord]),
    openAdd: useCallback(() => {
      setEditItem(null);
      setModalMode("add");
      setModalOpen(true);
    }, []),
    openEdit: useCallback((row) => act("edit", row), [act]),
    openApprove: useCallback((row) => act("approve", row), [act]),
    openDelete: useCallback((row) => act("delete", row), [act]),
    canApproveSelection: useCallback(
      () => !!selected && !!selectedRecord && !actionEntry?.approved,
      [selected, selectedRecord, actionEntry]
    ),
    onApproveBlocked: useCallback(() => toast.info("Select a row to open approve (Ctrl+A)."), []),
    canDeleteSelection: useCallback(() => !!selected, [selected]),
  });

  const masterHeaders = useMemo(
    () => buildShortageMasterHeaders({
      onDrillToItems: drillToItemWise,
      // Extra audit cols only for the matching Action — not on All (keeps table compact).
      showPendingAudit: masterView === "pending" || masterView === "action_pending",
      showRejectAudit: masterView === "rejected",
    }),
    [drillToItemWise, masterView]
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

  const onSaved = () => {
    refreshAll();
    setSelected(null);
  };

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
                    status: id === "master" ? "pending" : DEFAULT_ITEM_WISE_STATUS,
                    ...(id === "master" ? { action: DEFAULT_MASTER_ACTION } : {}),
                  }));
                }}
                tabs={SHORTAGE_PAGE_TABS}
              />
            }
            actions={
              <>
                <ActionButton module={permissionModule} action="add" label="New" icon={Plus} onClick={openNewModal} className="rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none shrink-0" />
                {canBulkImport ? (
                  <ShortageBulkImport
                    service={service}
                    permissionModule={permissionModule}
                    onOpenChange={setBulkImportOpen}
                    onSuccess={() => {
                      refreshAll();
                      setSelected(null);
                    }}
                  />
                ) : null}
                <ActionButton
                  module={permissionModule}
                  action="edit"
                  variant="outline"
                  label="Edit"
                  icon={Edit3}
                  disabled={!selected}
                  record={actionEntry}
                  onClick={() => act("edit")}
                  className="rounded-none h-9 bg-white text-[11px] font-bold uppercase px-4 border-slate-300 shadow-none shrink-0"
                />
                <ActionButton
                  module={permissionModule}
                  action="authorize"
                  variant="outline"
                  label="Approve"
                  icon={CheckCircle}
                  disabled={!selected || !!actionEntry?.approved}
                  record={actionEntry}
                  onClick={() => act("approve")}
                  className="rounded-none h-9 bg-white text-[11px] font-bold uppercase px-4 border-slate-300 text-emerald-600 shadow-none shrink-0"
                />
                <ActionButton
                  module={permissionModule}
                  action="delete"
                  variant="danger"
                  label="Delete"
                  icon={Trash2}
                  disabled={!selected}
                  record={actionEntry}
                  onClick={() => act("delete")}
                  className="rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none shrink-0"
                />
                <ActionButton
                  module={permissionModule}
                  action="authorize"
                  variant="outline"
                  label="Cancel"
                  icon={XCircle}
                  disabled={!selected || (!!actionEntry && !canCancelShortage(actionEntry))}
                  record={actionEntry}
                  onClick={() => act("reject")}
                  className="rounded-none h-9 bg-white text-[11px] font-bold uppercase px-4 border-slate-300 text-rose-600 shadow-none shrink-0"
                />

                <div className="hidden sm:block w-px h-6 bg-slate-300 mx-1 shrink-0" />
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
              if (key === "approvedStatus" && isMasterTab) {
                setParams((p) => ({ ...p, status: value }));
                setSelected(null);
                return;
              }
              if (key === "actionFilter") {
                setParams((p) => ({ ...p, action: value || DEFAULT_MASTER_ACTION }));
                setSelected(null);
                return;
              }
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
              // Quick filters (View / Action) apply instantly with only their own key —
              // keep the applied Report / Month / Date / Type as they are.
              if (data.reportType === undefined) {
                setParams((prev) => ({
                  ...prev,
                  status: data.approvedStatus || prev.status,
                  action: data.actionFilter || prev.action,
                }));
                return;
              }
              const mode = data.reportType ?? REPORT_MODE.DEFAULT;
              const month = data.month && data.month !== "all" ? data.month : CURRENT_MONTH;
              const year = data.year || CURRENT_YEAR;
              const fromDate = String(data.fromDate || "").trim();
              const toDate = String(data.toDate || "").trim();

              if (mode === REPORT_MODE.DATE && !fromDate && !toDate) {
                toast.warning("Select From or To date.");
                return;
              }

              // Month → that month of that year · Date → From/To only · Default → default range.
              const range =
                mode === REPORT_MODE.MONTH
                  ? { reportType: SCHEDULE_REPORT_FILTER.CUSTOM, reportMode: mode, month, year, fromDate: "", toDate: "" }
                  : mode === REPORT_MODE.DATE
                    ? { reportType: SCHEDULE_REPORT_FILTER.CUSTOM, reportMode: mode, month: "all", year: "", fromDate, toDate }
                    : { reportType: SCHEDULE_REPORT_FILTER.DEFAULT, reportMode: mode, month: "all", year: "", fromDate: "", toDate: "" };

              setDraftReportType(mode);
              setParams((prev) => ({
                ...prev,
                ...range,
                type: data.typeFilter || prev.type,
                status: data.approvedStatus || prev.status,
                action: data.actionFilter || prev.action,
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
            {...tableHotkeyProps}
            showSelection
            skeletonCount={params.pageSize || 100}
            emptyIcon={AlertTriangle}
            sortKey={params.sortKey ?? ""}
            sortDir={params.sortDir}
            onSort={handleSort}
            selectedId={selected}
            onSelect={setSelected}
            getRowId={(row) => row.id}
            getRowClassName={(row) => {
              if (!isMasterTab) return ROW_TONE[entryState(row)] || "";
              // Action = All → tint each aggregate from its entries (Rejected wins over Pending).
              if (masterView === "action_pending") {
                const list = masterEntries(row);
                if (list.some((r) => entryState(r) === "rejected")) return ROW_TONE.rejected;
                if (list.some((r) => entryState(r) === "pending")) return ROW_TONE.pending;
                return "";
              }
              return ROW_TONE[masterView] || "";
            }}
            onLoadMore={handleLoadMore}
            hasMore={tableRows.length < tableTotal}
            totalItems={tableTotal}
            cardConfig={
              isMasterTab
                ? { titleKey: "item_code", badgeIndices: [4, 6], detailIndices: [3, 7, 8], footerKey: "entry_count" }
                : { titleKey: "item_code", badgeIndices: [3, 7], detailIndices: [4, 5, 6], footerKey: "created_at" }
            }
          />
        </div>

        <AppListFooter
          shown={tableRows.length}
          total={tableTotal}
          noun={isMasterTab ? "Items" : "Shortage Records"}
          contextHint={shortageFooterContext}
          centerContent={<ListFooterColorLegend items={ROW_LEGEND} compact scrollStrip />}
          selected={selected}
          selectedRecord={selectedRecord}
          selectionLabel={imsSelectionLabel.shortage}
          onClearSelection={() => setSelected(null)}
        />
      </div>

      {modalOpen && (
        <ShortageModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          onSuccess={onSaved}
          editData={editItem}
          mode={modalMode}
          groupName={groupName}
          permissionModule={permissionModule}
          service={service}
        />
      )}
      {deleteItem && (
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
      )}
    </div>
  );
}
