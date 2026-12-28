"use client";

/** Register — Board: prod_plan_log · Calendar: prod_plan_mp_log. */
import { useCallback, useEffect, useMemo, useRef, useState, startTransition } from "react";
import { Activity, CheckCircle, RefreshCcw } from "lucide-react";
import { toast } from "react-toastify";
import { planService } from "@/apps/production/lib/services/plan";
import { auditHeaders, auditPair } from "@/platform/utils/list/auditListUi";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import { useViewDateFilterDefaults } from "@/ui/common/list/dateFilterDefaults";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import { useListPageExport } from "@/platform/hooks/list/useListPageExport";
import { useListDrawerHotkeys } from "@/platform/hooks/list/useListDrawerHotkeys";
import DataTable from "@/ui/primitives/DataTable";
import ActionButton from "@/ui/primitives/ActionButton";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import { ListPageToolbar, ListPageToolbarLayout, LIST_PAGE_ACTION_CLASS } from "@/ui/common/list/ListPageToolbar";
import { ListPageDeleteButton, ListPageEditButton, LIST_PAGE_OUTLINE_ACTION } from "@/ui/common/list/listPageCrud";
import ImsSegmentedTabs from "@/ui/common/list/ImsSegmentedTabs";
import AppListFooter from "@/ui/common/list/listPageFooter";
import { IMS_TABLE_CELL_TEXT } from "@/ui/common/list/listPageShellClasses";
import { LIST_FILTER_TYPES } from "@/ui/common/filters";
import DeleteModal from "@/ui/common/modals/DeleteModal";
import { formatDateTime } from "@/platform/utils/core/utilHelper";
import { PLANNING_MODULE, minToClockHours } from "@/apps/production/modules/job-card-board/board";
import { FILTER_NONE, checkboxToIds, idsToCheckbox } from "@/apps/production/modules/job-card-board/ProductionFilters";
import { logRowToPendingItem, logRowToUndoItem, undoDeleteModalCopy, PendingDecideDrawer, PendingEditDrawer } from "@/apps/production/modules/job-card-board/ExtendPendingPanel";

/** [] = all; [FILTER_NONE] = none; else selected ids. */
function idsActive(ids) {
  return Array.isArray(ids) && ids.length > 0;
}
function idsNone(ids) {
  return idsActive(ids) && ids.length === 1 && ids[0] === FILTER_NONE;
}

const ACTION_BADGE = {
  start: "bg-emerald-50 text-emerald-700 border-emerald-100",
  hold: "bg-amber-50 text-amber-700 border-amber-100",
  hold_request: "bg-slate-50 text-slate-700 border-slate-200",
  hold_reject: "bg-rose-50 text-rose-700 border-rose-100",
  complete: "bg-slate-50 text-slate-700 border-slate-200",
  complete_request: "bg-amber-50 text-amber-700 border-amber-100",
  complete_reject: "bg-rose-50 text-rose-700 border-rose-100",
  extend: "bg-violet-50 text-violet-700 border-violet-100",
  extend_request: "bg-amber-50 text-amber-700 border-amber-100",
  extend_reject: "bg-rose-50 text-rose-700 border-rose-100",
  status: "bg-blue-50 text-blue-700 border-blue-100",
  reorder: "bg-sky-50 text-sky-700 border-sky-100",
  machine: "bg-indigo-50 text-indigo-700 border-indigo-100",
  mp_dates: "bg-violet-50 text-violet-700 border-violet-100",
  add: "bg-violet-50 text-violet-700 border-violet-100",
  update: "bg-blue-50 text-blue-700 border-blue-100",
  edit: "bg-blue-50 text-blue-700 border-blue-100",
  delete: "bg-rose-50 text-rose-700 border-rose-100",
};

function actionBadgeClass(action) {
  return ACTION_BADGE[String(action || "").toLowerCase()] || "bg-slate-50 text-slate-600 border-slate-100";
}

function fmtJc(no) {
  const s = String(no || "").trim();
  if (!s) return "—";
  return /^JC/i.test(s) ? s : `JC-${s}`;
}

function machineLabel(row) {
  const d = row.details || {};
  if (row.machine_name) return String(row.machine_name).trim();
  if (d.machine) return String(d.machine);
  if (row.maccode != null) return `M${row.maccode}`;
  return null;
}

