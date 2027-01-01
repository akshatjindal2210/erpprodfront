"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarClock, CheckCircle, CheckCircle2, ClipboardList, Edit3, History, Loader2, MessageSquareQuote, RefreshCw, Shield, Trash2, XCircle } from "lucide-react";
import { toast } from "react-toastify";
import dayjs from "dayjs";

import { scheduleService } from "@/apps/purchase/lib/services/shortage";
import { formatShortageMonthDate } from "@/apps/purchase/modules/shortage/shortageColumns";
import { REPORT_TRACK_COLS } from "@/apps/ims/modules/shortage/shortageColumns";
import { SCHEDULE_REPORT_FILTER, REPORT_MODE, REPORT_MODE_OPTIONS, MONTH_OPTIONS, YEAR_OPTIONS, CURRENT_MONTH, CURRENT_YEAR, monthYearRange } from "@/apps/purchase/lib/config/reportFilters";
import { IMS_DRAWER_FOOTER_WRAP, IMS_DRAWER_BTN_CANCEL, IMS_DRAWER_BTN_APPROVE } from "@/apps/ims/lib/helpers/masterListUi";
import { DrawerSection, DrawerDetailField } from "@/apps/production/modules/shortage/primeItem";
import JobCardActivityDrawer from "@/apps/production/modules/jc/JobCardActivityDrawer";
import { IMS_LIST_PAGE_SHELL } from "@/ui/common/list/listPageShellClasses";
import { ListPageToolbar, ListPageToolbarLayout } from "@/ui/common/list/ListPageToolbar";
import { ListPageAddButton, ListPageEditButton, ListPageViewButton, ListPageApproveButton, LIST_PAGE_OUTLINE_ACTION, LIST_PAGE_DANGER_ACTION } from "@/ui/common/list/listPageCrud";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import ImsSegmentedTabs from "@/ui/common/list/ImsSegmentedTabs";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import { useListPageExport } from "@/platform/hooks/list/useListPageExport";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import AppListFooter, { ListFooterColorLegend } from "@/ui/common/list/listPageFooter";
import { CURRENT_MONTH_LEGEND, PENDING_LEGEND, CANCELLED_LEGEND, isOldMonthRow } from "@/apps/ims/modules/shortage/shortageStatus";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import { useViewDateFilterDefaults } from "@/ui/common/list/dateFilterDefaults";
import { applyClientSearch, sortRowsByKey } from "@/ui/common/list/clientListSearch";
import { FormLabel, OK_INPUT } from "@/ui/common/Constants";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import DataTable from "@/ui/primitives/DataTable";
import Drawer from "@/ui/primitives/Drawer";
import ActionButton from "@/ui/primitives/ActionButton";
import DeleteModal from "@/ui/common/modals/DeleteModal";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { formatDateTime, formatDocDate } from "@/platform/utils/core/utilHelper";
import { getSelectedFinancialYear } from "@/platform/utils/global/financialYear";
import { clampMonthFieldRange, resolveShortageListDateRange } from "@/platform/utils/core/indianFinancialYear";

/**
 * Purchase → BOP Shortage: Register / Pending Shortage. Same screen as Production Maintain Job Card:
 *   New Shortage     → Approve (Accept → Pending Schedule · Reject → back to IMS) · Delete a Cancelled item → Pending again
 *   Pending Schedule → New (schedule date + qty) → Running Schedule → Edit · Complete
 *   Register         → every schedule (Pending / Running / Complete)
 * Default Type cascade (ignore search text):
 *   New Shortage → if empty → Pending Schedule → if empty → Running Schedule.
 */

const MODULE = "purchase_bop_shortage";

/** Page tabs (same as Maintain Job Card). Opens on Pending Shortage. */
const TABS = [
  { id: "register", label: "Register", icon: CheckCircle2 },
  { id: "pending", label: "Pending Shortage", icon: ClipboardList },
];

/** Pending Shortage → Type. */
const TYPE_OPTIONS = [
  { label: "New Shortage", value: "new" },
  { label: "Pending Schedule", value: "pending" },
  { label: "Running Schedule", value: "running" },
];

/** Register → Status. */
const STATUS_OPTIONS = [
  { label: "All Status", value: "all" },
  { label: "Pending", value: "pending" },
  { label: "Running", value: "running" },
  { label: "Complete", value: "complete" },
];

/** New Shortage badge (only pending lines are listed) · schedule badges by statuscode. */
const PENDING_BADGE = ["Pending", "bg-amber-50 text-amber-600 border-amber-100"];
const SCH_BADGE = {
  1: ["Pending", "bg-amber-50 text-amber-600 border-amber-100"],
  2: ["Running", "bg-indigo-50 text-indigo-600 border-indigo-100"],
  3: ["Complete", "bg-emerald-50 text-emerald-600 border-emerald-100"],
  rejected: ["Cancelled", "bg-rose-50 text-rose-600 border-rose-100"],
};
const SCH_PENDING = 1;
const SCH_RUNNING = 2;
const SCH_COMPLETE = 3;

/** Export file name per view. */
const EXPORT_NAME = { new: "BOP New Shortage", pending: "BOP Pending Schedule", running: "BOP Running Schedule", register: "BOP Shortage Register" };

/** Pending Schedule › Status (default Accepted). New Shortage has no Status filter. */
const PENDING_STATUS_OPTIONS = [
  { label: "Accepted", value: "accepted" },
  { label: "Cancelled", value: "rejected" },
  { label: "All Status", value: "all" },
];