function processLabel(row) {
  const d = row.details || {};
  return row.process_name || d.process || null;
}

function noteLabel(row) {
  const d = row.details || {};
  return row.note || d.summary || null;
}

/** Ledger display: `90m (1.30h)` — hours clock-style (1.30 = 1h 30m). */
function fmtMinAndHrs(m) {
  if (m == null || m === "") return null;
  const n = Number(m);
  if (!Number.isFinite(n)) return null;
  const mins = Math.round(n * 100) / 100;
  const hrs = minToClockHours(n);
  if (hrs == null) return null;
  return `${mins}m (${hrs}h)`;
}

/** Actual took time from act_start → act_end when both present. */
function tookHrs(d) {
  if (!d?.act_start || !d?.act_end) return null;
  const a = new Date(d.act_start).getTime();
  const b = new Date(d.act_end).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  return fmtMinAndHrs((b - a) / 60000);
}

function estHrsLabel(d) {
  if (d?.est_min != null) return fmtMinAndHrs(d.est_min);
  if (d?.setup_min != null || d?.run_min != null) {
    return fmtMinAndHrs((Number(d.setup_min) || 0) + (Number(d.run_min) || 0));
  }
  return null;
}

/** Outside row fallback — machine · process · stage. */
function planDescription(row) {
  const d = row.details || {};
  const mac = machineLabel(row);
  const process = processLabel(row);
  const stage =
    row.stage_no != null
      ? `Stage ${row.stage_no}`
      : d.stage_no != null
        ? `Stage ${d.stage_no}`
        : null;
  const parts = [mac, process, stage].filter(Boolean);
  return parts.length ? parts.join(" · ") : "—";
}

function isExtendRow(row) {
  const a = String(row.action || "").toLowerCase();
  return a === "extend" || a === "extend_request" || a === "extend_reject" || a === "mp_dates";
}

function isCompleteRow(row) {
  const a = String(row.action || "").toLowerCase();
  const to = String(row.details?.to_status || "").toLowerCase();
  return a === "complete" || (a === "status" && to === "complete");
}

/** Column: how much was extended — +min (hr). */
function extendColValue(row) {
  if (!isExtendRow(row)) return null;
  const h = Number(row.details?.extend_hours);
  if (!Number.isFinite(h)) return null;
  const label = fmtMinAndHrs(h * 60);
  return label ? `+${label}` : null;
}

/** Column: complete took time (actual), else est hours. */
function completeColValue(row) {
  if (!isCompleteRow(row)) return null;
  const d = row.details || {};
  return tookHrs(d) || estHrsLabel(d);
}

/** Reorder / master edits — no session hours expected. */
const NO_SESSION_HOURS = new Set(["reorder", "delete", "add", "update", "edit"]);
/** Start / Hold family — show 0h when ledger min missing (new starts write 0). */
const SESSION_ZERO_OK = new Set(["start", "hold", "hold_request", "hold_reject", "complete_request", "complete_reject", "machine", "status"]);

/**
 * Hours column:
 * Extend → +Xh · Complete → took/est · Start/Hold/etc → session min (0h OK) · Reorder → —
 */
function hoursColValue(row) {
  if (isExtendRow(row)) {
    const v = extendColValue(row);
    return v ? { text: v, kind: "extend" } : null;
  }
  if (isCompleteRow(row)) {
    const v = completeColValue(row);
    return v ? { text: v, kind: "complete" } : null;
  }
  const a = String(row.action || "").toLowerCase();
  if (NO_SESSION_HOURS.has(a)) return null;

  let min = row.details?.est_min ?? row.min;
  if (min == null || min === "") {
    if (!SESSION_ZERO_OK.has(a)) return null;
    min = 0;
  }
  const n = Number(min);
  if (!Number.isFinite(n)) return null;
  const text = fmtMinAndHrs(n);
  return text ? { text, kind: "session" } : null;
}

function mpDocLabel(row) {
  const n = Number(row?.mpdocno ?? row?.details?.mpdocno);
  return Number.isFinite(n) && n > 0 ? String(n) : null;
}

function eventTs(row) {
  return row?.ts || row?.details?.ts || row?.created_at || null;
}

/** Previous status/action before this log row (`oaction`). */
function prevActionLabel(row) {
  const o = row?.oaction || row?.details?.oaction || row?.details?.from_status || null;
  if (!o) return null;
  return actionLabel({ action: o });
}

function seqLabel(row) {
  const n = row?.seq ?? row?.details?.seq;
  if (n == null || n === "") return null;
  return Number.isFinite(Number(n)) ? String(n) : null;
}

function mpNote(row) {
  return row.note || row.emp_code || null;
}

function actionLabel(row) {
  const a = String(row.action || "").toLowerCase();
  const to = String(row.details?.to_status || "").toLowerCase();
  if (a === "start" || (a === "status" && to === "running")) return "Start";
  if (a === "hold" || (a === "status" && to === "hold")) return "Hold";
  if (a === "hold_request") return "Hold Req";
  if (a === "hold_reject") return "Hold Reject";
  if (a === "complete" || (a === "status" && to === "complete")) return "Complete";
  if (a === "complete_request") return "Complete Req";
  if (a === "complete_reject") return "Complete Reject";
  if (a === "extend_request") return "Extend Req";
  if (a === "extend_reject") return "Extend Reject";
  if (a === "extend" || a === "mp_dates") return "Extend";
  if (a === "add") return "Add";
  if (a === "update") return "Edit";
  if (a === "delete") return "Delete";
  if (a === "reorder") return "Reorder";
  if (a === "machine") return "Machine";
  if (row.action_label) return row.action_label;
  return row.action || "—";
}

function badgeActionKey(row) {
  const a = String(row.action || "").toLowerCase();
  const to = String(row.details?.to_status || "").toLowerCase();
  if (a === "start" || (a === "status" && to === "running")) return "start";
  if (a === "hold" || (a === "status" && to === "hold")) return "hold";
  if (a === "complete" || (a === "status" && to === "complete")) return "complete";
  if (a === "extend_request" || a === "extend_reject") return a;
  if (a === "extend" || a === "mp_dates") return "extend";
  if (a === "update") return "edit";
  return a;
}

const ACTION_FILTER_ORDER_BOARD = [
  "start",
  "hold",
  "hold_request",
  "hold_reject",
  "complete",
  "complete_request",
  "complete_reject",
  "extend_request",
  "extend",
  "extend_reject",
  "machine",
  "reorder",
  "delete",
  "add",
  "update",
];
const ACTION_FILTER_ORDER_MP = ["add", "update", "delete"];

function noteText(row, isBoard) {
  if (isBoard) return noteLabel(row) || null;
  return mpNote(row) || noteLabel(row) || null;
}

function withAuditKeys(row) {
  if (!row || typeof row !== "object") return row;
  const d = row.details && typeof row.details === "object" ? row.details : {};
  return {
    ...row,
    created_by_name: row.created_by_name || row.user_name || row.userc || null,
    created_at: row.created_at || row.datec || null,
    approved_by_name: row.approved_by_name || d.approved_by || row.usera || null,
    approved_at: row.approved_at || d.approved_at || row.datea || null,
  };
}

/**
 * @param {{
 *   module?: string,
 *   refreshKey?: number,
 *   visible?: boolean,
 *   isBoard?: boolean,
 *   pageTab?: string,
 *   onPageTabChange?: (id: string) => void,
 *   tabs?: { id: string, label: string, icon?: unknown }[],
 *   processOptions?: { label: string, value: string }[],
 *   machineOptions?: { label: string, value: string }[],
 *   onChanged?: () => void,
 * }} props
 */