/** Row tint: New Shortage pending yellow · rejected red (same as Maintain Job Card). */
const PENDING_TONE = "[&_td]:bg-amber-50/70";
const REJECTED_TONE = "[&_td]:bg-rose-50/30";

/** Footer color legend: New Shortage rows are pending (yellow); schedule rows are white, rejected red. */
const NEW_LEGEND = [PENDING_LEGEND];
const SCHEDULE_LEGEND = [PENDING_LEGEND, CURRENT_MONTH_LEGEND, CANCELLED_LEGEND];

/**
 * Pending Schedule rows for a Status:
 *   accepted → pending schedules · rejected → rejected BOP lines (grouped by prime item) · all → both.
 * Rejected rows get { rejected: true, statuscode: "rejected" } so they fit the schedule columns.
 */
async function loadPendingSchedule(body, decision) {
  let schedules = [];
  let rejected = [];
  if (decision !== "rejected") {
    const res = await scheduleService.list({ ...body, view: "pending" });
    if (res?.success === false) throw new Error(res.message || "Failed to load.");
    schedules = res?.data || [];
  }
  if (decision !== "accepted") {
    const res = await scheduleService.getNewShortage({ ...body, decision: "rejected" });
    if (res?.success === false) throw new Error(res.message || "Failed to load.");
    rejected = (res?.data || []).map((row) => ({ ...row, rejected: true, docno: null, statuscode: "rejected" }));
  }
  return { data: [...schedules, ...rejected] };
}

/** Fixed small width for a filter box. */
const compact = (width) => ({ className: `${width} md:shrink-0 md:grow-0 md:min-w-0` });

const text = (v) => <span className="text-[10px] text-slate-600 truncate block">{v || "—"}</span>;
const num = (v) => <span className="font-black text-slate-700 text-[11px] tabular-nums">{v == null ? "—" : Number(v).toLocaleString()}</span>;
const when = (v) => <span className="text-[10px] text-slate-400 font-medium">{formatDateTime(v)}</span>;
const badge = ([label, tone]) => <span className={`px-2 py-0.5 text-[9px] font-black uppercase border ${tone}`}>{label}</span>;

/** "HW008 (1,198,159), HW008TW (178,168)" — copy text of Items (Qty). */
const itemsText = (row) => (row.items || []).map((it) => `${it.item_code} (${Number(it.qty).toLocaleString()})`).join(", ");

/* Columns — same names / order / style as Maintain Job Card New Shortage (without RM columns). */
const COL_DOC_NO = ["Doc No", "docno", (v) => (
  <span className={v ? "font-mono text-indigo-600 font-bold text-[11px]" : "text-slate-400 text-[10px]"}>{v || "—"}</span>
), { width: "120px" }];
/** ims_shortage line ids, e.g. "1576, 1585" (full list on hover). */
const idsText = (row) => (row.shortage_ids || []).join(", ");
const COL_SHORTAGE_IDS = ["Shortage ID", "shortage_ids", (_v, row) => (
  <span className="font-mono text-indigo-600 font-bold text-[11px] whitespace-normal break-words block">{idsText(row) || "—"}</span>
), { width: "220px", wrap: true, sortable: false, copyValue: idsText }];
const COL_PRIME = ["Prime Item", "prime_item_code", (v) => <span className="font-bold text-slate-800 uppercase text-[11px]">{v || "—"}</span>, { width: "150px" }];
const COL_TOTAL_QTY = ["Total Qty", "qty", num, { width: "110px", align: "center" }];
/** Total Weight (KG) = Σ item weight × qty. "*" = an item has no weight in the item master. */
const weightText = (row) => {
  if (row.total_weight_kg == null) return "—";
  const kg = Number(row.total_weight_kg).toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (row.weight_missing) return `${kg} *`;
  return kg;
};
const COL_WEIGHT = ["Total Weight (KG)", "total_weight_kg", (_v, row) => (
  <span className="font-semibold text-slate-700 text-[11px] tabular-nums" title={row.weight_missing ? "Some items have no weight in the item master" : ""}>{weightText(row)}</span>
), { width: "140px", align: "center", copyValue: weightText }];
const COL_ITEMS = ["Items (Qty)", "items", (v) => (
  <div className="flex flex-wrap gap-1 py-0.5">
    {(v || []).map((it) => (
      <span key={it.item_code} className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-50 text-slate-700 border border-slate-200 whitespace-nowrap">
        {it.item_code} <span className="text-indigo-600 tabular-nums">({Number(it.qty).toLocaleString()})</span>
      </span>
    ))}
  </div>
), { width: "340px", sortable: false, copyValue: itemsText }];
const COL_DESC = ["Item Description", "prime_item_desc", (v) => <span className="text-[10px] text-slate-500 italic truncate block">{v || "—"}</span>, { width: "220px" }];

/** New Shortage: Prime Item · Total Qty · Weight · Status · Items (Qty) · Item Description · Shortage ID · Days · Last Approved · Last Remark. */
const NEW_HEADERS = [
  COL_PRIME,
  COL_TOTAL_QTY,
  COL_WEIGHT,
  ["Status", "status_badge", () => badge(PENDING_BADGE), { width: "120px", sortable: false, copyValue: () => PENDING_BADGE[0] }],
  COL_ITEMS,
  COL_DESC,
  COL_SHORTAGE_IDS,
  ...REPORT_TRACK_COLS,
];

/** Pending / Running Schedule + Register: same first columns, then the schedule fields. */
const SCHEDULE_HEADERS = [
  COL_DOC_NO,
  COL_PRIME,
  COL_TOTAL_QTY,
  COL_WEIGHT,
  ["Status", "statuscode", (v) => badge(SCH_BADGE[v] || SCH_BADGE[SCH_PENDING]), { width: "120px", copyValue: (row) => (SCH_BADGE[row.statuscode] || SCH_BADGE[SCH_PENDING])[0] }],
  COL_ITEMS,
  COL_DESC,
  ["Sch Date", "schdate", (v) => text(v ? formatDocDate(v) : ""), { width: "110px", copyValue: (row) => (row.schdate ? formatDocDate(row.schdate) : "") }],
  ["Sch Qty", "schqty", num, { width: "100px", align: "center" }],
  ["Remarks", "remarks", text, { width: "180px" }],
  ["Accepted By", "usera", text, { width: "110px" }],
  ["Accepted At", "datea", when, { width: "150px", copyValue: (row) => (row.datea ? formatDateTime(row.datea) : "") }],
  ["Updated By", "usere", text, { width: "110px" }],
  ["Updated At", "datee", when, { width: "150px", copyValue: (row) => (row.datee ? formatDateTime(row.datee) : "") }],
  ...REPORT_TRACK_COLS,
];

/** Report filter → { from, to } (YYYY-MM-DD), same rules as the Shortage report. */
function reportRange(report, bounds) {
  if (report.mode === REPORT_MODE.MONTH) {
    return clampMonthFieldRange(monthYearRange(report.month, report.year), bounds);
  }
  let reportType = SCHEDULE_REPORT_FILTER.DEFAULT;
  if (report.mode === REPORT_MODE.DATE) reportType = SCHEDULE_REPORT_FILTER.CUSTOM;
  const params = { reportType, fromDate: report.fromDate, toDate: report.toDate };
  return resolveShortageListDateRange(params, getSelectedFinancialYear().name, bounds);
}

const DEFAULT_REPORT = { mode: REPORT_MODE.DEFAULT, month: CURRENT_MONTH, year: CURRENT_YEAR, fromDate: "", toDate: "" };

/** Purchase → BOP Shortage. Each tab keeps its own filters (key = tab). */
export default function BopShortagePage() {
  const [tab, setTab] = useState("pending");
  const tabs = <ImsSegmentedTabs active={tab} onChange={setTab} tabs={TABS} />;
  return <ScheduleTab key={tab} view={tab} tabs={tabs} />;
}