export default function PlanHistoryRegister({
  module = PLANNING_MODULE,
  refreshKey = 0,
  visible = true,
  isBoard = true,
  pageTab = "register",
  onPageTabChange,
  tabs = [],
  processOptions = [],
  machineOptions = [],
  onChanged,
}) {
  const canAccess = useCanAccess();
  const viewAccess = useMemo(() => canAccess(module, "view"), [canAccess, module]);
  const dateDefaults = useViewDateFilterDefaults(viewAccess);
  const [viewMode, handleViewMode] = useViewMode();
  const [tempSearch, setTempSearch] = useState("");
  const [fromDate, setFromDate] = useState(() => dateDefaults?.from || "");
  const [toDate, setToDate] = useState(() => dateDefaults?.to || "");
  const [applied, setApplied] = useState(() => ({
    fromDate: dateDefaults?.from || "",
    toDate: dateDefaults?.to || "",
  }));
  const [loading, setLoading] = useState(false);
  const [allRows, setAllRows] = useState([]);
  const [displayLimit, setDisplayLimit] = useState(100);
  const [sortKey, setSortKey] = useState("created_at");
  const [sortDir, setSortDir] = useState("desc");
  const [actionFilter, setActionFilter] = useState("all");
  const [processIds, setProcessIds] = useState([]);
  const [machineIds, setMachineIds] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [decideItem, setDecideItem] = useState(null);
  const [editItem, setEditItem] = useState(null);
  const [deleteItem, setDeleteItem] = useState(null);
  const cacheRef = useRef({ board: null, calendar: null });
  const fetchGen = useRef(0);
  const datesReady = useRef(false);

  const processValue = useMemo(() => idsToCheckbox(processIds, processOptions), [processIds, processOptions]);
  const machineValue = useMemo(() => idsToCheckbox(machineIds, machineOptions), [machineIds, machineOptions]);

  useEffect(() => {
    if (datesReady.current) return;
    const f = dateDefaults?.from || "";
    const t = dateDefaults?.to || "";
    if (!f && !t) return;
    datesReady.current = true;
    setFromDate(f);
    setToDate(t);
    setApplied({ fromDate: f, toDate: t });
  }, [dateDefaults?.from, dateDefaults?.to]);

  const load = useCallback(
    async ({ soft = false } = {}) => {
      const cacheKey = isBoard ? "board" : "calendar";
      const cached = cacheRef.current[cacheKey];
      if (cached && soft) setAllRows(cached);

      const gen = ++fetchGen.current;
      if (!cached?.length) setLoading(true);

      const body = { limit: 300 };
      if (applied.fromDate) body.from_date = applied.fromDate;
      if (applied.toDate) body.to_date = applied.toDate;
      try {
        const res = isBoard ? await planService.log(body) : await planService.mpLog(body);
        if (gen !== fetchGen.current) return;
        const next = (Array.isArray(res?.data) ? res.data : []).map(withAuditKeys);
        cacheRef.current[cacheKey] = next;
        setAllRows(next);
        setDisplayLimit(100);
      } catch {
        if (gen !== fetchGen.current) return;
        if (!cached?.length) setAllRows([]);
      } finally {
        if (gen === fetchGen.current) setLoading(false);
      }
    },
    [applied.fromDate, applied.toDate, isBoard]
  );

  /** Prefetch on mount + whenever dates change; soft-refresh when tab shown / parent refresh. */
  useEffect(() => {
    void load({ soft: true });
  }, [load, visible, refreshKey]);

  useEffect(() => {
    const cached = cacheRef.current[isBoard ? "board" : "calendar"];
    if (cached) setAllRows(cached);
    setActionFilter("all");
    setProcessIds([]);
    setMachineIds([]);
    setSelectedId(null);
  }, [isBoard]);

  const onSearchChange = useCallback((next) => {
    startTransition(() => setTempSearch(String(next ?? "")));
  }, []);

  const actionFilterOptions = useMemo(() => {
    const seen = new Set();
    for (const r of allRows) {
      const k = String(r.action || "").toLowerCase();
      if (k) seen.add(k);
    }
    const preferred = isBoard ? ACTION_FILTER_ORDER_BOARD : ACTION_FILTER_ORDER_MP;
    const ordered = [];
    for (const k of preferred) {
      if (!seen.has(k)) continue;
      ordered.push(k);
      seen.delete(k);
    }
    for (const k of [...seen].sort()) ordered.push(k);
    return [
      { label: "All actions", value: "all" },
      ...ordered.map((k) => ({ label: actionLabel({ action: k }), value: k })),
    ];
  }, [allRows, isBoard]);

  const extraFilters = useMemo(() => {
    const list = [
      {
        label: "Action",
        key: "action",
        value: actionFilter,
        options: actionFilterOptions,
        preserveOrder: true,
        variant: "quick",
      },
    ];
    if (isBoard && processOptions.length) {
      list.push({
        type: LIST_FILTER_TYPES.TRIGGER_SEARCH_MULTI,
        key: "processIncludes",
        label: "Process",
        variant: "quick",
        options: processOptions,
        value: processValue,
        allLabel: "All processes",
        className: "md:min-w-[12rem] md:max-w-[16rem]",
      });
    }
    if (machineOptions.length) {
      list.push({
        type: LIST_FILTER_TYPES.TRIGGER_SEARCH_MULTI,
        key: "machineIncludes",
        label: "Machine",
        variant: "quick",
        options: machineOptions,
        value: machineValue,
        allLabel: "All machines",
        className: "md:min-w-[12rem] md:max-w-[16rem]",
      });
    }
    return list;
  }, [actionFilter, actionFilterOptions, isBoard, processOptions, machineOptions, processValue, machineValue]);

  const filteredRows = useMemo(() => {
    const q = String(tempSearch || "").trim().toLowerCase();
    const act = String(actionFilter || "all").toLowerCase();
    let data = allRows;
    if (act !== "all") {
      data = data.filter((r) => String(r.action || "").toLowerCase() === act);
    }
    if (idsNone(machineIds)) data = [];
    else if (idsActive(machineIds)) {
      const want = new Set(machineIds.map(String));
      data = data.filter((r) => r.maccode != null && want.has(String(r.maccode)));
    }
    if (isBoard && idsNone(processIds)) data = [];
    else if (isBoard && idsActive(processIds)) {
      const want = new Set(processIds.map(String));
      const labels = new Set(
        processOptions.filter((o) => want.has(String(o.value))).map((o) => String(o.label || "").trim().toLowerCase()).filter(Boolean)
      );
      data = data.filter((r) => labels.has(String(processLabel(r) || "").trim().toLowerCase()));
    }
    if (q) {
      data = data.filter((r) => {
        const d = r.details && typeof r.details === "object" ? r.details : {};
        const hay = [
          r.action,
          actionLabel(r),
          r.pjobcardno,
          fmtJc(r.pjobcardno),
          machineLabel(r),
          processLabel(r),
          noteLabel(r),
          r.maccode,
          r.seq,
          r.mpdocno,
          d.seq,
          d.mpdocno,
          r.emp_code,
          isBoard ? planDescription(r) : mpNote(r),
          d.to_status,
          d.from_status,
          r.created_by_name,
          r.approved_by_name,
        ]
          .filter((v) => v != null && v !== "")
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      });
    }
    const dir = sortDir === "asc" ? 1 : -1;
    return [...data].sort((a, b) => {
      const av = a?.[sortKey];
      const bv = b?.[sortKey];
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir;
      return String(av).localeCompare(String(bv)) * dir;
    });
  }, [allRows, tempSearch, actionFilter, sortKey, sortDir, isBoard, machineIds, processIds, processOptions]);

  const items = useMemo(() => filteredRows.slice(0, displayLimit), [filteredRows, displayLimit]);

  useEffect(() => {
    setDisplayLimit(100);
  }, [tempSearch, actionFilter, isBoard, machineIds, processIds]);

  const headers = useMemo(() => {
    /** copyValue = same text as UI (export / Ctrl+C). */
    return [
      ["#", "id", (_v, _row, i) => <span className={IMS_TABLE_CELL_TEXT}>{i + 1}</span>, { fixed: true, width: "50px", align: "center", export: false }],
      [
        "Action",
        "action",
        (_v, row) => (
          <span className={`px-2 py-0.5 border text-[9px] font-black uppercase tracking-widest ${actionBadgeClass(badgeActionKey(row))}`}>
            {actionLabel(row)}
          </span>
        ),
        { width: "120px", align: "center", copyValue: (row) => actionLabel(row) },
      ],
      ...(isBoard
        ? [
            [
              "Prev",
              "oaction",
              (_v, row) => (
                <span className={`${IMS_TABLE_CELL_TEXT} text-slate-500`}>{prevActionLabel(row) || "—"}</span>
              ),
              { width: "100px", copyValue: (row) => prevActionLabel(row) || "—" },
            ],
            [
              "Event Time",
              "ts",
              (_v, row) => (
                <span className={`${IMS_TABLE_CELL_TEXT} tabular-nums text-slate-600`}>
                  {eventTs(row) ? formatDateTime(eventTs(row)) : "—"}
                </span>
              ),
              {
                width: "150px",
                copyValue: (row) => (eventTs(row) ? formatDateTime(eventTs(row)) : "—"),
              },
            ],
            [
              "JC",
              "pjobcardno",
              (v) => <span className={`${IMS_TABLE_CELL_TEXT} font-mono font-bold text-indigo-700`}>{fmtJc(v)}</span>,
              { width: "110px", copyValue: (row) => fmtJc(row.pjobcardno) },
            ],
            [
              "Machine",
              "maccode",
              (_v, row) => <span className={IMS_TABLE_CELL_TEXT}>{machineLabel(row) || "—"}</span>,
              { width: "120px", copyValue: (row) => machineLabel(row) || "—" },
            ],
            [
              "Process",
              "process_name",
              (_v, row) => <span className={IMS_TABLE_CELL_TEXT}>{processLabel(row) || "—"}</span>,
              { width: "140px", copyValue: (row) => processLabel(row) || "—" },
            ],
            [
              "Seq",
              "seq",
              (_v, row) => (
                <span className={`${IMS_TABLE_CELL_TEXT} tabular-nums`}>{seqLabel(row) || "—"}</span>
              ),
              { width: "60px", align: "right", copyValue: (row) => seqLabel(row) || "—" },
            ],
            [
              "MP",
              "mpdocno",
              (_v, row) => (
                <span className={`${IMS_TABLE_CELL_TEXT} font-mono tabular-nums`}>{mpDocLabel(row) || "—"}</span>
              ),
              { width: "70px", align: "right", copyValue: (row) => mpDocLabel(row) || "—" },
            ],
            [
              "Min (Hr)",
              "hours_delta",
              (_v, row) => {
                const v = hoursColValue(row);
                const cls =
                  v?.kind === "extend"
                    ? "text-violet-700"
                    : v?.kind === "complete"
                      ? "text-emerald-700"
                      : v?.kind === "session"
                        ? "text-slate-700"
                        : "text-slate-400";
                return (
                  <span className={`${IMS_TABLE_CELL_TEXT} tabular-nums font-semibold ${cls}`}>
                    {v?.text || "—"}
                  </span>
                );
              },
              {
                width: "120px",
                align: "right",
                copyValue: (row) => hoursColValue(row)?.text || "—",
              },
            ],
            [
              "Note",
              "note",
              (_v, row) => {
                const t = noteText(row, true);
                return (
                  <span className={`${IMS_TABLE_CELL_TEXT} text-slate-700 block whitespace-pre-wrap break-words`}>
                    {t || "—"}
                  </span>
                );
              },
              { width: "320px", copyValue: (row) => noteText(row, true) || "—" },
            ],
          ]
        : [
            [
              "Machine",
              "maccode",
              (_v, row) => <span className={IMS_TABLE_CELL_TEXT}>{machineLabel(row) || (row.maccode != null ? `M${row.maccode}` : "—")}</span>,
              {
                width: "110px",
                copyValue: (row) => machineLabel(row) || (row.maccode != null ? `M${row.maccode}` : "—"),
              },
            ],
            [
              "Note",
              "note",
              (_v, row) => {
                const t = noteText(row, false);
                return (
                  <span className={`${IMS_TABLE_CELL_TEXT} text-slate-700 block whitespace-pre-wrap break-words`}>
                    {t || "—"}
                  </span>
                );
              },
              { width: "360px", copyValue: (row) => noteText(row, false) || "—" },
            ],
          ]),
      ...(isBoard
        ? [...auditPair("Created", "created_by_name", "created_at"), ...auditPair("Approved", "approved_by_name", "approved_at", { hideUnlessNameKey: "approved_by_name" })]
        : auditHeaders(["created"])),
    ];
  }, [isBoard]);

  const title = isBoard ? "plan logs" : "manpower logs";
  const tableLoading = loading && items.length === 0;
  const selectedRecord = useMemo(
    () => (selectedId == null ? null : filteredRows.find((r) => String(r.id) === String(selectedId)) || null),
    [filteredRows, selectedId]
  );
  const pendingItem = useMemo(
    () => (isBoard ? logRowToPendingItem(selectedRecord) : null),
    [isBoard, selectedRecord]
  );
  const undoItem = useMemo(
    () => (isBoard ? logRowToUndoItem(selectedRecord) : null),
    [isBoard, selectedRecord]
  );
  const modalOpen = Boolean(decideItem || editItem || deleteItem);

  /** Clear selection + bump parent refresh (Pending count / board). Avoid double load(). */
  const refreshAfterChange = useCallback(() => {
    cacheRef.current.board = null;
    setSelectedId(null);
    if (onChanged) onChanged();
    else void load();
  }, [load, onChanged]);

  const openApprove = useCallback(() => {
    if (!pendingItem) return toast.info("Select a pending request to Approve.");
    setDecideItem(pendingItem);
  }, [pendingItem]);

  const openEdit = useCallback(() => {
    if (!pendingItem) return toast.info("Select a pending request to Edit.");
    setEditItem(pendingItem);
  }, [pendingItem]);

  const openDelete = useCallback(() => {
    if (!undoItem) {
      return toast.info("Select a Start / Hold / Extend / Complete request log to Delete.");
    }
    setDeleteItem(undoItem);
  }, [undoItem]);

  const deleteModalCopy = useMemo(() => undoDeleteModalCopy(deleteItem, fmtJc), [deleteItem]);

  const { tableHotkeyProps } = useListDrawerHotkeys({
    module,
    modalOpen: !visible || !isBoard || modalOpen,
    selectedId,
    getSelectedRow: () => selectedRecord,
    openApprove: () => {
      if (pendingItem) setDecideItem(pendingItem);
    },
    canApproveSelection: () => Boolean(pendingItem),
    approveBlockedMessage: "Select a pending request to Approve (Ctrl+A).",
    onApproveBlocked: () => toast.info("Select a pending request to Approve (Ctrl+A)."),
  });

  const { exporting, handleExport, exportDisabled } = useListPageExport({
    moduleName: isBoard ? "Plan History Register" : "Manpower History Register",
    rows: filteredRows,
    headers,
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
      {decideItem ? (
        <PendingDecideDrawer
          item={decideItem}
          onClose={() => setDecideItem(null)}
          onSaved={() => {
            setDecideItem(null);
            refreshAfterChange();
          }}
        />
      ) : null}
      {editItem ? (
        <PendingEditDrawer
          item={editItem}
          onClose={() => setEditItem(null)}
          onSaved={() => {
            setEditItem(null);
            refreshAfterChange();
          }}
        />
      ) : null}
      <DeleteModal
        item={
          deleteItem
            ? {
                id: deleteItem.id,
                name: fmtJc(deleteItem.pjobcardno),
              }
            : null
        }
        tone={deleteModalCopy?.tone || "danger"}
        entityLabel={deleteModalCopy?.entityLabel || "log"}
        title={deleteModalCopy?.title || "Delete"}
        confirmPrompt={deleteModalCopy?.confirmPrompt || null}
        warningMessage={deleteModalCopy?.warningMessage || null}
        cancelButtonLabel="No"
        confirmButtonLabel="Yes"
        successMessage={false}
        onClose={() => setDeleteItem(null)}
        onSuccess={() => {
          setDeleteItem(null);
          refreshAfterChange();
        }}
        service={{
          delete: async (id) => {
            const res = await planService.extendDelete(id);
            if (res?.success === false) throw new Error(res?.message || "Delete failed.");
            toast.success(res?.message || "Deleted.");
          },
        }}
      />

      <ListPageToolbar>
        <ListPageToolbarLayout
          tabs={
            tabs.length ? (
              <ImsSegmentedTabs active={pageTab} onChange={onPageTabChange} tabs={tabs} />
            ) : null
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {isBoard ? (
                <>
                  <ListPageEditButton
                    module={module}
                    disabled={!pendingItem}
                    onClick={openEdit}
                    title="Edit pending request"
                    className={`${LIST_PAGE_OUTLINE_ACTION} text-slate-700`}
                  />
                  <ActionButton
                    module={module}
                    action="authorize"
                    variant="outline"
                    label="Approve"
                    icon={CheckCircle}
                    disabled={!pendingItem}
                    onClick={openApprove}
                    title="Approve pending request (Ctrl+A)"
                    className={`${LIST_PAGE_ACTION_CLASS} px-3 sm:px-4 bg-white border-slate-300 text-emerald-600`}
                  />
                  <ListPageDeleteButton
                    module={module}
                    disabled={!undoItem}
                    onClick={openDelete}
                    title="Delete Start / Hold / Extend / Complete request log"
                  />
                </>
              ) : null}
              <button
                type="button"
                onClick={() => void load()}
                disabled={loading}
                className="inline-flex h-9 items-center justify-center gap-2 border border-slate-300 bg-white px-3 text-slate-600 transition-all hover:bg-slate-50 disabled:opacity-60"
                aria-label="Refresh"
              >
                <RefreshCcw size={14} className={`shrink-0 ${loading ? "animate-spin text-indigo-600" : ""}`} />
              </button>
            </div>
          }
          viewToggle={
            <ListPageExportToggle
              viewMode={viewMode}
              setMode={handleViewMode}
              viewToggleClassName="h-8"
              exporting={exporting}
              disabled={loading || exportDisabled}
              onExport={handleExport}
            />
          }
        />
      </ListPageToolbar>

      <ListPageFilterStrip>
        <DateRangeFilter
          fromDate={fromDate}
          toDate={toDate}
          minDate={dateDefaults?.minDate || ""}
          maxDate={dateDefaults?.maxDate || ""}
          searchValue={tempSearch}
          onSearchChange={onSearchChange}
          searchPlaceholder={isBoard ? "Search JC, action, or user…" : "Search machine, operator, or user…"}
          searchLabel="Quick Search"
          searchVariant="quick"
          applyOnSearchEnter={false}
          applyExtrasOnChange
          extraFilters={extraFilters}
          onExtraFilterChange={(key, value) => {
            if (key === "action") setActionFilter(value && value !== "all" ? String(value) : "all");
            else if (key === "processIncludes") setProcessIds(checkboxToIds(value, processOptions));
            else if (key === "machineIncludes") setMachineIds(checkboxToIds(value, machineOptions));
          }}
          onApply={(data) => {
            const f = data?.fromDate ?? fromDate;
            const t = data?.toDate ?? toDate;
            setFromDate(f);
            setToDate(t);
            setApplied({ fromDate: f, toDate: t });
            if (data?.action != null) {
              setActionFilter(data.action && data.action !== "all" ? String(data.action) : "all");
            }
            if (isBoard && data?.processIncludes != null) {
              setProcessIds(checkboxToIds(data.processIncludes, processOptions));
            }
            if (data?.machineIncludes != null) {
              setMachineIds(checkboxToIds(data.machineIncludes, machineOptions));
            }
          }}
          onReset={() => {
            const f = dateDefaults?.from || "";
            const t = dateDefaults?.to || "";
            setTempSearch("");
            setActionFilter("all");
            setProcessIds([]);
            setMachineIds([]);
            setSelectedId(null);
            setFromDate(f);
            setToDate(t);
            setApplied({ fromDate: f, toDate: t });
          }}
        />
      </ListPageFilterStrip>

      <div className="relative z-0 isolate flex h-0 min-h-0 flex-1 flex-col overflow-hidden bg-white">
        <DataTable
          headers={headers}
          data={items}
          loading={tableLoading}
          viewMode={viewMode}
          allowCopy
          showSelection
          idKey="id"
          emptyIcon={Activity}
          selectedId={selectedId}
          onSelect={setSelectedId}
          sortKey={sortKey}
          sortDir={sortDir}
          onSort={(key) => {
            setSortKey(key);
            setSortDir((d) => (sortKey === key && d === "asc" ? "desc" : "asc"));
          }}
          onLoadMore={() => {
            if (!loading && items.length < filteredRows.length) setDisplayLimit((n) => n + 100);
          }}
          hasMore={items.length < filteredRows.length}
          totalItems={filteredRows.length}
          cardConfig={{
            titleKey: isBoard ? "pjobcardno" : "maccode",
            badgeIndices: [1],
            detailIndices: isBoard ? [2, 3, 4, 5, 6] : [2, 3],
            footerKey: "created_at",
            className: "rounded-none border border-slate-200 shadow-none",
          }}
          {...(isBoard ? tableHotkeyProps : {})}
        />
      </div>

      <AppListFooter
        shown={items.length}
        total={filteredRows.length}
        noun={title}
        selected={selectedId}
        selectedRecord={selectedRecord}
        selectionLabel={(r) =>
          isBoard
            ? `Selected: ${fmtJc(r?.pjobcardno)} · ${actionLabel(r)}`
            : `Selected: ${machineLabel(r) || r?.maccode || "—"} · ${actionLabel(r)}`
        }
        onClearSelection={() => setSelectedId(null)}
      />
    </div>
  );
}