/** `view` = "pending" (Pending Shortage) | "register". `tabs` = the page tab switch. */
function ScheduleTab({ view, tabs }) {
  const canAccess = useCanAccess();
  const viewAccess = useMemo(() => canAccess(MODULE, "view"), [canAccess]);
  const dateDefaults = useViewDateFilterDefaults(viewAccess);
  const bounds = useMemo(() => ({ minDate: dateDefaults.minDate, maxDate: dateDefaults.maxDate }), [dateDefaults.minDate, dateDefaults.maxDate]);

  const isRegister = view === "register";
  const [type, setType] = useState("new"); // Pending Shortage → Type
  const [typePicked, setTypePicked] = useState(false); // user chose Type — do not cascade
  const [status, setStatus] = useState("all"); // Register → Status
  const [decision, setDecision] = useState("accepted"); // Pending Schedule → Status (accepted | rejected = Cancelled | all)
  const [report, setReport] = useState(DEFAULT_REPORT);
  const [draftMode, setDraftMode] = useState(REPORT_MODE.DEFAULT);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState({ key: "", dir: "asc" });
  const [reloadTick, setReloadTick] = useState(0);

  const [selectedIds, setSelectedIds] = useState([]);
  const [openDrawer, setOpenDrawer] = useState(null); // { kind: "schedule" | "view" | "decide" | "activity" | "complete" | "delete" | "reset", row?, rows? }

  // "new" | "pending" | "running" | "register"
  const mode = isRegister ? "register" : type;
  const isNew = mode === "new";
  const range = useMemo(() => reportRange(report, bounds), [report, bounds]);
  // Pending Shortage tab: no date filter → every pending entry, Complete hidden.
  // Register tab: Report filter — Default (every open entry, Complete hidden) · Month · Date.
  const openOnly = !isRegister || report.mode === REPORT_MODE.DEFAULT;
  // Range sent with every call (list, Accept, Reject, Move to Pending).
  // Example: Pending Shortage / Register Default → {} · Register Nov → { from_date: "2026-11-01", to_date: "2026-11-30" }
  const rangeBody = useMemo(() => {
    if (openOnly) return {};
    return { from_date: range.from || "", to_date: range.to || "" };
  }, [openOnly, range]);

  // Load rows. `loading` = this query's rows have not arrived yet.
  const queryKey = JSON.stringify({ mode, status, decision, rangeBody, openOnly, reloadTick });
  const [loaded, setLoaded] = useState({ key: "", rows: [] });
  const loading = loaded.key !== queryKey;

  useEffect(() => {
    let alive = true;
    const body = { ...rangeBody, open_only: openOnly };
    async function load() {
      let rows = [];
      let failed = false;
      try {
        let res;
        if (mode === "new") res = await scheduleService.getNewShortage({ ...body, decision: "pending" });
        else if (mode === "register") res = await scheduleService.list({ ...body, view: status });
        else if (mode === "pending") res = await loadPendingSchedule(body, decision);
        else res = await scheduleService.list({ ...body, view: mode });
        if (Array.isArray(res?.data)) rows = res.data;
        // Schedule rows: itemdcode is the prime item → same keys as New Shortage rows (rejected rows already have them).
        if (mode !== "new") {
          rows = rows.map((r) => (r.rejected ? r : { ...r, prime_item_code: r.item_code || r.itemcode, prime_item_desc: r.item_desc }));
        }
      } catch (err) {
        failed = true;
        toast.error(err?.message || "Failed to load.");
      }
      if (alive) {
        setLoaded({ key: queryKey, rows });
        // Empty Type → next Type. Search text and a user-picked Type do not cascade.
        if (!failed && !isRegister && !typePicked && !rows.length) {
          if (mode === "new") setType("pending");
          else if (mode === "pending" && decision === "accepted") setType("running");
        }
      }
    }
    void load();
    return () => {
      alive = false;
    };
  }, [queryKey, mode, status, decision, rangeBody, openOnly, isRegister, typePicked]);

  const reload = () => {
    setSelectedIds([]);
    setReloadTick((n) => n + 1);
  };

  const rows = useMemo(() => {
    let data = loaded.rows;
    if (search.trim()) data = applyClientSearch(data, search, { skipSort: true });
    if (sort.key) data = sortRowsByKey(data, sort.key, sort.dir);
    return data;
  }, [loaded.rows, search, sort]);

  // Row id: New Shortage / rejected row = prime item + docno ("47-0") · schedule row = docno
  const rowId = (row) => (isNew || row.rejected ? row.id : row.docno);
  const selectedRows = useMemo(() => {
    const ids = new Set(selectedIds.map(String));
    return rows.filter((r) => ids.has(String(isNew || r.rejected ? r.id : r.docno)));
  }, [rows, selectedIds, isNew]);
  const one = selectedRows.length === 1 ? selectedRows[0] : null;
  const rejectedRows = selectedRows.filter((r) => r.rejected);

  const schedule = isNew || one?.rejected ? null : one; // a pur_bop_shortage row
  const canNew = schedule?.statuscode === SCH_PENDING;
  const canEdit = schedule?.statuscode === SCH_RUNNING;
  // New Shortage: only Approve (Accept / Reject), same as Maintain Job Card
  const canView = Boolean(schedule);
  const canLog = Boolean(schedule);
  const canApprove = isNew ? selectedRows.length > 0 : schedule?.statuscode === SCH_RUNNING;
  // Delete: rejected row(s) → back to New Shortage · schedule → delete it (not Complete)
  const canDelete = rejectedRows.length > 0 || (Boolean(schedule) && schedule.statuscode !== SCH_COMPLETE);

  const open = (kind, extra = {}) => setOpenDrawer({ kind, ...extra });
  const close = () => setOpenDrawer(null);
  const onDelete = () => {
    if (rejectedRows.length) return open("reset", { rows: rejectedRows });
    open("delete", { row: schedule });
  };
  const onApprove = () => (isNew ? open("decide", { rows: selectedRows }) : open("complete", { row: schedule }));

  const completeService = { delete: (docno) => scheduleService.complete(docno) };
  // Rejected → Pending again: all child items of the selected prime rows. Example: [HW008 row] → [47, 19233]
  const resetService = {
    delete: () => scheduleService.reset({ ...rangeBody, itemdcodes: (openDrawer?.rows || []).flatMap((r) => r.itemdcodes || []) }),
  };

  const extraFilters = useMemo(() => {
    const filters = [];
    if (isRegister) {
      filters.push({ label: "Status", key: "status", value: status, options: STATUS_OPTIONS, preserveOrder: true, variant: "quick", ...compact("md:w-[8rem]") });
    } else {
      filters.push({ label: "Type", key: "type", value: type, options: TYPE_OPTIONS, preserveOrder: true, variant: "quick", ...compact("md:w-[9.5rem]") });
      if (type === "pending") {
        filters.push({ label: "Status", key: "decision", value: decision, options: PENDING_STATUS_OPTIONS, preserveOrder: true, variant: "quick", ...compact("md:w-[7rem]") });
      }
    }
    // Report filter on Register only (Pending Shortage has no date filter)
    if (!isRegister) return filters;
    filters.push({ label: "Report", key: "reportType", value: draftMode, options: REPORT_MODE_OPTIONS, preserveOrder: true, ...compact("md:w-[6.25rem]") });
    if (draftMode === REPORT_MODE.MONTH) {
      filters.push(
        { label: "Month", key: "month", value: report.month, options: MONTH_OPTIONS, preserveOrder: true, ...compact("md:w-[8rem]") },
        { label: "Year", key: "year", value: report.year, options: YEAR_OPTIONS, preserveOrder: true, ...compact("md:w-[5.5rem]") }
      );
    }
    return filters;
  }, [isRegister, status, type, decision, draftMode, report.month, report.year]);

  const onFilterChange = (key, value) => {
    if (key === "type") {
      setTypePicked(true);
      setType(value || "new");
    }
    if (key === "decision") setDecision(value || "accepted");
    if (key === "status") setStatus(value || "all");
    if (key === "type" || key === "decision" || key === "status") setSelectedIds([]);
    if (key === "reportType") {
      const next = value || REPORT_MODE.DEFAULT;
      setDraftMode(next);
      if (next === REPORT_MODE.DEFAULT) setReport(DEFAULT_REPORT);
    }
  };

  const onApply = (data) => {
    if (data.reportType === undefined) return; // Type / Status already applied
    const nextMode = data.reportType || REPORT_MODE.DEFAULT;
    const fromDate = String(data.fromDate || "").trim();
    const toDate = String(data.toDate || "").trim();
    if (nextMode === REPORT_MODE.DATE && !fromDate && !toDate) {
      toast.warning("Select From or To date.");
      return;
    }
    setReport({
      mode: nextMode,
      month: data.month && data.month !== "all" ? data.month : CURRENT_MONTH,
      year: data.year || CURRENT_YEAR,
      fromDate,
      toDate,
    });
    setSelectedIds([]);
  };

  const onReset = () => {
    setSearch("");
    setDraftMode(REPORT_MODE.DEFAULT);
    setReport(DEFAULT_REPORT);
    setTypePicked(false);
    setType("new");
    setDecision("accepted");
    setStatus("all");
    setSelectedIds([]);
    setReloadTick((n) => n + 1);
  };

  const kind = openDrawer?.kind;
  let tableHeaders = SCHEDULE_HEADERS;
  if (isNew) tableHeaders = NEW_HEADERS;
  let noun = "Schedules";
  if (isNew) noun = "Items";

  // Card view + Export (same as the other list pages). Export = the rows shown, with the table columns.
  const [viewMode, handleViewMode] = useViewMode();
  const { exporting, handleExport, exportDisabled } = useListPageExport({
    moduleName: EXPORT_NAME[mode] || "BOP Shortage",
    rows,
    headers: tableHeaders,
  });
  // Card: prime item title · status + qty badges · a few details
  const cardConfig = isNew
    ? { titleKey: "prime_item_code", badgeIndices: ["status_badge", "qty"], detailIndices: ["shortage_ids", "prime_item_desc", "approved_at"] }
    : { titleKey: "prime_item_code", badgeIndices: ["statuscode", "qty"], detailIndices: ["docno", "prime_item_desc", "schdate"] };

  return (
    <div className={IMS_LIST_PAGE_SHELL}>
      <div className="bg-white border border-slate-300 flex flex-col flex-1 min-h-0 rounded-none shadow-sm overflow-hidden">
        <ListPageToolbar>
          <ListPageToolbarLayout
            tabs={tabs}
            actions={
              <>
                <ListPageAddButton module={MODULE} disabled={!canNew} onClick={() => open("schedule", { row: schedule })} title="New schedule (date + qty)" />
                <ListPageEditButton module={MODULE} icon={Edit3} disabled={!canEdit} record={schedule} onClick={() => open("schedule", { row: schedule })} />
                <ListPageViewButton module={MODULE} disabled={!canView} record={schedule} onClick={() => open("view", { row: schedule })} />
                <ActionButton module={MODULE} action="view" variant="outline" label="Activity Log" icon={History}
                  disabled={!canLog} record={schedule} onClick={() => open("activity", { row: schedule })} className={`${LIST_PAGE_OUTLINE_ACTION} text-slate-600`} />
                <ActionButton module={MODULE} action={rejectedRows.length ? "authorize" : "delete"} variant="danger" label="Delete" icon={Trash2}
                  disabled={!canDelete} onClick={onDelete} className={LIST_PAGE_DANGER_ACTION}
                  title={rejectedRows.length ? "Delete cancelled item → back to New Shortage (Accept / Reject again)" : "Delete schedule → entries back to New Shortage"} />
                <ListPageApproveButton module={MODULE} variant="outline" label={isNew ? "Approve" : "Complete"} disabled={!canApprove} record={one}
                  onClick={onApprove} className={`${LIST_PAGE_OUTLINE_ACTION} text-emerald-600`}
                  title={isNew ? "Accept / Reject selected items" : "Complete the running schedule"} />
                <div className="hidden sm:block w-px h-6 bg-slate-300 mx-0.5 shrink-0" />
                <button type="button" onClick={reload} aria-label="Refresh"
                  className="h-9 px-3 border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 rounded-none flex items-center justify-center shadow-none shrink-0">
                  <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
                </button>
              </>
            }
            viewToggle={
              <ListPageExportToggle viewMode={viewMode} setMode={handleViewMode} exporting={exporting} disabled={loading || exportDisabled} onExport={handleExport} />
            }
          />
        </ListPageToolbar>

        <ListPageFilterStrip>
          <DateRangeFilter
            key={draftMode}
            showDate={isRegister && draftMode === REPORT_MODE.DATE}
            // Search only for the server filters (Register › Report Month / Date); Type / Status apply at once
            showSearchButton={isRegister && draftMode !== REPORT_MODE.DEFAULT}
            fromDate={draftMode === REPORT_MODE.DATE ? report.fromDate : ""}
            toDate={draftMode === REPORT_MODE.DATE ? report.toDate : ""}
            extraFilters={extraFilters}
            extraFiltersBeforeDate={["status", "type", "decision", "reportType", "month", "year"]}
            applyOnSearchEnter={false}
            searchVariant="quick"
            searchFieldClassName="md:w-[13rem]"
            onExtraFilterChange={onFilterChange}
            onApply={onApply}
            onReset={onReset}
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search item code, description..."
            searchLabel={isRegister ? "Search Register" : "Search Shortage"}
            minDate={dateDefaults.minDate}
            maxDate={dateDefaults.maxDate}
          />
        </ListPageFilterStrip>

        <div className="flex-1 min-h-0 h-0 relative bg-white flex flex-col overflow-hidden isolate z-0">
          <DataTable
            headers={tableHeaders}
            data={rows}
            loading={loading}
            allowCopy
            showSelection
            multiSelect
            selectedIds={selectedIds}
            onSelectIds={setSelectedIds}
            getRowId={rowId}
            getRowClassName={(row) => {
              if (isOldMonthRow(row)) return PENDING_TONE; // Earlier month, still open → Pending color
              if (row.rejected) return REJECTED_TONE;
              return isNew ? PENDING_TONE : "";
            }}
            onRowDoubleClick={(row) => {
              // Same as Maintain Job Card: double-click a pending row → Accept / Reject
              if (isNew) open("decide", { rows: [row] });
            }}
            emptyIcon={AlertTriangle}
            sortKey={sort.key}
            sortDir={sort.dir}
            onSort={(key) => setSort((s) => ({ key, dir: s.key === key && s.dir === "asc" ? "desc" : "asc" }))}
            totalItems={rows.length}
            viewMode={viewMode}
            cardConfig={cardConfig}
          />
        </div>

        <AppListFooter
          shown={rows.length}
          total={rows.length}
          noun={noun}
          centerContent={<ListFooterColorLegend items={isNew ? NEW_LEGEND : SCHEDULE_LEGEND} compact scrollStrip />}
        />
      </div>

      {kind === "schedule" ? <ScheduleDrawer row={openDrawer.row} onClose={close} onSaved={reload} /> : null}
      {kind === "view" ? <ViewDrawer row={openDrawer.row} onClose={close} /> : null}
      {kind === "decide" ? <DecideDrawer rows={openDrawer.rows} rangeBody={rangeBody} onClose={close} onSaved={reload} /> : null}
      {kind === "activity" ? (
        <JobCardActivityDrawer
          card={{ docno: openDrawer.row.docno }}
          load={scheduleService.activity}
          subtitle={`Doc No ${openDrawer.row.docno} · ${openDrawer.row.prime_item_code || openDrawer.row.item_code || ""}`}
          onClose={close}
        />
      ) : null}
      {kind === "complete" ? (
        <DeleteModal item={openDrawer.row} onClose={close} onSuccess={reload} service={completeService}
          entityLabel="Schedule" idKey="docno" titleKey="item_code" moduleSlug={MODULE} tone="complete"
          title="Complete Schedule" confirmButtonLabel="Complete"
          confirmPrompt="Its shortage entries are marked Complete." successMessage="Schedule completed." />
      ) : null}
      {kind === "reset" ? (
        <DeleteModal item={{ id: "reset", name: `${openDrawer.rows.length} cancelled item(s)` }} onClose={close} onSuccess={reload}
          service={resetService} entityLabel="Cancelled item" moduleSlug={MODULE}
          title="Move to New Shortage" confirmButtonLabel="Move to Pending"
          confirmPrompt="The cancelled entries move back to New Shortage (Accept / Reject again)." successMessage="Moved back to New Shortage." />
      ) : null}
      {kind === "delete" ? (
        <DeleteModal item={openDrawer.row} onClose={close} onSuccess={reload} service={scheduleService}
          entityLabel="Schedule" idKey="docno" titleKey="item_code" moduleSlug={MODULE}
          warningMessage="Its shortage entries go back to New Shortage." />
      ) : null}
    </div>
  );
}

function Field({ label, value }) {
  return (
    <div className="bg-slate-50 border border-slate-100 px-3 py-2 min-w-0">
      <div className="text-[9px] text-slate-400 uppercase font-black tracking-wide">{label}</div>
      <div className="text-[12px] text-slate-800 font-bold break-words">{value == null || value === "" ? "—" : value}</div>
    </div>
  );
}

/** IMS form input look (same as IMS Shortage New / Edit). */
const FORM_INPUT = `w-full px-3 py-2.5 text-sm border rounded-lg ${OK_INPUT}`;
const READ_ONLY_INPUT = `${FORM_INPUT} disabled:bg-slate-50 disabled:text-slate-600 disabled:cursor-not-allowed`;

/** New (pending → running) / Edit (running): schedule date + qty + remarks — IMS form drawer layout. */
function ScheduleDrawer({ row, onClose, onSaved }) {
  const isNewSchedule = row.statuscode === SCH_PENDING;
  const [form, setForm] = useState({
    schdate: row.schdate ? String(row.schdate).slice(0, 10) : dayjs().format("YYYY-MM-DD"),
    schqty: row.schqty ?? row.qty ?? "",
    remarks: row.remarks || "",
  });
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async () => {
    if (!form.schdate) return toast.warning("Select the schedule date.");
    if (!(Number(form.schqty) > 0)) return toast.warning("Schedule qty must be greater than 0.");
    setSaving(true);
    try {
      const res = await scheduleService.save({ docno: row.docno, ...form, schqty: Number(form.schqty) });
      toast.success(res?.message || "Schedule saved.");
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err?.message || "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  const footer = (
    <div className="flex flex-wrap sm:flex-nowrap items-center justify-end gap-2 sm:gap-3 w-full">
      <button type="button" onClick={onClose} disabled={saving}
        className="w-full sm:w-auto px-4 sm:px-5 py-2.5 text-sm font-bold text-slate-500 hover:text-slate-800 border border-slate-200 rounded-xl bg-white">
        Cancel
      </button>
      <button type="button" onClick={() => void submit()} disabled={saving} title="Ctrl+S"
        className="w-full sm:w-auto sm:min-w-[140px] px-5 sm:px-6 py-2.5 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-indigo-100 disabled:opacity-50">
        {saving ? <Loader2 size={18} className="animate-spin" /> : <CalendarClock size={18} />} Save
      </button>
    </div>
  );

  return (
    <Drawer
      isOpen
      onClose={onClose}
      onSubmit={() => void submit()}
      title={isNewSchedule ? "New Schedule" : "Edit Schedule"}
      description={isNewSchedule ? "Set the schedule date and qty. Saving moves it to Running Schedule." : "Change the schedule date, qty or remarks."}
      footer={footer}
      maxWidth="max-w-2xl"
    >
      <form className="space-y-5" onSubmit={(e) => e.preventDefault()}>
        <div className="flex items-start gap-2 px-3 py-2.5 bg-indigo-50 border border-indigo-200 rounded-lg">
          <p className="text-[11px] text-indigo-800 font-medium leading-normal">
            Doc No <span className="font-bold">{row.docno}</span> · Accepted qty{" "}
            <span className="font-bold">{Number(row.qty).toLocaleString()}</span>
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <FormLabel required>Prime Item</FormLabel>
            <input readOnly disabled value={row.prime_item_code || "—"} className={READ_ONLY_INPUT} />
          </div>
          <div>
            <FormLabel>Item Description</FormLabel>
            <input readOnly disabled value={row.prime_item_desc || "—"} className={READ_ONLY_INPUT} />
          </div>
        </div>

        <div>
          <FormLabel>Items (Qty)</FormLabel>
          <div className="px-3 py-2 border border-slate-200 rounded-lg bg-slate-50">
            <ItemChips items={row.items} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <FormLabel required>Schedule Date</FormLabel>
            <input type="date" value={form.schdate} onChange={set("schdate")} disabled={saving} className={FORM_INPUT} />
          </div>
          <div>
            <FormLabel required>Schedule Qty</FormLabel>
            <input type="number" min={1} value={form.schqty} onChange={set("schqty")} disabled={saving} className={FORM_INPUT} />
          </div>
        </div>

        <FormTextarea
          label="Remarks"
          labelIcon={<MessageSquareQuote size={12} className="text-indigo-500" />}
          className="[&_textarea]:!text-[11px] [&_textarea]:!min-h-[4.5rem] [&_textarea]:!py-2"
          value={form.remarks}
          onChange={set("remarks")}
          placeholder="Optional — short note if needed..."
          disabled={saving}
          rows={4}
        />

        <div className="h-px bg-slate-100" />
      </form>
    </Drawer>
  );
}

/** Read-only details of the selected schedule. */
function ViewDrawer({ row, onClose }) {
  const fields = [
    ["Doc No", row.docno],
    ["Prime Item", row.prime_item_code],
    ["Description", row.prime_item_desc],
    ["Total Qty", row.qty != null ? Number(row.qty).toLocaleString() : null],
    ["Total Weight (KG)", weightText(row)],
    ["Items (Qty)", itemsText(row)],
    ["Month", formatShortageMonthDate(row.month)],
    ["Status", (SCH_BADGE[row.statuscode] || SCH_BADGE[SCH_PENDING])[0]],
    ["Sch Date", row.schdate ? formatDocDate(row.schdate) : null],
    ["Sch Qty", row.schqty != null ? Number(row.schqty).toLocaleString() : null],
    ["Remarks", row.remarks],
    ["Accepted By", row.usera],
    ["Accepted At", formatDateTime(row.datea)],
    ["Updated By", row.usere],
    ["Updated At", row.datee ? formatDateTime(row.datee) : null],
  ];
  return (
    <Drawer isOpen onClose={onClose} onSubmit={onClose} title="View" description={row.prime_item_desc || row.item_desc || ""} maxWidth="max-w-lg" closeOnOutside>
      <div className="grid grid-cols-2 gap-2">
        {fields.map(([label, value]) => <Field key={label} label={label} value={value} />)}
      </div>
    </Drawer>
  );
}

/** Decision buttons — same look as Maintain Job Card (Accept / Reject). */
const DECIDE = {
  accept: {
    label: "Accept",
    icon: CheckCircle,
    pick: "border-emerald-700 bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-600/40",
    idle: "border-slate-200 bg-white text-slate-500 hover:border-emerald-400 hover:text-emerald-700 hover:bg-emerald-50",
  },
  reject: {
    label: "Reject",
    icon: XCircle,
    pick: "border-rose-700 bg-rose-600 text-white shadow-sm ring-2 ring-rose-600/40",
    idle: "border-slate-200 bg-white text-slate-500 hover:border-rose-400 hover:text-rose-700 hover:bg-rose-50",
  },
};
const BTN_REJECT =
  "shrink-0 min-w-[140px] px-6 py-2.5 text-sm font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-all inline-flex items-center justify-center gap-2 shadow-lg shadow-rose-100 disabled:opacity-50";

/** Items (Qty) chips inside the drawer. */
function ItemChips({ items }) {
  return (
    <span className="flex flex-wrap gap-1">
      {(items || []).map((it) => (
        <span key={it.item_code} className="text-[10px] font-bold uppercase px-1.5 py-0.5 bg-slate-50 text-slate-700 border border-slate-200 whitespace-nowrap">
          {it.item_code} <span className="text-indigo-600 tabular-nums">({Number(it.qty).toLocaleString()})</span>
        </span>
      ))}
    </span>
  );
}

/**
 * Approve on New Shortage (same as Maintain Job Card "Accept / Reject Prime Item"):
 *   Accept → Pending Schedule (one prime item: Total Qty can be changed) · Reject → back to IMS (reason required).
 */
function DecideDrawer({ rows, rangeBody, onClose, onSaved }) {
  const single = rows.length === 1 ? rows[0] : null;
  const [type, setType] = useState("");
  const [qty, setQty] = useState(single ? String(single.qty) : "");
  const [remark, setRemark] = useState("");
  const [saving, setSaving] = useState(false);

  const remarkRequired = type === "reject";
  const qtyInvalid = Boolean(single) && type !== "reject" && !(Number(qty) > 0);
  // Weight follows the qty change: 7,445.93 kg for 1,376,327 → half the qty = half the weight
  let liveWeight = "—";
  if (single && single.total_weight_kg != null && Number(single.qty) > 0) {
    const kg = (Number(single.total_weight_kg) * (Number(qty) || 0)) / Number(single.qty);
    liveWeight = kg.toLocaleString(undefined, { maximumFractionDigits: 2 });
  }

  let saveClass = `${IMS_DRAWER_BTN_APPROVE} opacity-50`;
  if (type === "accept") saveClass = IMS_DRAWER_BTN_APPROVE;
  if (type === "reject") saveClass = BTN_REJECT;

  const submit = async () => {
    if (!type) return toast.warning("Select Accept or Reject.");
    if (remarkRequired && !remark.trim()) return toast.error("Please enter a remark to reject.");
    if (qtyInvalid) return toast.error("Enter a qty greater than 0.");
    setSaving(true);
    try {
      let res;
      if (type === "accept") {
        // One schedule per prime item; qty only when one prime item is selected.
        const groups = rows.map((r) => ({ prime_key: r.prime_key, itemdcodes: r.itemdcodes, qty: single ? Number(qty) : null }));
        res = await scheduleService.accept({ ...rangeBody, groups, remark: remark.trim() });
      } else {
        const itemdcodes = rows.flatMap((r) => r.itemdcodes || []);
        res = await scheduleService.reject({ ...rangeBody, itemdcodes, remark: remark.trim() });
      }
      toast.success(res?.message || "Saved.");
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err?.message || "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  let title = "Accept / Reject Prime Items";
  let description = `${rows.length} selected`;
  if (single) {
    title = "Accept / Reject Prime Item";
    description = `Prime item ${single.prime_item_code}`;
  }

  return (
    <Drawer
      isOpen
      onClose={onClose}
      onSubmit={() => void submit()}
      title={title}
      description={description}
      maxWidth="max-w-2xl"
      footer={
        <div className={IMS_DRAWER_FOOTER_WRAP}>
          <button type="button" onClick={onClose} disabled={saving} className={IMS_DRAWER_BTN_CANCEL}>Cancel</button>
          <button type="button" onClick={() => void submit()} disabled={saving || !type || (remarkRequired && !remark.trim()) || qtyInvalid} title="Ctrl+S" className={saveClass}>
            {saving ? <Loader2 size={18} className="animate-spin" /> : type === "reject" ? <XCircle size={18} /> : <Shield size={18} />}
            {!single && type ? `${DECIDE[type].label} ${rows.length}` : "Save"}
          </button>
        </div>
      }
    >
      <div className="space-y-3 pb-2">
        {single ? (
          <DrawerSection title="Prime Item Details" bar="bg-indigo-500">
            <div className="px-4 py-2.5 grid grid-cols-2 gap-x-4 gap-y-2">
              <DrawerDetailField label="Prime Item" value={<span className="font-bold uppercase text-slate-900">{single.prime_item_code}</span>} />
              <DrawerDetailField label="Description" value={single.prime_item_desc || "—"} />
              <DrawerDetailField
                label="Total Qty"
                value={
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                    disabled={saving || type === "reject"}
                    title="Increase or decrease qty"
                    className={`${OK_INPUT} !w-40 tabular-nums font-bold [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none`}
                  />
                }
              />
              <DrawerDetailField label="Total Weight (KG)" value={<span className="font-bold tabular-nums">{liveWeight}</span>} />
              <DrawerDetailField label="Items (Qty)" value={<ItemChips items={single.items} />} wide />
            </div>
          </DrawerSection>
        ) : (
          <DrawerSection title="Selected Prime Items" bar="bg-indigo-500">
            <div className="px-3 py-2 text-[11px] text-emerald-800 bg-emerald-50 border-b border-emerald-100">
              {rows.length} ready to accept.
            </div>
            <div className="max-h-[220px] overflow-y-auto divide-y divide-slate-100">
              {rows.map((r) => (
                <div key={r.id} className="flex items-start justify-between gap-3 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[12px] font-bold uppercase text-slate-800 truncate">{r.prime_item_code || "—"}</div>
                    <div className="text-[11px] text-slate-500 truncate" title={r.prime_item_desc || ""}>{r.prime_item_desc || "—"}</div>
                    {r.items?.length ? <div className="mt-1"><ItemChips items={r.items} /></div> : null}
                  </div>
                  <div className="shrink-0 text-[11px] font-bold tabular-nums text-slate-700">{Number(r.qty || 0).toLocaleString()}</div>
                </div>
              ))}
            </div>
          </DrawerSection>
        )}

        <div className={single ? "pt-1 space-y-4" : "space-y-3"}>
          <div className="space-y-1.5">
            <FormLabel required>Decision</FormLabel>
            <div className="grid grid-cols-2 gap-2 w-full">
              {Object.entries(DECIDE).map(([key, d]) => {
                const Icon = d.icon;
                const on = type === key;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={saving}
                    onClick={() => setType(on ? "" : key)}
                    aria-pressed={on}
                    className={`w-full min-w-0 h-9 border rounded-none flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase transition-colors disabled:opacity-50 ${on ? d.pick : d.idle}`}
                  >
                    <Icon size={14} className="shrink-0" />
                    {d.label}
                  </button>
                );
              })}
            </div>
          </div>

          <FormTextarea
            label="Remarks"
            labelIcon={<MessageSquareQuote size={12} className="text-indigo-500" />}
            rows={3}
            value={remark}
            onChange={(e) => setRemark(e.target.value)}
            required={remarkRequired}
            placeholder={remarkRequired ? "Reason for rejection" : "Optional notes"}
            disabled={saving}
          />
        </div>
      </div>
    </Drawer>
  );
}
