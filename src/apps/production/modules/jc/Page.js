"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSelector } from "react-redux";
import { RefreshCw, ClipboardList, Loader2, Edit3, CheckCircle, CheckCircle2, Shield, XCircle, MessageSquareQuote, History, GitMerge, Trash2, Plus } from "lucide-react";
import { toast } from "react-toastify";

import { jobCardService } from "@/apps/production/lib/services/jobCard";
import { ROUTES } from "@/apps/production/lib/utils/routes";
import { shortageService } from "@/apps/production/lib/services/shortage";
import { ENDPOINTS } from "@/apps/production/lib/config/endpoints";
import { api } from "@/platform/api/apiClient";
import { isProductionSuperAdmin } from "@/apps/production/lib/utils/superAdmin";
import { canForceNewJc } from "@/apps/production/lib/utils/productionSpecialPermissions";
import { IMS_LIST_PAGE_SHELL, IMS_TABLE_CELL_TEXT, IMS_TABLE_CELL_NUMBER } from "@/ui/common/list/listPageShellClasses";
import { FormLabel, OK_INPUT, ERR_INPUT } from "@/ui/common/Constants";
import { ListPageToolbar, ListPageToolbarLayout, LIST_PAGE_ACTION_CLASS } from "@/ui/common/list/ListPageToolbar";
import { ListPageAddButton, ListPageEditButton, ListPageViewButton, ListPageApproveButton, ListPageDeleteButton, LIST_PAGE_OUTLINE_ACTION, LIST_PAGE_DANGER_ACTION } from "@/ui/common/list/listPageCrud";
import ImsSegmentedTabs from "@/ui/common/list/ImsSegmentedTabs";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import AppListFooter, { ListFooterColorLegend } from "@/ui/common/list/listPageFooter";
import { CURRENT_MONTH_LEGEND, PENDING_LEGEND, CANCELLED_LEGEND, isOldMonthRow } from "@/apps/ims/modules/shortage/shortageStatus";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import { useViewDateFilterDefaults } from "@/ui/common/list/dateFilterDefaults";
import ActionButton from "@/ui/primitives/ActionButton";
import DataTable from "@/ui/primitives/DataTable";
import Drawer from "@/ui/primitives/Drawer";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import DeleteModal from "@/ui/common/modals/DeleteModal";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { useListPageExport } from "@/platform/hooks/list/useListPageExport";
import { useListDrawerHotkeys } from "@/platform/hooks/list/useListDrawerHotkeys";
import { formatDocDate } from "@/platform/utils/core/utilHelper";
import { auditHeaders, auditPair } from "@/platform/utils/list/auditListUi";
import { applyClientSearch, sortRowsByKey } from "@/ui/common/list/clientListSearch";
import { selectUser, selectRole } from "@/platform/store/slices/authSlice";
import { DrawerSection, DrawerDetailField, PrimeItemSummary, usePrimeItemList, TOOLING_BADGE, jobCardPlanToolingKey, RM_CODE_COL, RM_DESC_COL, RM_ALL_CODE_COL, RM_ALL_DESC_COL, rmSearchParts, RM_REQUIRED_COL, RM_AVAILABLE_COL } from "@/apps/production/modules/shortage/primeItem";
import { IMS_DRAWER_FOOTER_WRAP, IMS_DRAWER_BTN_CANCEL, IMS_DRAWER_BTN_APPROVE } from "@/apps/ims/lib/helpers/masterListUi";
import RmStoreDrawerFooter from "@/apps/rmstore/lib/helpers/RmStoreDrawerFooter";
import ModuleSopAcknowledgment from "@/ui/common/system/ModuleSopAcknowledgment";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import { formatProductionDuration, displayDurationSeconds, sumShownTimeSeconds, useJobCardProductionEstimate, useMachineLiveLoad } from "@/apps/production/modules/jc/jobCardProductionEstimate";
import JobCardActivityDrawer from "@/apps/production/modules/jc/JobCardActivityDrawer";
import ShortageLogTab from "@/apps/production/modules/jc/ShortageLogTab";
import MergeBreakdown, { MergeSummary } from "@/apps/production/modules/jc/MergeBreakdown";
import { JOB_CARD_DRAWER_MAX_WIDTH, JOB_CARD_PLAN_RM_EMPTY_EDIT, JOB_CARD_PLAN_RM_EMPTY_VIEW, JOB_CARD_PLAN_TH, JOB_CARD_PLAN_TD, jobCardPlanColgroupWidths, jobCardPlanTableMinWidthClass } from "@/apps/production/modules/jc/jobCardUi.config";
import { issueQtyKg, JC_REGISTER_DEFAULT_DAYS, parsePlanQty, SHIFT_HOURS, extraStageNosFromPlan, fillExtraStagesFromPlan, nextStageNo, planStagesWithExtras } from "@/apps/production/modules/jc/jobCard.config";
import { PROCESS_STATUS_VALUES, PROCESS_STATUS_LABELS, PROCESS_STATUS_BADGE, ProcessStatusChips, machineStatusRows, parseProcessPlan, fmtMachineLoadSub, fmtNextAvailableDate } from "@/apps/production/lib/constants/processStatus";
import { fetchMaintainJobcardToolingRequired, toolingBlocksMaintainJobCardSave } from "@/apps/production/lib/helpers/maintainJobCardToolingConfig";
import { issueRmSelectionMode } from "@/apps/rmstore/lib/utils/rmstoreSpecialPermissions";
import { buildRmOptions, fetchRmWireOptions, getRmWireById, getSuperAdminRowRmColor, mapErpRmItems, rmListHasKey, rmOptionKey } from "@/apps/rmstore/lib/utils/issueRmWireSelect";
import { productionErpHelpers } from "@/apps/rmstore/lib/services/production";
/**
 * Production → Maintain Job Card — 2 tabs.
 *   Pending Shortage — Accept → New (rows with JC already created are hidden)
 *   Register         — created job cards → Edit / View / Delete
 */

const MODULE = "production_job_card";
const TABS = [
  { id: "register", label: "Register", icon: CheckCircle2 },
  { id: "pending", label: "Pending Shortage", icon: ClipboardList },
];
/** Register sub-tabs: JC Register (job cards) · Shortage Log (prod_jc accept rows). */
const REGISTER_TABS = [
  { id: "jc", label: "JC Register", icon: CheckCircle2 },
  { id: "log", label: "Shortage Log", icon: History },
];
const btn = LIST_PAGE_ACTION_CLASS;
const NOT_APPROVED_TIP = "This shortage is not accepted yet. Accept it first, then click New.";
/** Footer color legend: New Shortage rows are pending (yellow); Pending Job Card rows are white, rejected red. */
const NEW_LEGEND = [PENDING_LEGEND];
const JC_EXISTS_LEGEND = { label: "JC already exists", barColor: "#4f46e5" };
const SCHEDULE_LEGEND = [PENDING_LEGEND, CURRENT_MONTH_LEGEND, CANCELLED_LEGEND, JC_EXISTS_LEGEND];
const REJECTED_TIP = "This item was cancelled. Use Delete to move it back to New Shortage (Accept / Reject again).";
const JOBWORK_TIP = "This shortage is already accepted. Create the job card from Type → Pending Job Card.";
const EMPTY = { rows: [], headers: [] };
const JOB_CARD_STATUSES = ["Pending", "Planning", "Running", "Hold", "Complete"];
const PAGE_CHUNK = 100;

/** Prime-item POST (Accept / Reject / Merge / Reset). Works on the whole prime item. */
const shortagePost = (url, body) => api(url, { method: "POST", body });
const { PRIME_MERGE_TARGET, PRIME_APPROVE, PRIME_REJECT, PRIME_RESET } = ENDPOINTS.SHORTAGE;

const asRows = (rows) => (Array.isArray(rows) ? rows : rows ? [rows] : []);

const STATUS_BADGE = {
  Pending: "bg-amber-50 text-amber-700 border-amber-100",
  Planning: "bg-sky-50 text-sky-700 border-sky-100",
  Running: "bg-indigo-50 text-indigo-700 border-indigo-100",
  Hold: "bg-rose-50 text-rose-700 border-rose-100",
  Complete: "bg-emerald-50 text-emerald-700 border-emerald-100",
};

/** Plan step machines → "NF-1, NF-2". */
const machinesText = (step) => (step.machines || []).map((m) => m.machine_name).join(", ");
/** Plan step RM → "WIRE A, WIRE B" (priority order). */
const rmText = (step) =>
  (step.rm_items || [])
    .map((r) => r.rm_item_code || (r.rm_item_dcode != null ? `RM ${r.rm_item_dcode}` : null))
    .filter(Boolean)
    .join(", ");

/**
 * View RM label — same wire as Edit:
 * saved plan code → resolve code from prime-process mapping by dcode → first mapped wire.
 */
function viewRmLabel(step, process) {
  const saved = step?.rm_items || [];
  if (saved.length) {
    const codes = saved.map((r) => {
      if (r.rm_item_code) return String(r.rm_item_code).trim();
      const dcode = Number(r.rm_item_dcode ?? r.itemdcode);
      const hit = (process?.rm_items || []).find((p) => Number(p.rm_item_dcode) === dcode);
      return hit?.rm_item_code ? String(hit.rm_item_code).trim() : null;
    }).filter(Boolean);
    if (codes.length) return codes.join(", ");
  }
  // Edit auto-picks first mapped wire when pick empty — View shows the same.
  if (process?.rm_wire && process?.rm_items?.length) {
    const first = process.rm_items[0]?.rm_item_code;
    if (first) return String(first).trim();
  }
  return rmText(step);
}

function processPlanText(plan) {
  if (!Array.isArray(plan) || !plan.length) return "—";
  return plan.map((p) => [p.process_name, machinesText(p), rmText(p)].filter(Boolean).join(" / ")).join(" → ");
}

/** "HN006 (100), HN006TW (50)" */
const itemsText = (items) => (items || []).map((it) => `${it.item_code} (${Number(it.qty).toLocaleString()})`).join(", ");

/** Register — one row per job card (one job card per prime item). */
const REGISTER_HEADERS = [
  ["Job Card No", "job_card_no", (v) => <span className="font-mono text-indigo-600 font-bold text-[11px]">{v}</span>, { width: "120px" }],
  ["Doc Date", "doc_dt", (v, row) => (
    <span className="text-[10px] font-bold text-slate-700 tabular-nums">{formatDocDate(v ?? row?.job_date) || "—"}</span>
  ), { width: "100px", copyValue: (row) => formatDocDate(row.doc_dt ?? row.job_date) || "—" }],
  ["Prime Item", "prime_item_code", (v, row) => <span className="font-bold text-slate-800 uppercase text-[11px]" title={row.prime_item_desc || ""}>{v || "—"}</span>, { width: "130px" }],
  ["Items (Qty)", "items_summary", (_, row) => (
    <div className="flex flex-wrap gap-1 py-0.5">
      {(row.items || []).map((it) => (
        <span key={it.itemdcode} className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-50 text-slate-700 border border-slate-200 whitespace-nowrap">
          {it.item_code} <span className="text-indigo-600 tabular-nums">({Number(it.qty).toLocaleString()})</span>
        </span>
      ))}
    </div>
  ), { width: "300px", sortable: false, copyValue: (row) => itemsText(row.items) }],
  ["Total Qty", "qty", (v) => <span className="font-black text-slate-800 text-[11px] tabular-nums">{Number(v ?? 0).toLocaleString()}</span>, { width: "100px", align: "center" }],
  RM_CODE_COL,
  RM_DESC_COL,
  RM_REQUIRED_COL,
  RM_AVAILABLE_COL,
  RM_ALL_CODE_COL,
  RM_ALL_DESC_COL,
  ["Process Plan", "process_plan", (v) => <span className="text-[10px] text-slate-600 truncate block" title={processPlanText(v)}>{processPlanText(v)}</span>, { width: "260px", sortable: false, copyValue: (row) => processPlanText(row.process_plan) }],
  /** SA only — status chips + BE `machine_load_by_id`. */
  ["Process", "process_chips", (_, row) => {
    const plan = row?.process_plan;
    if (!machineStatusRows(plan).length) return <span className="text-[10px] text-slate-400">—</span>;
    return <ProcessStatusChips list={plan} loadById={row.machine_load_by_id} />;
  }, {
    width: "320px",
    sortable: false,
    saOnly: true,
    copyValue: (row) => {
      const loads = row.machine_load_by_id || {};
      return machineStatusRows(row.process_plan)
        .map((p) => {
          const load = loads[String(p.machineId)] || loads[p.machineId];
          const sub = fmtMachineLoadSub(load);
          const base = `${p.machineName || p.processName}:${p.status}`;
          return sub ? `${base} ${sub}` : base;
        })
        .join(", ") || "—";
    },
  }],
  ["Shortage Approved", "shortage_approved", (v) => (
    <span className={`px-2 py-0.5 text-[9px] font-black uppercase border ${v ? "bg-emerald-50 text-emerald-600 border-emerald-100" : "bg-slate-100 text-slate-500 border-slate-200"}`}>
      {v ? "True" : "False"}
    </span>
  ), { width: "130px", copyValue: (row) => (row.shortage_approved ? "True" : "False") }],
  ["Shortage Remark", "shortage_remark", (v) => <span className="text-[10px] text-slate-600 block whitespace-pre-wrap break-words">{v || "—"}</span>, { width: "220px", sortable: false }],
  ["Tooling Approved", "tooling_approved", (v) => (
    <span className={`px-2 py-0.5 text-[9px] font-black uppercase border ${v === true ? "bg-emerald-50 text-emerald-600 border-emerald-100" : "bg-slate-100 text-slate-500 border-slate-200"}`}>
      {v === true ? "True" : "False"}
    </span>
  ), { width: "130px", copyValue: (row) => (row.tooling_approved === true ? "True" : "False") }],
  ["Tooling Remark", "tooling_remark", (v) => <span className="text-[10px] text-slate-600 block whitespace-pre-wrap break-words">{v || "—"}</span>, { width: "220px", sortable: false }],
  ...auditPair("Tooling", "tooling_by_name", "tooling_at", { hideUnlessNameKey: "tooling_by_name" }),
  ["Status", "status", (v) => <span className={`px-2 py-0.5 text-[9px] font-black uppercase border ${STATUS_BADGE[v] || STATUS_BADGE.Pending}`}>{v || "—"}</span>, { width: "100px" }],
  ["Remarks", "remarks", (v) => <span className="text-[10px] text-slate-600 block whitespace-pre-wrap break-words">{v || "—"}</span>, { width: "240px", sortable: false }],
  ...auditHeaders(["created", "updated"]),
];

const registerHeaders = (isSa) => REGISTER_HEADERS.filter((h) => isSa || !h[3]?.saOnly);

const registerRowClassName = (row) => (row.status === "Pending" ? "[&_td]:bg-amber-50/70" : "");

/** Numbered JC (pjobcardno) — Running / Register Edit. Open draft has docno only. */
function hasJobCardNo(row) {
  return Boolean(String(row?.job_card_no || "").trim());
}

function JobCardCreateWarning({ message }) {
  if (!message) return null;
  return <div className="border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">{message}</div>;
}

/** Pending Job Card: open draft (docno) or numbered JC — Edit / View / Delete / Activity. */
function cardFromShortageRow(row) {
  if (!row?.docno) return null;
  return {
    docno: row.docno,
    job_card_no: row.job_card_no,
    prime_item_code: row.prime_item_code,
    prime_item_dcode: row.prime_key ?? row.id,
    qty: row.total_qty,
  };
}

export default function JobCardPage() {
  const canAccess = useCanAccess();
  const router = useRouter();
  const [tab, setTab] = useState("pending");
  const [opened, setOpened] = useState({ pending: true, register: false });
  const [keys, setKeys] = useState({ shortage: 0, register: 0 });
  const [exportData, setExportData] = useState({ pending: EMPTY, register: EMPTY, running: EMPTY });
  const [shortageView, setShortageView] = useState("new"); // new | jobwork | running (Pending Shortage tab → Type)
  const [registerView, setRegisterView] = useState("jc"); // jc | log (Register tab → View)
  const [shortageSelected, setShortageSelected] = useState(null);
  const [shortageSelectedRows, setShortageSelectedRows] = useState([]);
  const [selectedCard, setSelectedCard] = useState(null);
  const [createItem, setCreateItem] = useState(null);
  const [shortageApproveItem, setShortageApproveItem] = useState(null);
  const [shortageBulkDecide, setShortageBulkDecide] = useState(null); // { items, intent: "approve"|"reject"|null }
  const [resetCancelled, setResetCancelled] = useState(null); // cancelled rows → Pending
  const [drawerCard, setDrawerCard] = useState(null);
  const [deleteCard, setDeleteCard] = useState(null);
  const [activityCard, setActivityCard] = useState(null);
  const [viewMode, handleViewMode] = useViewMode();

  const reloadKey = (id) => setKeys((k) => ({ ...k, [id]: k[id] + 1 }));
  const setPendingExport = useCallback((d) => setExportData((e) => ({ ...e, pending: d })), []);
  const setRegisterData = useCallback((d) => setExportData((e) => ({ ...e, register: d })), []);
  const setRunningData = useCallback((d) => setExportData((e) => ({ ...e, running: d })), []);

  const exportKey = tab === "pending" && shortageView === "running" ? "running" : tab;
  // Export file name = the list on screen
  let exportName = "Pending Job Cards";
  if (shortageView === "new") exportName = "New Shortage";
  if (exportKey === "running") exportName = "Running Job Cards";
  if (exportKey === "register") exportName = registerView === "log" ? "Shortage Log" : "Job Card Register";
  const { exporting, handleExport, exportDisabled } = useListPageExport({
    moduleName: exportName,
    rows: exportData[exportKey].rows,
    headers: exportData[exportKey].headers,
  });

  const changeShortageView = useCallback((v) => {
    setShortageView(v);
    setShortageSelected(null);
    setShortageSelectedRows([]);
    setSelectedCard(null);
  }, []);

  const openCreate = useCallback((row) => {
    if (!row) return toast.info("Select an accepted prime item first.");
    if (row.status !== "accepted") return toast.info(NOT_APPROVED_TIP);
    // Existing draft / JC → open it (Pending Job Cards Delete/Edit use the same card).
    if (row.docno) {
      const card = cardFromShortageRow(row);
      if (!card) return toast.error("Job card link not found. Please refresh the list.");
      if (hasJobCardNo(row)) {
        if (canAccess(MODULE, "edit").allowed || canAccess(MODULE, "authorize").allowed) {
          setDrawerCard({ card, mode: "edit" });
        } else if (canAccess(MODULE, "view").allowed) {
          setDrawerCard({ card, mode: "view" });
        } else {
          toast.info("You do not have permission to view this job card.");
        }
        return;
      }
      if (!canAccess(MODULE, "add").allowed) return toast.info("You do not have permission to create a job card.");
      setDrawerCard({ card, mode: "new" });
      return;
    }
    if (!canAccess(MODULE, "add").allowed) return toast.info("You do not have permission to create a job card.");
    setCreateItem(row);
  }, [canAccess]);

  const pendingShortageRows = useCallback(
    (rows) => asRows(rows).filter((r) => r?.status === "pending" && !r?.job_card_no),
    []
  );
  const openShortageReset = useCallback(
    (rowOrRows) => {
      if (!canAccess(MODULE, "authorize").allowed) return;
      const rejected = asRows(rowOrRows).filter((r) => r?.status === "rejected");
      if (!rejected.length) return toast.info("Select a cancelled item to move back to Pending.");
      setResetCancelled(rejected);
    },
    [canAccess]
  );

  const onShortageSelectionChange = useCallback((payload) => {
    if (payload && typeof payload === "object" && "row" in payload) {
      setShortageSelected(payload.row || null);
      setShortageSelectedRows(Array.isArray(payload.rows) ? payload.rows : payload.row ? [payload.row] : []);
      return;
    }
    setShortageSelected(payload || null);
    setShortageSelectedRows(payload ? [payload] : []);
  }, []);

  /** Shortage authorize — one toolbar Approve opens Accept / Reject (and Merge when single). */
  const openShortageApprove = useCallback(
    (rowOrRows) => {
      if (!canAccess(MODULE, "authorize").allowed) return;
      const pending = pendingShortageRows(rowOrRows);
      if (!pending.length) return toast.info("Select a pending New Shortage item.");
      if (pending.length === 1) {
        setShortageApproveItem(pending[0]);
        return;
      }
      setShortageBulkDecide({ items: pending });
    },
    [canAccess, pendingShortageRows]
  );

  const openCard = useCallback((card, mode) => {
    if (!card?.docno) return toast.info("Select a job card first.");
    let nextMode = mode || "view";
    if (nextMode === "new" && !canAccess(MODULE, "add").allowed) {
      return toast.info("You do not have permission to create a job card.");
    }
    if (nextMode === "edit" && !canAccess(MODULE, "edit").allowed && !canAccess(MODULE, "authorize").allowed) {
      nextMode = "view";
    }
    if (nextMode === "view" && !canAccess(MODULE, "view").allowed) {
      return toast.info("You do not have permission to view this job card.");
    }
    setDrawerCard({ card, mode: nextMode });
  }, [canAccess]);

  const showTab = (id) => {
    setTab(id);
    setOpened((o) => ({ ...o, [id]: true }));
    if (id === "pending") setSelectedCard(null);
    // Don't reload Register on every tab focus — Refresh button / mutations bump keys.register.
    if (id === "register") {
      setShortageSelected(null);
      setShortageSelectedRows([]);
    }
  };

  // Open from Job Card Board: ?docno=1&mode=view|edit  or  ?tab=pending
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const tabParam = q.get("tab");
    const docno = q.get("docno");
    const mode = q.get("mode") || "view";
    if (!tabParam && !docno) return;

    if (tabParam === "pending" || tabParam === "register") {
      showTab(tabParam);
      if (tabParam === "pending") {
        // Default Type = New Shortage when any pending exists (cascade handles empty).
        setShortageView("new");
      }
    } else if (docno) {
      showTab("register");
      openCard({ docno: Number(docno) }, mode);
    }
    router.replace(ROUTES.PRODUCTION_JOB_CARD, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const modalOpen = Boolean(
    createItem || shortageApproveItem || shortageBulkDecide || resetCancelled || drawerCard || deleteCard || activityCard
  );
  const onPending = tab === "pending";
  const onRunning = onPending && shortageView === "running";
  const onNewShortage = onPending && shortageView === "new";
  const onJobwork = onPending && shortageView === "jobwork";
  /** Register + Running Jobcard share the job-card actions (selectedCard). */
  const onRegister = tab === "register" || onRunning;
  const pendingCard = cardFromShortageRow(shortageSelected);
  const registerHasJobCardNo = hasJobCardNo(selectedCard);
  const selectedShortage = shortageSelectedRows.length ? shortageSelectedRows : shortageSelected;
  const shortagePendingSelection = useMemo(() => pendingShortageRows(selectedShortage), [pendingShortageRows, selectedShortage]);
  const shortageRejectedSelection = useMemo(
    () => asRows(selectedShortage).filter((r) => r?.status === "rejected"),
    [selectedShortage]
  );
  // Approve button: needs pending row(s)
  const canShortageApproveSelected = shortagePendingSelection.length > 0;
  // Pending Job Card › Status Cancelled: Delete moves cancelled item(s) back to New Shortage
  const canShortageResetSelected = onJobwork && shortageRejectedSelection.length > 0;

  return (
    <div className={IMS_LIST_PAGE_SHELL}>
      <div className="bg-white border border-slate-300 flex flex-col flex-1 min-h-0 rounded-none shadow-sm overflow-hidden">
        <ListPageToolbar>
          <ListPageToolbarLayout
            tabs={<ImsSegmentedTabs className="mr-2" active={tab} onChange={showTab} tabs={TABS} />}
            subTabs={
              tab === "register" ? (
                <ImsSegmentedTabs
                  className="mr-2"
                  active={registerView}
                  onChange={(id) => {
                    setRegisterView(id);
                    setSelectedCard(null);
                  }}
                  tabs={REGISTER_TABS}
                />
              ) : null
            }
            actions={
              <>
                {onPending && !onRunning ? (
                  <>
                    <ListPageAddButton
                      module={MODULE}
                      disabled={
                        !onJobwork ||
                        shortageSelected?.status !== "accepted" ||
                        hasJobCardNo(shortageSelected)
                      }
                      onClick={() => openCreate(shortageSelected)}
                    />
                    <ListPageEditButton
                      module={MODULE}
                      icon={Edit3}
                      disabled={!pendingCard || !hasJobCardNo(pendingCard)}
                      record={pendingCard}
                      onClick={() => pendingCard && hasJobCardNo(pendingCard) && openCard(pendingCard, "edit")}
                    />
                    <ListPageViewButton
                      module={MODULE}
                      disabled={!pendingCard}
                      record={pendingCard}
                      onClick={() => pendingCard && openCard(pendingCard, "view")}
                    />
                    <ActionButton
                      module={MODULE}
                      action="view"
                      variant="outline"
                      label="Activity Log"
                      icon={History}
                      disabled={!pendingCard}
                      record={pendingCard}
                      onClick={() => {
                        if (!pendingCard) return toast.info("Select a row that has a job card.");
                        setActivityCard(pendingCard);
                      }}
                      className={`${LIST_PAGE_OUTLINE_ACTION} text-slate-600`}
                    />
                    {canShortageResetSelected ? (
                      <ActionButton
                        module={MODULE}
                        action="authorize"
                        variant="danger"
                        label="Delete"
                        icon={Trash2}
                        record={shortageRejectedSelection[0] || shortageSelected}
                        onClick={() => openShortageReset(shortageRejectedSelection)}
                        title="Delete cancelled item → back to New Shortage (Accept / Reject again)"
                        className={LIST_PAGE_DANGER_ACTION}
                      />
                    ) : (
                      <ListPageDeleteButton
                        module={MODULE}
                        disabled={!pendingCard}
                        onClick={() => {
                          if (!pendingCard) {
                            return toast.info("Select an accepted row that already has a job card.");
                          }
                          setDeleteCard(pendingCard);
                        }}
                        title="Delete job card — frees shortage back to Pending Job Card / New Shortage"
                      />
                    )}
                  </>
                ) : null}

                {onRegister ? (
                  <>
                    <ListPageAddButton
                      module={MODULE}
                      disabled={!selectedCard || registerHasJobCardNo}
                      onClick={() => {
                        if (!selectedCard) return toast.info("Select a job card first.");
                        if (registerHasJobCardNo) return toast.info("Job card number is already assigned. Use Edit instead.");
                        openCard(selectedCard, "new");
                      }}
                    />
                    <ListPageEditButton
                      module={MODULE}
                      icon={Edit3}
                      disabled={!selectedCard || !registerHasJobCardNo}
                      record={selectedCard}
                      onClick={() => openCard(selectedCard, "edit")}
                    />
                    <ListPageApproveButton
                      module={MODULE}
                      variant="outline"
                      disabled={!selectedCard}
                      record={selectedCard}
                      onClick={() => {
                        if (!selectedCard) return toast.info("Select a job card first.");
                        openCard(selectedCard, registerHasJobCardNo ? "edit" : "new");
                      }}
                      title="Approve / authorize plan (Ctrl+A)"
                      className={`${LIST_PAGE_OUTLINE_ACTION} text-emerald-600`}
                    />
                    <ListPageDeleteButton
                      module={MODULE}
                      disabled={!selectedCard}
                      onClick={() => {
                        if (!selectedCard) return toast.info("Select a job card first.");
                        setDeleteCard(selectedCard);
                      }}
                    />
                    <ListPageViewButton
                      module={MODULE}
                      disabled={!selectedCard}
                      record={selectedCard}
                      onClick={() => openCard(selectedCard, "view")}
                    />
                    <ActionButton
                      module={MODULE}
                      action="view"
                      variant="outline"
                      label="Activity Log"
                      icon={History}
                      disabled={!selectedCard}
                      record={selectedCard}
                      onClick={() => {
                        if (!selectedCard) return toast.info("Select a job card first.");
                        setActivityCard(selectedCard);
                      }}
                      className={`${LIST_PAGE_OUTLINE_ACTION} text-slate-600`}
                    />
                  </>
                ) : null}

                {/* Approve — opens Accept / Reject drawer (multi-select supported); Ctrl+A */}
                {onPending ? (
                  <ActionButton
                    module={MODULE}
                    action="authorize"
                    variant="outline"
                    label="Approve"
                    icon={CheckCircle}
                    disabled={!onNewShortage || !canShortageApproveSelected}
                    record={shortagePendingSelection[0] || shortageSelected}
                    onClick={() => openShortageApprove(shortagePendingSelection)}
                    title={
                      shortagePendingSelection.length > 1
                        ? `Approve ${shortagePendingSelection.length} selected (Ctrl+A)`
                        : "Approve (Ctrl+A)"
                    }
                    className="rounded-none h-9 bg-white text-[11px] font-bold uppercase px-4 border-slate-300 text-emerald-600 shadow-none shrink-0"
                  />
                ) : null}

                <div className="hidden sm:block w-px h-6 bg-slate-300 mx-0.5 shrink-0" />
                <button
                  type="button"
                  onClick={() => reloadKey(onRegister ? "register" : "shortage")}
                  aria-label="Refresh"
                  className={`${btn} px-3 border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 flex items-center justify-center`}
                >
                  <RefreshCw size={14} />
                </button>
              </>
            }
            viewToggle={<ListPageExportToggle viewMode={viewMode} setMode={handleViewMode} exporting={exporting} disabled={exportDisabled} onExport={handleExport} />}
          />
        </ListPageToolbar>

        {/* Keep ShortageTab mounted on Pending tab so pending count can force New Shortage default. */}
        {onPending ? (
          <div className={onRunning ? "hidden" : "contents"}>
            <ShortageTab
              view={shortageView === "running" ? "jobwork" : shortageView}
              onViewChange={changeShortageView}
              refreshKey={keys.shortage}
              // Pause cascade while Running is shown — remapped view stays "jobwork" and would re-toast.
              active={!modalOpen && !onRunning}
              viewMode={viewMode}
              onDataChange={onRunning ? undefined : setPendingExport}
              onSelectionChange={onShortageSelectionChange}
              onOpenCreate={openCreate}
              onOpenShortageApprove={openShortageApprove}
              onOpenShortageReset={openShortageReset}
              onDeleteJobCard={setDeleteCard}
            />
          </div>
        ) : null}
        {onRunning ? (
          <RegisterTab
            refreshKey={keys.register}
            active={!modalOpen}
            viewMode={viewMode}
            onDataChange={setRunningData}
            selectedCard={selectedCard}
            onSelectCard={setSelectedCard}
            onOpenCard={openCard}
            onDeleteCard={setDeleteCard}
            statusOnly="open"
            typeView={shortageView}
            onViewChange={changeShortageView}
          />
        ) : null}

        {opened.register ? (
          <div className={tab === "register" ? "contents" : "hidden"}>
            {registerView === "log" ? (
              <ShortageLogTab
                refreshKey={keys.register}
                viewMode={viewMode}
                onDataChange={setRegisterData}
                onSelectCard={setSelectedCard}
              />
            ) : (
              <RegisterTab
                refreshKey={keys.register}
                active={tab === "register" && !modalOpen}
                visible={tab === "register"}
                viewMode={viewMode}
                onDataChange={setRegisterData}
                selectedCard={selectedCard}
                onSelectCard={setSelectedCard}
                onOpenCard={openCard}
                onDeleteCard={setDeleteCard}
              />
            )}
          </div>
        ) : null}
      </div>

      {createItem ? (
        <CreateDrawer
          item={createItem}
          onClose={() => setCreateItem(null)}
          onSaved={() => {
            setCreateItem(null);
            reloadKey("shortage");
            reloadKey("register");
          }}
        />
      ) : null}

      {shortageApproveItem ? (
        <ShortageApproveDrawer
          item={shortageApproveItem}
          onClose={() => setShortageApproveItem(null)}
          onSaved={() => {
            setShortageApproveItem(null);
            setShortageSelected(null);
            setShortageSelectedRows([]);
            reloadKey("shortage");
            reloadKey("register"); // Merge changes an existing job card's qty
          }}
        />
      ) : null}

      {shortageBulkDecide?.items?.length ? (
        <BulkShortageDecideDrawer
          items={shortageBulkDecide.items}
          onClose={() => setShortageBulkDecide(null)}
          onSaved={() => {
            setShortageBulkDecide(null);
            setShortageSelected(null);
            setShortageSelectedRows([]);
            reloadKey("shortage");
            reloadKey("register");
          }}
        />
      ) : null}

      {activityCard ? (
        <JobCardActivityDrawer card={activityCard} onClose={() => setActivityCard(null)} />
      ) : null}

      {drawerCard ? (
        <JobCardDrawer
          card={drawerCard.card}
          mode={drawerCard.mode}
          onClose={() => setDrawerCard(null)}
          onSaved={() => {
            setDrawerCard(null);
            setSelectedCard(null);
            setShortageSelected(null);
            reloadKey("register");
            reloadKey("shortage");
          }}
        />
      ) : null}

      {deleteCard ? (
        <DeleteModal
          item={deleteCard}
          onClose={() => setDeleteCard(null)}
          onSuccess={() => {
            setDeleteCard(null);
            setSelectedCard(null);
            setShortageSelected(null);
            reloadKey("register");
            reloadKey("shortage");
          }}
          service={jobCardService}
          entityLabel="Job card"
          idKey="docno"
          titleKey="job_card_no"
          moduleSlug={MODULE}
          warningMessage="Deleting frees the linked shortage entries so they can be used on a new job card."
        />
      ) : null}

      {resetCancelled?.length ? (
        <DeleteModal
          item={resetCancelled[0]}
          onClose={() => setResetCancelled(null)}
          onSuccess={() => {
            setResetCancelled(null);
            setShortageSelected(null);
            setShortageSelectedRows([]);
            reloadKey("shortage");
          }}
          service={{
            delete: async () => {
              const res = await shortagePost(PRIME_RESET, {
                prime_items: resetCancelled.map((r) => r.prime_key).filter(Boolean),
              });
              if (res?.success === false) throw new Error(res?.message || "Reset failed.");
            },
          }}
          entityLabel="Cancelled shortage"
          idKey="prime_key"
          titleKey="prime_item_code"
          tone="pending"
          title="Move to Pending"
          confirmButtonLabel="Move to Pending"
          confirmPrompt={
            <>
              Move <span className="font-semibold text-slate-800">&quot;{resetCancelled[0]?.prime_item_code}&quot;</span> back
              to Pending?
            </>
          }
          successMessage="Moved to Pending — Accept or Reject again."
          warningMessage="Puts the item back to Pending so you can Accept or Reject again."
        />
      ) : null}
    </div>
  );
}

/* ───────────── Shortage tab (create source) ───────────── */

/**
 * Type filter is **frontend-only** (no API status/type params).
 *   New Shortage       — IMS-approved lines not accepted yet (pending)
 *   Pending Job Card   — accepted shortage, no JC no yet
 *   Running Job Card   — every job card except Complete
 * Default Type cascade (ignore search text):
 *   New Shortage (pending) → if empty → Pending Job Card → if empty → Running Job Card.
 */
const SHORTAGE_VIEW_OPTIONS = [
  { label: "New Shortage", value: "new" },
  { label: "Pending Job Card", value: "jobwork" },
  { label: "Running Job Card", value: "running" },
];
/**
 * New Shortage + Pending Job Card: every pending entry, no date filter (the server sends all months).
 * Accept / Reject / Merge use the whole prime item (all its pending lines).
 * Filter strip order: Type · Status (Pending Job Card).
 */
const SHORTAGE_FILTER_KEYS_BEFORE_DATE = ["view", "decision"];

/** Row tint (same as Shortage Prime Item): pending yellow · rejected (Cancelled) red · accepted plain. */
const SHORTAGE_ROW_TONE = {
  pending: "[&_td]:bg-amber-50/70",
  rejected: "[&_td]:bg-rose-50/30",
  jcExists: "[&_td]:bg-indigo-50 [&_td:first-child]:shadow-[inset_3px_0_0_0_#4f46e5]",
};
/** Pending Job Card › Status (default Accepted). New Shortage has no Status filter. */
const PENDING_STATUS_OPTIONS = [
  { label: "Accepted", value: "accepted" },
  { label: "Cancelled", value: "rejected" },
  { label: "All Status", value: "all" },
];
/** Fixed small width for a filter box (same as IMS Shortage) — no extra empty space. */
const compact = (width) => ({ className: `${width} md:shrink-0 md:grow-0 md:min-w-0` });

const shortageTypeFilter = (value) => ({
  label: "Type",
  key: "view",
  value,
  options: SHORTAGE_VIEW_OPTIONS,
  preserveOrder: true,
  variant: "quick", // FE-only Type switch — same indigo box as Search
  ...compact("md:w-[9.5rem]"),
});

/** Pending Job Card › Status filter (Accepted / Cancelled / All Status). */
const pendingStatusFilter = (value) => ({
  label: "Status",
  key: "decision",
  value,
  options: PENDING_STATUS_OPTIONS,
  preserveOrder: true,
  variant: "quick",
  ...compact("md:w-[7rem]"),
});

/** Row tint: open entries from earlier months use the same yellow as Pending in IMS Shortage. */
function shortageRowTone(row) {
  if (row.status === "rejected") return SHORTAGE_ROW_TONE.rejected;
  if (row.jc_exists) return SHORTAGE_ROW_TONE.jcExists;
  if (isOldMonthRow(row)) return SHORTAGE_ROW_TONE.pending;
  return SHORTAGE_ROW_TONE[row.status] || "";
}


/** New Shortage: IMS-approved lines of every month (no date filter). */
const loadNewShortage = () => shortageService.getPrimeItems({ statuses: ["pending"], wire_list: false });

/** Pending Job Card: accepted rows + cancelled (rejected) prime items, every month; the Status filter picks which to show. */
async function loadPendingJobCard() {
  const [pending, rejected] = await Promise.all([
    jobCardService.getPendingShortage({}),
    shortageService.getPrimeItems({ statuses: ["rejected"], wire_list: false, pending_job_card: true }),
  ]);
  if (pending?.success === false) return pending;
  if (rejected?.success === false) return rejected;
  const accepted = (pending?.data || []).filter((row) => row.status === "accepted");
  return { success: true, data: [...accepted, ...(rejected?.data || [])] };
}

function ShortageTab({
  view,
  onViewChange,
  refreshKey,
  active,
  viewMode,
  onDataChange,
  onSelectionChange,
  onOpenCreate,
  onOpenShortageApprove,
  onOpenShortageReset,
  onDeleteJobCard,
}) {
  const canAccess = useCanAccess();
  const isNew = view === "new";
  const [decision, setDecision] = useState("accepted"); // Pending Job Card › Status: accepted | rejected (Cancelled) | all
  /** Last auto Type jump: "" | "jobwork" | "running" — avoids repeat toasts / loops. */
  const autoCascadeRef = useRef("");

  // Prefetch both lists so Type switches instantly on the frontend.
  // New Shortage: pending · no RM wire / Tooling cols (Status last).
  const newList = usePrimeItemList({
    load: loadNewShortage,
    refreshKey,
    status: "pending", // New Shortage lists pending only — accepted ones are on Pending Job Card
    showRemark: false,
    showRm: false,
    showTooling: false,
    pendingTip: NOT_APPROVED_TIP,
    jobCard: true,
    hideNumberedJobCards: false,
    defaultSort: { sortKey: "latest_id", sortDir: "desc" },
    multiSelect: true,
    onDataChange: isNew ? onDataChange : undefined,
  });
  const jobList = usePrimeItemList({
    load: loadPendingJobCard,
    refreshKey,
    status: decision, // accepted | rejected | all
    showRemark: false,
    showRm: true,
    showTooling: true,
    pendingTip: NOT_APPROVED_TIP,
    jobCard: true,
    hideNumberedJobCards: true,
    defaultSort: { sortKey: "docno", sortDir: "desc" }, // latest accept first
    multiSelect: false, // Pending Job Card — one row at a time
    onDataChange: !isNew ? onDataChange : undefined,
  });
  const list = isNew ? newList : jobList;
  const { selectedRow, selectedRows } = list;

  const pendingNewCount = useMemo(
    () => (newList.rows || []).filter((r) => r?.status === "pending").length,
    [newList.rows]
  );
  const jobworkCount = useMemo(
    () =>
      (jobList.rows || []).filter(
        (r) =>
          r?.status === "accepted" && !String(r?.job_card_no || r?.pjobcardno || "").trim()
      ).length,
    [jobList.rows]
  );

  // Re-entering from Running (active false→true) — allow a fresh cascade from the chosen Type.
  const wasCascadeActive = useRef(false);
  useEffect(() => {
    if (active && !wasCascadeActive.current) autoCascadeRef.current = "";
    wasCascadeActive.current = active;
  }, [active]);

  // Default cascade only — never clobber a manual Type choice.
  useEffect(() => {
    if (!active) return;
    if (newList.loading || newList.error) return;

    // Any pending → keep/return to New Shortage only when we auto-left an empty New list.
    if (pendingNewCount > 0) {
      const autoLeftNew =
        autoCascadeRef.current === "jobwork" || autoCascadeRef.current === "running";
      autoCascadeRef.current = "";
      if (autoLeftNew && view !== "new") {
        onViewChange("new");
      }
      return;
    }

    // Empty New Shortage → Job Work.
    if (view === "new") {
      if (autoCascadeRef.current === "jobwork" || autoCascadeRef.current === "running") return;
      autoCascadeRef.current = "jobwork";
      toast.info("No new shortage — showing Pending Job Card.");
      onViewChange("jobwork");
      return;
    }

    // Empty Job Work → Running (only on Status Accepted — a picked Status stays put).
    if (view === "jobwork") {
      if (decision !== "accepted") return;
      if (jobList.loading || jobList.error) return;
      if (jobworkCount > 0) return;
      if (autoCascadeRef.current === "running") return;
      autoCascadeRef.current = "running";
      toast.info("No pending job card — showing Running Job Card.");
      onViewChange("running");
    }
  }, [
    active,
    view,
    newList.loading,
    newList.error,
    pendingNewCount,
    jobList.loading,
    jobList.error,
    jobworkCount,
    decision,
    onViewChange,
  ]);

  useEffect(() => {
    onSelectionChange({ row: selectedRow, rows: selectedRows });
  }, [selectedRow, selectedRows, onSelectionChange]);

  const pendingSelected = useMemo(
    () => (selectedRows || []).filter((r) => r?.status === "pending" && !r?.job_card_no),
    [selectedRows]
  );
  const rejectedSelected = useMemo(() => (selectedRows || []).filter((r) => r?.status === "rejected"), [selectedRows]);
  const canAuth = () => canAccess(MODULE, "authorize").allowed;

  const { tableHotkeyProps } = useListDrawerHotkeys({
    module: MODULE,
    modalOpen: !active,
    selectedId: list.selected,
    getSelectedRow: () => selectedRow,
    openAdd: () => onOpenCreate(selectedRow),
    canOpenNew: () => !isNew && selectedRow?.status === "accepted" && !hasJobCardNo(selectedRow),
    newBlockedMessage: isNew ? JOBWORK_TIP : NOT_APPROVED_TIP,
    openEdit: (row) => {
      const c = cardFromShortageRow(row);
      if (c) onOpenCreate(row);
    },
    canEditSelection: () => !isNew && Boolean(cardFromShortageRow(selectedRow)),
    openApprove: isNew ? () => onOpenShortageApprove(pendingSelected.length ? pendingSelected : selectedRow) : null,
    getAuthorizeAccess: () => canAccess(MODULE, "authorize"),
    canApproveSelection: () => Boolean(isNew && pendingSelected.length),
    approveBlockedMessage: "Select pending New Shortage item(s) to approve (Ctrl+A).",
    onApproveBlocked: () => toast.info("Select pending New Shortage item(s) to approve (Ctrl+A)."),
    // Delete: rejected row → back to New Shortage · otherwise delete its job card
    openDelete: (row) => {
      if (rejectedSelected.length) return onOpenShortageReset(rejectedSelected);
      const c = cardFromShortageRow(row);
      if (c) onDeleteJobCard?.(c);
      else toast.info("Select a row that already has a job card.");
    },
    canDeleteSelection: () => {
      if (rejectedSelected.length) return canAuth();
      return Boolean(cardFromShortageRow(selectedRow));
    },
    deleteBlockedMessage: "Select a rejected row, or a Pending Job Card row that already has a job card.",
  });

  /** Both lists back to the top, nothing selected. */
  const resetLists = () => {
    newList.resetView();
    jobList.resetView();
    newList.clearSelection?.();
    jobList.clearSelection?.();
  };

  const applyShortageFilters = (data = {}) => {
    // Manual Type — allow cascade again only after a fresh empty New check.
    autoCascadeRef.current = "";
    // Type picked: "new" | "jobwork" | "running" (anything else keeps the current Type)
    if (SHORTAGE_VIEW_OPTIONS.some((o) => o.value === data.view) && data.view !== view) onViewChange(data.view);
    // Status (Pending Job Card only): accepted | rejected (Cancelled) | all
    if (PENDING_STATUS_OPTIONS.some((o) => o.value === data.decision)) setDecision(data.decision);
    resetLists();
  };

  const handleReset = () => {
    autoCascadeRef.current = "";
    newList.setSearch("");
    jobList.setSearch("");
    setDecision("accepted");
    resetLists();
    onViewChange("new");
  };

  let emptyMessage = isNew ? "No new shortage" : "No pending job card";
  let emptySubMessage = isNew
    ? "No shortage matches the selected filters."
    : "Accepted shortages appear here. Items that already have a job card are under Running Job Card or Register.";
  if (list.error) {
    emptyMessage = "Could not load the shortage list";
    emptySubMessage = `${list.error}. Click Refresh to try again.`;
  }

  return (
    <>
      <ListPageFilterStrip>
        <DateRangeFilter
          key={view}
          showDate={false} // no date filter: every pending entry
          extraFiltersBeforeDate={SHORTAGE_FILTER_KEYS_BEFORE_DATE}
          showSearchButton={false}
          applyExtrasOnChange
          extraFilters={view === "jobwork" ? [shortageTypeFilter(view), pendingStatusFilter(decision)] : [shortageTypeFilter(view)]}
          applyOnSearchEnter={false}
          searchVariant="quick"
          onApply={applyShortageFilters}
          onReset={handleReset}
          searchValue={list.search}
          onSearchChange={list.setSearch}
          searchFieldClassName="md:w-[13rem]"
          searchPlaceholder="Search prime item, item code, RM..."
          searchLabel="Search Shortage"
        />
      </ListPageFilterStrip>

      <div className="flex-1 min-h-0 h-0 relative bg-white flex flex-col overflow-hidden isolate z-0">
        <DataTable
          {...list.tableProps}
          viewMode={viewMode}
          {...tableHotkeyProps}
          onRowDoubleClick={(row) => {
            list.setSelected(row.id);
            if (row.status === "rejected") {
              toast.info(REJECTED_TIP);
            } else if (row.status === "pending") {
              if (canAccess(MODULE, "authorize").allowed) onOpenShortageApprove(row);
              else toast.info(NOT_APPROVED_TIP);
            } else if (isNew) {
              toast.info(JOBWORK_TIP);
            } else {
              onOpenCreate(row);
            }
          }}
          getRowClassName={shortageRowTone}
          emptyIcon={ClipboardList}
          emptyMessage={emptyMessage}
          emptySubMessage={emptySubMessage}
        />
      </div>

      <AppListFooter
        {...list.footerProps}
        centerContent={<ListFooterColorLegend items={isNew ? NEW_LEGEND : SCHEDULE_LEGEND} compact scrollStrip />}
      />
    </>
  );
}

/** New Shortage decisions — `call(item, remark, target, planqty, forceNew)`; add a decision = add one entry. */
const SHORTAGE_DECIDE = {
  approve: {
    label: "Accept",
    forceLabel: "Create Separate",
    icon: CheckCircle,
    // Selected = solid fill; idle = muted so pick/unpick is obvious.
    pick: "border-emerald-700 bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-600/40",
    idle: "border-slate-200 bg-white text-slate-500 hover:border-emerald-400 hover:text-emerald-700 hover:bg-emerald-50",
    // force_new when Create Separate while same item already has an open JC (SA / special only).
    call: (item, remark, _target, planqty, forceNew) =>
      shortagePost(PRIME_APPROVE, { prime_items: [item.prime_key], remark, planqty, force_new: Boolean(forceNew) }),
  },
  merge: {
    label: "Merge",
    icon: GitMerge,
    pick: "border-indigo-700 bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-600/40",
    idle: "border-slate-200 bg-white text-slate-500 hover:border-indigo-400 hover:text-indigo-700 hover:bg-indigo-50",
    call: (item, remark, target, planqty) =>
      shortagePost(PRIME_APPROVE, { prime_items: [item.prime_key], remark, planqty, merge_docno: target.docno }),
  },
  reject: {
    label: "Reject",
    icon: XCircle,
    pick: "border-rose-700 bg-rose-600 text-white shadow-sm ring-2 ring-rose-600/40",
    idle: "border-slate-200 bg-white text-slate-500 hover:border-rose-400 hover:text-rose-700 hover:bg-rose-50",
    call: (item, remark) => shortagePost(PRIME_REJECT, { prime_items: [item.prime_key], remark }),
  },
};
const BTN_REJECT =
  "shrink-0 min-w-[140px] px-6 py-2.5 text-sm font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-all inline-flex items-center justify-center gap-2 shadow-lg shadow-rose-100 disabled:opacity-50";

const GATE_BADGE = {
  merge: { text: "MERGE", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  open: { text: "OPEN JC", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  process: { text: "NO PROCESS", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  stale: { text: "REFRESH", cls: "bg-slate-100 text-slate-600 border-slate-200" },
  error: { text: "CHECK", cls: "bg-rose-50 text-rose-700 border-rose-200" },
};

const jcLabel = (row, prefix) => `${prefix} ${row?.pjobcardno || `#${row?.docno}`}${row?.status ? ` (${row.status})` : ""}`;

/** Map merge-target API → gate { kind, label } for one prime. */
async function loadBulkGate(primeKey) {
  try {
    const res = await shortagePost(PRIME_MERGE_TARGET, { prime_key: primeKey });
    const data = res?.data;
    const shaped = data && typeof data === "object" && ("merge" in data || "open_jc" in data);
    const merge = shaped ? data.merge : data;
    const openJc = shaped ? data.open_jc : null;
    const pendingCount = Number(data?.pending_count);
    if (Number.isFinite(pendingCount) && pendingCount <= 0) {
      return { kind: "stale", label: "Already processed — refresh" };
    }
    if (data?.prime_process_error) return { kind: "process", label: data.prime_process_error };
    if (merge) return { kind: "merge", label: jcLabel(merge, "Merge") };
    if (openJc) return { kind: "open", label: jcLabel(openJc, "Open JC") };
    return { kind: "ok", label: "Ready" };
  } catch (err) {
    return { kind: "error", label: err?.message || "Check failed" };
  }
}

function BulkGateBadge({ gate }) {
  const meta = GATE_BADGE[gate?.kind];
  if (!meta) return null;
  return (
    <span className={`shrink-0 px-1.5 py-0.5 text-[9px] font-black uppercase border ${meta.cls}`} title={gate.label}>
      {meta.text}
    </span>
  );
}

/**
 * Bulk Accept / Reject — Merge / Open JC labelled; Accept skips them (one-by-one).
 * Reject needs remark; Accept does not.
 */
function BulkShortageDecideDrawer({ items, onClose, onSaved }) {
  const list = useMemo(() => {
    const seen = new Set();
    return (Array.isArray(items) ? items : []).filter((r) => {
      const key = String(r?.prime_key || "");
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [items]);
  const keys = useMemo(() => list.map((r) => r.prime_key).filter(Boolean), [list]);
  const clashCodes = useMemo(() => {
    const counts = {};
    for (const r of list) {
      const c = String(r.prime_item_code || "").toUpperCase();
      if (c) counts[c] = (counts[c] || 0) + 1;
    }
    return new Set(Object.keys(counts).filter((c) => counts[c] > 1));
  }, [list]);

  const [type, setType] = useState(null);
  const [remark, setRemark] = useState("");
  const [saving, setSaving] = useState(false);
  const [gateLoading, setGateLoading] = useState(true);
  const [gateByKey, setGateByKey] = useState({});
  const saveLock = useRef(false);

  useEffect(() => {
    let live = true;
    setGateLoading(true);
    setGateByKey({});
    (async () => {
      const next = {};
      for (let i = 0; i < keys.length; i += 8) {
        if (!live) return;
        const chunk = await Promise.all(
          keys.slice(i, i + 8).map(async (k) => [k, await loadBulkGate(k)])
        );
        for (const [k, gate] of chunk) next[k] = gate;
        if (live) setGateByKey({ ...next });
      }
      if (live) setGateLoading(false);
    })();
    return () => {
      live = false;
    };
  }, [keys]);

  const acceptKeys = useMemo(() => keys.filter((k) => gateByKey[k]?.kind === "ok"), [keys, gateByKey]);
  const skippedRows = useMemo(
    () => list.filter((r) => gateByKey[r.prime_key]?.kind && gateByKey[r.prime_key].kind !== "ok"),
    [list, gateByKey]
  );
  const skipSummary = useMemo(() => {
    let merge = 0;
    let other = 0;
    for (const r of skippedRows) {
      if (gateByKey[r.prime_key]?.kind === "merge") merge += 1;
      else other += 1;
    }
    return { merge, other };
  }, [skippedRows, gateByKey]);

  if (!list.length) return null;

  const close = () => !saving && onClose();
  const remarkRequired = type === "reject";
  const remarkMissing = remarkRequired && !remark.trim();
  const saveClass = type === "reject" ? BTN_REJECT : type ? IMS_DRAWER_BTN_APPROVE : `${IMS_DRAWER_BTN_APPROVE} opacity-50`;
  const acceptBlocked = type === "approve" && (gateLoading || !acceptKeys.length);
  const saveLabel =
    type === "reject"
      ? `Reject ${keys.length}`
      : type === "approve"
        ? skippedRows.length
          ? `Accept ${acceptKeys.length} (skip ${skippedRows.length})`
          : `Accept ${acceptKeys.length}`
        : "Save";

  const submit = async () => {
    if (saving || saveLock.current) return;
    if (!type) return toast.error("Select Accept or Reject.");
    if (remarkMissing) return toast.error("Remark is required to reject.");
    const submitKeys = type === "approve" ? acceptKeys : keys;
    if (!submitKeys.length) {
      return toast.error(
        type === "approve" ? "No items ready for bulk Accept. Handle Merge / Open JC / missing Prime Process one at a time." : "No items selected."
      );
    }
    saveLock.current = true;
    setSaving(true);
    try {
      const note = remark.trim() || undefined;
      const res =
        type === "approve"
          ? await shortagePost(PRIME_APPROVE, { prime_items: submitKeys, remark: note })
          : await shortagePost(PRIME_REJECT, { prime_items: submitKeys, remark: note });
      if (res?.success === false) throw new Error(res?.message);
      if (type === "reject") {
        toast.success(`Rejected ${submitKeys.length}.`);
      } else if (!skippedRows.length) {
        toast.success(`Accepted ${submitKeys.length}.`);
      } else {
        const codes = skippedRows
          .map((r) => r.prime_item_code || r.prime_key || "—")
          .slice(0, 8)
          .join(", ");
        const more = skippedRows.length > 8 ? ` +${skippedRows.length - 8}` : "";
        toast.warning(`Accepted ${submitKeys.length} of ${keys.length}. Skipped: ${codes}${more}.`);
      }
      onSaved();
    } catch (err) {
      const msg = String(err?.message || "Action failed.");
      toast.error(/no pending shortage/i.test(msg) ? `${msg} Refresh and try again.` : msg);
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  };

  return (
    <Drawer
      isOpen
      onClose={close}
      onSubmit={() => void submit()}
      title="Accept / Reject Prime Items"
      description={`${list.length} selected · Accept skips Merge / Open JC`}
      maxWidth="max-w-2xl"
      footer={
        <div className={IMS_DRAWER_FOOTER_WRAP}>
          <button type="button" onClick={close} disabled={saving} className={IMS_DRAWER_BTN_CANCEL}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={saving || !type || remarkMissing || acceptBlocked}
            title="Ctrl+S"
            className={saveClass}
          >
            {saving || (type === "approve" && gateLoading) ? (
              <Loader2 size={18} className="animate-spin" />
            ) : type === "reject" ? (
              <XCircle size={18} />
            ) : (
              <Shield size={18} />
            )}
            {saveLabel}
          </button>
        </div>
      }
    >
      <div className="space-y-3 pb-2">
        <DrawerSection title="Selected Prime Items" bar="bg-indigo-500">
          {gateLoading ? (
            <div className="px-3 py-2 text-[11px] text-slate-500 flex items-center gap-2">
              <Loader2 size={14} className="animate-spin" /> Checking Merge status…
            </div>
          ) : skippedRows.length ? (
            <div className="px-3 py-2 text-[11px] text-amber-900 bg-amber-50 border-b border-amber-100">
              Accept: <span className="font-bold">{acceptKeys.length}</span>
              {skipSummary.merge ? ` · Merge: ${skipSummary.merge}` : ""}
              {skipSummary.other ? ` · Skip: ${skipSummary.other}` : ""}
              . Handle Merge / Open JC / missing Prime Process one at a time.
            </div>
          ) : (
            <div className="px-3 py-2 text-[11px] text-emerald-800 bg-emerald-50 border-b border-emerald-100">
              {acceptKeys.length} ready to accept.
            </div>
          )}
          <div className="max-h-[220px] overflow-y-auto divide-y divide-slate-100">
            {list.map((row) => {
              const gate = gateByKey[row.prime_key];
              const showKey = clashCodes.has(String(row.prime_item_code || "").toUpperCase());
              return (
                <div key={row.id || row.prime_key} className="flex items-start justify-between gap-3 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="text-[12px] font-bold uppercase text-slate-800 truncate">
                        {row.prime_item_code || "—"}
                        {showKey ? (
                          <span className="ml-1 font-mono text-[10px] font-bold text-slate-500 normal-case">#{row.prime_key}</span>
                        ) : null}
                      </div>
                      {gateLoading ? <Loader2 size={12} className="animate-spin text-slate-400 shrink-0" /> : <BulkGateBadge gate={gate} />}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate" title={gate?.label || row.prime_item_desc || ""}>
                      {gate?.kind && gate.kind !== "ok" ? gate.label : row.prime_item_desc || "—"}
                    </div>
                  </div>
                  <div className="shrink-0 text-[11px] font-bold tabular-nums text-slate-700">
                    {Number(row.total_qty ?? row.qty ?? 0).toLocaleString()}
                  </div>
                </div>
              );
            })}
          </div>
        </DrawerSection>

        <div className="space-y-1.5">
          <FormLabel required>Decision</FormLabel>
          <div className="grid grid-cols-2 gap-2 w-full">
            {["approve", "reject"].map((key) => {
              const t = SHORTAGE_DECIDE[key];
              const Icon = t.icon;
              const on = type === key;
              return (
                <button
                  key={key}
                  type="button"
                  disabled={saving}
                  onClick={() => setType(key)}
                  aria-pressed={on}
                  className={`w-full min-w-0 h-9 border rounded-none flex items-center justify-center gap-1.5 text-[10px] sm:text-[11px] font-bold uppercase transition-colors disabled:opacity-50 ${on ? t.pick : t.idle}`}
                >
                  <Icon size={14} className="shrink-0" />
                  <span className="truncate">{t.label}</span>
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
          error={remarkMissing ? "Remark is required to reject." : ""}
        />
      </div>
    </Drawer>
  );
}

/**
 * New Shortage decision:
 *   no open JC → Approve / Reject
 *   mergeable JC → Merge / Reject; SA/special also Create Separate
 *   open JC but not mergeable (e.g. Stage 1 done) → Reject only; SA/special Create Separate
 * Merge: pick Merge → remark → Save → job card drawer → Confirm → then save.
 */
function ShortageApproveDrawer({ item, onClose, onSaved }) {
  const user = useSelector(selectUser);
  const role = useSelector(selectRole);
  const canForceAccept = canForceNewJc(user, role);
  const shortageQty = Number(item.total_qty ?? item.qty) || 0;
  const [type, setType] = useState(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [remark, setRemark] = useState("");
  const [saving, setSaving] = useState(false);
  const [target, setTarget] = useState(undefined); // undefined = loading · null = no merge · object = mergeable
  const [openJc, setOpenJc] = useState(null); // open JC blocking 2nd card (when no merge)
  const [primeProcessError, setPrimeProcessError] = useState("");
  const [targetError, setTargetError] = useState("");
  const [targetTick, setTargetTick] = useState(0);
  const [planQty, setPlanQty] = useState(() => String(shortageQty || ""));
  const saveLock = useRef(false);

  useEffect(() => {
    let live = true;
    setTarget(undefined);
    setOpenJc(null);
    setPrimeProcessError("");
    setTargetError("");
    shortagePost(PRIME_MERGE_TARGET, { prime_key: item.prime_key })
      .then((res) => {
        if (!live) return;
        const data = res?.data;
        // { merge, open_jc } — also tolerate legacy flat merge preview.
        if (data && typeof data === "object" && ("merge" in data || "open_jc" in data)) {
          setTarget(data.merge ?? null);
          setOpenJc(data.open_jc ?? null);
          setPrimeProcessError(data.prime_process_error || "");
        } else {
          setTarget(data ?? null);
          setOpenJc(null);
          setPrimeProcessError("");
        }
      })
      .catch((err) => {
        if (!live) return;
        setTarget(undefined);
        setOpenJc(null);
        setPrimeProcessError("");
        setTargetError(err?.message || "Could not check for an existing job card.");
      });
    return () => {
      live = false;
    };
  }, [item.prime_key, targetTick]);

  const retryMergeTarget = () => {
    setType(null);
    setReviewOpen(false);
    setTargetTick((n) => n + 1);
  };

  const loadingTarget = target === undefined && !targetError;
  const gateReady = target !== undefined;
  const needsReview = type === "merge" && Boolean(target?.docno);
  const forceSeparate = Boolean(target || openJc); // 2nd JC for same item → force_new
  const pickDecision = (key) => {
    setType(key);
    setReviewOpen(false);
  };
  // Same item open JC: normal = Merge (if allowed) / Reject; SA/special can Create Separate.
  const decisions = !gateReady
    ? []
    : primeProcessError
      ? ["reject"]
      : target
        ? canForceAccept
          ? ["merge", "approve", "reject"]
          : ["merge", "reject"]
        : openJc
          ? canForceAccept
            ? ["approve", "reject"]
            : ["reject"]
          : ["approve", "reject"];
  const parsedQty = parsePlanQty(planQty);
  const qtyEditable = true; // Accept / Merge use edit; Reject ignores (original shortage qty)
  const usesPlanQty = type === "approve" || type === "merge";
  const liveWeight =
    parsedQty.ok && item.gweight != null
      ? issueQtyKg(item.gweight, parsedQty.value)
      : shortageQty > 0 && item.total_weight_kg != null && parsedQty.ok
        ? (Number(item.total_weight_kg) * parsedQty.value) / shortageQty
        : item.total_weight_kg;
  // Merge review: after_qty follows edited Total Qty (adding qty), not only shortage total.
  const mergePreview =
    target && parsedQty.ok
      ? { ...target, adding_qty: parsedQty.value, after_qty: Number(target.qty) + parsedQty.value }
      : target;

  // Same detail source as Shortage → Prime Item: Production RM wire list (table still uses process `rm` flag).
  const hasWireList = Array.isArray(item.rm_wire_items) && item.rm_wire_items.length > 0;
  const drawerItem = {
    ...item,
    rm: hasWireList ? true : item.production_rm != null ? item.production_rm : item.rm,
  };

  const close = () => !saving && onClose();
  const saveClass = type === "reject" ? BTN_REJECT : type ? IMS_DRAWER_BTN_APPROVE : `${IMS_DRAWER_BTN_APPROVE} opacity-50`;
  /** Reject needs a reason (backend enforces it too). */
  const remarkRequired = type === "reject";
  const remarkMissing = remarkRequired && !remark.trim();

  const doSave = async () => {
    if (saveLock.current || !type) return;
    saveLock.current = true;
    setSaving(true);
    try {
      const planqty = usesPlanQty && parsedQty.ok ? parsedQty.value : undefined;
      const res = await SHORTAGE_DECIDE[type].call(
        item,
        remark.trim() || undefined,
        target,
        planqty,
        type === "approve" ? forceSeparate : false
      );
      if (res?.success === false) throw new Error(res?.message);
      toast.success(res?.message || "Saved successfully.");
      onSaved(item, type);
    } catch (err) {
      toast.error(err?.message || "Something went wrong. Please try again.");
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  };

  const submit = () => {
    if (saving || saveLock.current) return;
    if (!type) {
      return toast.error(
        primeProcessError || (target ? "Please choose Merge or Reject." : openJc && !canForceAccept ? "Please choose Reject." : "Please choose Accept or Reject.")
      );
    }
    if (primeProcessError && type !== "reject") return toast.error(primeProcessError);
    if (remarkMissing) return toast.error("Please enter a remark to reject.");
    if (usesPlanQty && !parsedQty.ok) return toast.error(parsedQty.message);
    // Merge: Save opens job card review; Confirm there runs doSave.
    if (needsReview) return setReviewOpen(true);
    void doSave();
  };

  const drawerTitle = primeProcessError
    ? "Reject Prime Item"
    : target
      ? "Merge / Reject Prime Item"
      : openJc && canForceAccept
        ? "Create Separate / Reject Prime Item"
        : openJc
          ? "Reject Prime Item"
          : "Accept / Reject Prime Item";

  return (
    <Drawer
      isOpen
      onClose={close}
      onSubmit={() => void submit()}
      title={drawerTitle}
      description={item.prime_item_code ? `Prime item ${item.prime_item_code}` : undefined}
      maxWidth={target ? "max-w-3xl" : "max-w-2xl"}
      footer={
        <div className={IMS_DRAWER_FOOTER_WRAP}>
          <button type="button" onClick={close} disabled={saving} className={IMS_DRAWER_BTN_CANCEL}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={
              saving ||
              !type ||
              loadingTarget ||
              Boolean(targetError) ||
              remarkMissing ||
              (usesPlanQty && !parsedQty.ok)
            }
            title="Ctrl+S"
            className={saveClass}
          >
            {saving ? (
              <Loader2 size={18} className="animate-spin" />
            ) : type === "reject" ? (
              <XCircle size={18} />
            ) : (
              <Shield size={18} />
            )}
            Save
          </button>
        </div>
      }
    >
      <div className="space-y-3 pb-2">
        <DrawerSection title="Prime Item Details" bar="bg-indigo-500">
          <PrimeItemSummary
            item={drawerItem}
            qtyEdit={
              qtyEditable
                ? {
                    value: planQty,
                    onChange: setPlanQty,
                    disabled: saving,
                    invalid: !parsedQty.ok,
                    message: parsedQty.message,
                    weightKg: liveWeight,
                  }
                : null
            }
          />
        </DrawerSection>

        {mergePreview ? <MergeBreakdown target={mergePreview} statusBadge={STATUS_BADGE[mergePreview.status] || STATUS_BADGE.Pending} /> : null}
        {primeProcessError ? (
          <div className="border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-800">
            {primeProcessError}
          </div>
        ) : null}
        {!target && openJc ? (
          <div className="border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
            Job card <span className="font-bold">{openJc.pjobcardno || `#${openJc.docno}`}</span>
            {openJc.status ? ` (${openJc.status})` : ""} already exists for this item.
            {canForceAccept
              ? " Create Separate opens a new job card."
              : " Only Super Admin / special permission can create another job card."}
          </div>
        ) : null}

        <div className="pt-1 space-y-4">
          <div className="space-y-1.5">
            <FormLabel required>Decision</FormLabel>
            {loadingTarget ? (
              <div className="h-9 flex items-center gap-2 text-[11px] text-slate-500">
                <Loader2 size={14} className="animate-spin" /> Checking for an existing job card…
              </div>
            ) : targetError ? (
              <div className="flex items-center justify-between gap-2 border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-800">
                <span>{targetError}</span>
                <button type="button" onClick={retryMergeTarget} disabled={saving} className="shrink-0 font-bold underline">
                  Retry
                </button>
              </div>
            ) : (
            <div className={`grid gap-2 w-full ${decisions.length >= 3 ? "grid-cols-3" : decisions.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
              {decisions.map((key) => {
                const t = SHORTAGE_DECIDE[key];
                const Icon = t.icon;
                const on = type === key;
                const label = key === "approve" && forceSeparate ? t.forceLabel || t.label : t.label;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={saving}
                    onClick={() => pickDecision(key)}
                    aria-pressed={on}
                    className={`w-full min-w-0 h-9 border rounded-none flex items-center justify-center gap-1.5 text-[10px] sm:text-[11px] font-bold uppercase transition-colors disabled:opacity-50 ${on ? t.pick : t.idle}`}
                  >
                    <Icon size={14} className="shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
            )}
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

      {reviewOpen && mergePreview?.docno ? (
        <JobCardDrawer
          card={{ docno: mergePreview.docno }}
          mode="edit"
          stackLevel={1}
          merge={mergePreview}
          onConfirm={() => {
            setReviewOpen(false);
            void doSave();
          }}
          onClose={() => setReviewOpen(false)}
        />
      ) : null}
    </Drawer>
  );
}

/* ───────────── Register (one row per job card) ───────────── */

/**
 * `statusOnly` = Running Jobcard view: every job card except Complete · `typeView`/`onViewChange` = render the Type filter.
 * `visible` = false while kept mounted but hidden; it must not touch the shared selection then.
 */
function RegisterTab({ refreshKey, active, visible = true, viewMode, onDataChange, selectedCard, onSelectCard, onOpenCard, onDeleteCard, statusOnly = null, typeView = null, onViewChange = null }) {
  const isSa = isProductionSuperAdmin(useSelector(selectUser));
  const canAccess = useCanAccess();
  const viewAccess = useMemo(() => canAccess(MODULE, "view"), [canAccess]);
  const dateDefaults = useViewDateFilterDefaults(viewAccess, JC_REGISTER_DEFAULT_DAYS);
  const [fromDate, setFromDate] = useState(dateDefaults.from);
  const [toDate, setToDate] = useState(dateDefaults.to);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true); // true — avoid empty flash before first fetch
  const [error, setError] = useState("");
  const [search, setSearchValue] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [sort, setSort] = useState({ sortKey: "docno", sortDir: "desc" });
  const [limit, setLimit] = useState(PAGE_CHUNK);
  const requestRef = useRef(0);
  const visibleRef = useRef(visible);
  const headers = useMemo(() => registerHeaders(isSa), [isSa]);

  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  useEffect(() => {
    setFromDate(dateDefaults.from);
    setToDate(dateDefaults.to);
  }, [dateDefaults.from, dateDefaults.to]);

  const reload = useCallback(async () => {
    const reqId = ++requestRef.current;
    setLoading(true);
    setError("");
    try {
      // statusOnly → every job card except Complete, any date (no From/To sent).
      const res = await jobCardService.getRegister(
        statusOnly ? { status: statusOnly } : { from_date: fromDate || undefined, to_date: toDate || undefined }
      );
      if (reqId !== requestRef.current) return;
      if (res?.success === false) throw new Error(res?.message || "Failed to load");
      const data = Array.isArray(res?.data) ? res.data : [];
      setRows(data);
      if (visibleRef.current) onSelectCard((cur) => (cur ? data.find((c) => c.docno === cur.docno) || null : null));
    } catch (err) {
      if (reqId !== requestRef.current) return;
      setRows([]);
      setError(err?.message || "Failed to load job cards");
      toast.error(err?.message || "Failed to load job cards");
    } finally {
      if (reqId === requestRef.current) setLoading(false);
    }
  }, [onSelectCard, fromDate, toDate, statusOnly]);

  useEffect(() => {
    void reload();
  }, [reload, refreshKey]);

  const setSearch = (value) => {
    setSearchValue(value);
    setLimit(PAGE_CHUNK);
  };

  const filteredRows = useMemo(() => {
    let data = statusOnly ? rows.filter((c) => String(c.status || "").trim().toLowerCase() !== "complete") : rows;
    if (deferredSearch.trim()) {
      data = applyClientSearch(data, deferredSearch, {
        skipSort: true,
        getParts: (c) => [c.job_card_no, c.prime_item_code, c.prime_item_desc, c.status, c.qty, ...(c.items || []).flatMap((it) => [it.item_code, it.qty]), ...rmSearchParts(c)],
      });
    }
    return sortRowsByKey(data, sort.sortKey, sort.sortDir);
  }, [rows, statusOnly, deferredSearch, sort]);

  const visibleRows = useMemo(() => filteredRows.slice(0, limit), [filteredRows, limit]);

  useEffect(() => {
    onDataChange({ rows: filteredRows, headers });
  }, [filteredRows, headers, onDataChange]);

  const { tableHotkeyProps } = useListDrawerHotkeys({
    module: MODULE,
    modalOpen: !active,
    selectedId: selectedCard?.docno ?? null,
    getSelectedRow: () => selectedCard,
    openAdd: () => selectedCard && onOpenCard(selectedCard, "new"),
    canOpenNew: () => Boolean(selectedCard && !hasJobCardNo(selectedCard)),
    newBlockedMessage: "Select a row without a job card no first.",
    openEdit: (row) => onOpenCard(row, "edit"),
    canEditSelection: () => hasJobCardNo(selectedCard),
    openApprove: (row) => onOpenCard(row, hasJobCardNo(row) ? "edit" : "new"),
    canApproveSelection: () => Boolean(selectedCard),
    approveBlockedMessage: "Select a job card to Approve (Ctrl+A).",
    openDelete: (row) => onDeleteCard(row),
    canDeleteSelection: () => Boolean(selectedCard),
  });

  return (
    <>
      <ListPageFilterStrip>
        <DateRangeFilter
          showDate={!statusOnly}
          fromDate={fromDate}
          toDate={toDate}
          minDate={dateDefaults.minDate || undefined}
          maxDate={dateDefaults.maxDate || undefined}
          showSearchButton={!statusOnly} // Running: live search → Reset only, no Search button
          applyExtrasOnChange={Boolean(typeView)}
          extraFilters={typeView ? [shortageTypeFilter(typeView)] : []}
          applyOnSearchEnter={false}
          searchVariant="quick"
          onApply={(data) => {
            if (typeView && data?.view && data.view !== typeView) return onViewChange?.(data.view);
            setFromDate(data.fromDate || "");
            setToDate(data.toDate || "");
            setLimit(PAGE_CHUNK);
          }}
          onReset={() => {
            setSearch("");
            setLimit(PAGE_CHUNK);
            setFromDate(dateDefaults.from);
            setToDate(dateDefaults.to);
            if (typeView) onViewChange?.("new"); // Reset → clear search + back to New Shortage
          }}
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search job card no, prime item, item code..."
          searchLabel={typeView ? "Search Running" : "Search Register"}
        />
      </ListPageFilterStrip>

      <div className="flex-1 min-h-0 h-0 relative bg-white flex flex-col overflow-hidden isolate z-0">
        <DataTable
          headers={headers}
          data={visibleRows}
          loading={loading}
          viewMode={viewMode}
          allowCopy
          showSelection
          {...tableHotkeyProps}
          sortKey={sort.sortKey}
          sortDir={sort.sortDir}
          onSort={(key) => {
            setLimit(PAGE_CHUNK);
            setSort((p) => ({ sortKey: key, sortDir: p.sortKey === key && p.sortDir === "asc" ? "desc" : "asc" }));
          }}
          getRowId={(c) => c.docno}
          getRowClassName={registerRowClassName}
          selectedId={selectedCard?.docno ?? null}
          onSelect={(docno) => onSelectCard(rows.find((c) => String(c.docno) === String(docno)) || null)}
          onRowDoubleClick={(c) => {
            onSelectCard(c);
            onOpenCard(c, "view");
          }}
          onLoadMore={() => setLimit((n) => n + PAGE_CHUNK)}
          hasMore={visibleRows.length < filteredRows.length}
          totalItems={filteredRows.length}
          cardConfig={{ titleKey: "job_card_no", badgeIndices: [6, 4], detailIndices: [2, 3] }}
          emptyIcon={ClipboardList}
          emptyMessage={error ? "Could not load job cards" : statusOnly ? "No open job cards found" : "No job cards yet"}
          emptySubMessage={error ? `${error}. Click Refresh to try again.` : "To create one, go to Pending Shortage → Pending Job Card and click New."}
        />
      </div>

      <AppListFooter
        shown={visibleRows.length}
        total={filteredRows.length}
        noun="Job Cards"
        selected={selectedCard?.docno ?? null}
        selectedRecord={selectedCard}
        selectionLabel={(c) => `Selected: ${c?.job_card_no || "—"} · ${c?.prime_item_code || ""}`}
        onClearSelection={() => onSelectCard(null)}
      />
    </>
  );
}

/* ───────────── Create Job Card drawer ───────────── */

function CreateDrawer({ item, onClose, onSaved }) {
  const isSa = isProductionSuperAdmin(useSelector(selectUser));
  const showMachineStatus = isSa;
  const sopAckRef = useRef(null);
  const shortageQty = Number(item.total_qty ?? item.qty) || 0;
  const [saving, setSaving] = useState(false);
  const [stages, setStages] = useState(undefined);
  const [allProcesses, setAllProcesses] = useState([]);
  const [picks, setPicks] = useState({});
  const [remarks, setRemarks] = useState("");
  const [erpJobcardno, setErpJobcardno] = useState("");
  const [erpNoLoading, setErpNoLoading] = useState(false);
  const [toolingRequired, setToolingRequired] = useState(false);
  const [planQty, setPlanQty] = useState(() => String(shortageQty || ""));
  const [cannotCreateMessage, setCannotCreateMessage] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [extraStageNos, setExtraStageNos] = useState([]);

  useEffect(() => {
    let cancelled = false;
    fetchMaintainJobcardToolingRequired().then((on) => {
      if (!cancelled) setToolingRequired(on);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isSa) return;
    let cancelled = false;
    setErpNoLoading(true);
    jobCardService
      .suggestErpJobcardno()
      .then((res) => {
        if (cancelled) return;
        const n = res?.data?.jobcardno;
        if (Number.isFinite(Number(n)) && Number(n) > 0) setErpJobcardno(String(n));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setErpNoLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isSa]);

  useEffect(() => {
    let cancelled = false;
    jobCardService
      .getPrimeProcess(item.prime_key, (item.items || []).map((it) => it.itemdcode).filter(Boolean))
      .then((res) => {
        if (cancelled) return;
        const loaded = res?.data?.stages ?? null;
        setStages(loaded);
        setExtraStageNos([]);
        setAllProcesses(Array.isArray(res?.data?.all_processes) ? res.data.all_processes : []);
        setCannotCreateMessage(res?.data?.cannot_create_message || "");
        const auto = {};
        // Every stage starts with its first process (prime process order) + its default machines / RM
        for (const s of loaded || []) if (s.processes.length) auto[s.stage_no] = defaultsFor(s.processes[0]);
        setPicks(auto);
      })
      .catch((err) => {
        if (cancelled) return;
        // Engineering not ready (Prime / Finish Process) → don't open the form, just the message
        toast.error(err?.message || "Failed to load prime process.");
        onClose();
      });
    return () => {
      cancelled = true;
    };
  }, [item.prime_key, item.items]); // eslint-disable-line react-hooks/exhaustive-deps

  const setPick = (stageNo, patch) => setPicks((prev) => ({ ...prev, [stageNo]: { ...prev[stageNo], ...patch } }));
  const planStages = stages === undefined ? undefined : planStagesWithExtras(stages, extraStageNos);
  const addStage = () => setExtraStageNos((prev) => [...prev, nextStageNo(planStagesWithExtras(stages, prev))]);
  const removeStage = (stageNo) => {
    setExtraStageNos((prev) => prev.filter((n) => Number(n) !== Number(stageNo)));
    setPicks((prev) => {
      const next = { ...prev };
      delete next[stageNo];
      return next;
    });
  };

  const parsedQty = parsePlanQty(planQty);
  const qty = parsedQty.ok ? parsedQty.value : 0;
  const issueQty = (() => {
    const byWeight = parsedQty.ok ? issueQtyKg(item.gweight, qty) : null;
    if (byWeight != null) return byWeight;
    if (shortageQty > 0 && item.total_weight_kg != null && parsedQty.ok) {
      return (Number(item.total_weight_kg) * qty) / shortageQty;
    }
    return item.total_weight_kg;
  })();
  const { estimate, loading: estimateLoading, planError: missing } = useJobCardProductionEstimate({
    itemDcode: item.prime_key,
    qty,
    stages: planStages,
    picks,
    active: Boolean(planStages?.length && parsedQty.ok),
  });

  const close = () => !saving && onClose();

  const toolingBlock = isSa
    ? null
    : toolingBlocksMaintainJobCardSave({
        toolingRequired,
        toolingStatus: item?.tooling,
        processTooling: item?.process_tooling,
      });

  const submit = async () => {
    if (saving) return;
    setShowErrors(true);
    if (!planStages?.length) return toast.info("Prime process is still loading.");
    if (cannotCreateMessage) return toast.error(cannotCreateMessage);
    if (!parsedQty.ok) return toast.error(parsedQty.message);
    if (stagePlanIncomplete(planStages, picks, isSa, allProcesses)) {
      return toast.error("Please fill in all required fields marked in red.");
    }
    if (missing) return toast.error(missing);
    if (toolingBlock) return toast.error(toolingBlock);
    if (!sopAckRef.current?.assertAcknowledged()) return;
    setSaving(true);
    try {
      const plan = planStages.map((s) => {
        const pick = picks[s.stage_no] || {};
        const machine_status = {};
        for (const mid of pick.machine_ids || []) {
          const id = Number(mid);
          if (id) machine_status[id] = pick.machine_status?.[id] || "pending";
        }
        return {
          stage_no: s.stage_no,
          process_id: pick.process_id,
          machine_ids: pick.machine_ids,
          rm_item_dcodes: pick.rm_item_dcodes,
          machine_status,
        };
      });
      const shortageIds = item.shortage_ids ?? (item.children || []).map((c) => c.id);
      const extra = { planqty: parsedQty.value };
      if (isSa) {
        const manualNo = String(erpJobcardno ?? "").trim();
        if (manualNo) {
          const n = Number(manualNo);
          if (!Number.isFinite(n) || n <= 0 || !Number.isInteger(n)) {
            return toast.error("Job Card No must be a whole number.");
          }
          extra.jobcardno = n;
        }
      }
      const res = await jobCardService.create(item.prime_key, shortageIds, plan, remarks.trim(), extra);
      toast.success(res?.message || "Job card created.");
      onSaved();
    } catch (err) {
      toast.error(err?.message || "Failed to create job card.");
    } finally {
      setSaving(false);
    }
  };

  // IMS sticky footer — Cancel + indigo Save (same as masters)
  const footer = (
    <RmStoreDrawerFooter
      onClose={close}
      loading={saving}
      disabled={Boolean(cannotCreateMessage) || Boolean(missing) || Boolean(toolingBlock) || !stages?.length || !parsedQty.ok}
      onSave={() => void submit()}
      saveLabel="Save"
      loadingLabel="Saving..."
    />
  );

  return (
    <Drawer isOpen onClose={close} onSubmit={() => void submit()} title="New Job Card" description="Prime item → process · machine · RM per stage" maxWidth={JOB_CARD_DRAWER_MAX_WIDTH} footer={footer}>
      <div className="space-y-2 pb-1">
        <JobCardCreateWarning message={cannotCreateMessage} />
        <DrawerSection title="Prime Item Details" bar="bg-indigo-500">
          <PrimeItemSummary
            item={item}
            jobCard
            qtyEdit={{
              value: planQty,
              onChange: setPlanQty,
              disabled: saving,
              invalid: !parsedQty.ok,
              message: parsedQty.message,
            }}
            extra={
              isSa ? (
                <DrawerDetailField
                  label="Job Card No"
                  value={
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={erpJobcardno}
                      onChange={(e) => setErpJobcardno(e.target.value)}
                      disabled={saving || erpNoLoading}
                      className={`${OK_INPUT} w-full`}
                    />
                  }
                />
              ) : null
            }
          />
        </DrawerSection>

        <DrawerSection
          title={`Process Plan · ${item.prime_item_code || "—"}`}
          badge={<PlanBadge count={planStages?.length} estimate={estimate} loading={estimateLoading} qty={qty} onAddStage={isSa && !saving && planStages?.length ? addStage : undefined} />}
        >
          <PlanBody
            showErrors={showErrors}
            stages={planStages}
            allProcesses={allProcesses}
            picks={picks}
            disabled={saving}
            onPick={setPick}
            onRemoveStage={isSa ? removeStage : undefined}
            estimate={estimate}
            estimateLoading={estimateLoading}
            issueQty={issueQty}
            showMachineStatus={showMachineStatus}
            tooling={item?.tooling}
          />
        </DrawerSection>

        <FormTextarea
          label="Remarks"
          labelIcon={<MessageSquareQuote size={12} className="text-indigo-500" />}
          rows={3}
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          placeholder="Optional notes"
          disabled={saving}
          maxLength={500}
        />

        <ModuleSopAcknowledgment ref={sopAckRef} key="job-card-add" moduleSlug={MODULE} permissionType="add" isOpen />
      </div>
    </Drawer>
  );
}

/* ───────────── View / Edit Job Card drawer (IMS style) ───────────── */

/**
 * `merge` + `onConfirm`: view only (before red → after green). Confirm only — no edits.
 */
function JobCardDrawer({ card, mode, merge = null, onConfirm = null, stackLevel = 0, onClose, onSaved }) {
  const isSa = isProductionSuperAdmin(useSelector(selectUser));
  const showMachineStatus = isSa;
  const sopAckRef = useRef(null);
  const isView = mode === "view";
  const isNewEntry = mode === "new";
  // Merge opens in edit mode only so Confirm stays in the footer — form itself is locked.
  const readOnly = isView || Boolean(merge);
  const [saving, setSaving] = useState(false);
  const [activeSubmit, setActiveSubmit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState(null);
  const [status, setStatus] = useState("Pending");
  const [remarks, setRemarks] = useState("");
  const [jobDate, setJobDate] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [extraStageNos, setExtraStageNos] = useState([]);
  const [stages, setStages] = useState(undefined);
  const [allProcesses, setAllProcesses] = useState([]);
  const [picks, setPicks] = useState({});
  const [toolingRequired, setToolingRequired] = useState(false);
  const [erpJobcardno, setErpJobcardno] = useState("");
  const [erpNoLoading, setErpNoLoading] = useState(false);
  const [planQty, setPlanQty] = useState("");
  const [cannotCreateMessage, setCannotCreateMessage] = useState("");

  const primeCode = detail?.prime_item_code || card?.prime_item_code;
  const showAsNew = isNewEntry || (!isView && !merge && !hasJobCardNo(detail || card));
  const qtyEditable = !readOnly && !merge;

  useEffect(() => {
    let cancelled = false;
    fetchMaintainJobcardToolingRequired().then((on) => {
      if (!cancelled) setToolingRequired(on);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await jobCardService.getById(card.docno);
        if (cancelled) return;
        const row = res?.data || card;
        setDetail(row);
        setStatus(row.status || "Pending");
        setRemarks(row.remarks || "");
        setJobDate(String(row.doc_dt ?? row.job_date ?? "").slice(0, 10) || (!readOnly ? new Date().toLocaleDateString("en-CA") : ""));
        const seeded = Number(row.planqty) > 0 ? row.planqty : row.qty ?? row.total_qty ?? "";
        setPlanQty(String(seeded ?? ""));

        const plan = parseProcessPlan(row.process_plan);
        const procRes = await jobCardService.getPrimeProcess(row.prime_item_dcode);
        if (cancelled) return;
        const loaded = procRes?.data?.stages ?? null;
        setStages(loaded);
        setExtraStageNos(extraStageNosFromPlan(loaded, plan));
        setAllProcesses(Array.isArray(procRes?.data?.all_processes) ? procRes.data.all_processes : []);
        const asNew = mode === "new" || !hasJobCardNo(row);
        setCannotCreateMessage(asNew ? procRes?.data?.cannot_create_message || "" : "");
        const nextPicks = {};
        // Saved plan first; a stage without one gets its first process + defaults
        for (const step of plan) {
          const machine_status = {};
          for (const m of step.machines || []) {
            machine_status[m.machine_id] = m.status || step.status || "pending";
          }
          nextPicks[step.stage_no] = {
            process_id: step.process_id ?? null,
            machine_ids: (step.machines || []).map((m) => m.machine_id),
            rm_item_dcodes: (step.rm_items || [])[0]?.rm_item_dcode != null
              ? [(step.rm_items || [])[0].rm_item_dcode]
              : [],
            machine_status,
          };
        }
        for (const s of loaded || []) {
          if (!nextPicks[s.stage_no] && s.processes.length) nextPicks[s.stage_no] = defaultsFor(s.processes[0]);
        }
        setPicks(nextPicks);
      } catch (err) {
        if (cancelled) return;
        toast.error(err?.message || "Failed to load job card.");
        onClose();
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [card.docno]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Register → New: show suggested Job Card No (SA can edit; others see value). */
  useEffect(() => {
    if (readOnly || !showAsNew || loading) return;
    if (hasJobCardNo(detail)) return;
    let cancelled = false;
    setErpNoLoading(true);
    jobCardService
      .suggestErpJobcardno()
      .then((res) => {
        if (cancelled) return;
        const n = res?.data?.jobcardno;
        if (Number.isFinite(Number(n)) && Number(n) > 0) setErpJobcardno(String(n));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setErpNoLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [readOnly, showAsNew, loading, detail?.job_card_no]); // eslint-disable-line react-hooks/exhaustive-deps

  const setPick = (stageNo, patch) => {
    setPicks((prev) => {
      const cur = prev[stageNo] || {};
      const next = { ...cur, ...patch };
      // Keep machine_status in sync when machines / process change
      if (patch.machine_ids !== undefined || patch.process_id !== undefined || patch.machine_status !== undefined) {
        const ids = (next.machine_ids || []).map(Number).filter(Boolean);
        const machine_status = { ...(next.machine_status || {}) };
        for (const id of ids) {
          if (machine_status[id] == null) machine_status[id] = "pending";
        }
        for (const key of Object.keys(machine_status)) {
          if (!ids.includes(Number(key))) delete machine_status[key];
        }
        next.machine_status = machine_status;
      }
      return { ...prev, [stageNo]: next };
    });
  };
  const planStages = stages === undefined ? undefined : fillExtraStagesFromPlan(planStagesWithExtras(stages, extraStageNos), detail?.process_plan);
  const addStage = () => setExtraStageNos((prev) => [...prev, nextStageNo(planStagesWithExtras(stages, prev))]);
  const removeStage = (stageNo) => {
    setExtraStageNos((prev) => prev.filter((n) => Number(n) !== Number(stageNo)));
    setPicks((prev) => {
      const next = { ...prev };
      delete next[stageNo];
      return next;
    });
  };

  const shortageQty = Number(detail?.shortage_qty) > 0
    ? Number(detail.shortage_qty)
    : (detail?.items || []).reduce((s, it) => s + (Number(it.qty) || 0), 0) || Number(detail?.qty ?? card?.qty) || 0;
  const parsedQty = parsePlanQty(planQty);
  const qty = merge ? merge.after_qty : parsedQty.ok ? parsedQty.value : Number(detail?.planqty ?? detail?.qty ?? card?.qty) || 0;
  // Same KG formula the save writes (gweight × qty + extra %). Scale only if weight is missing.
  const issueQty = (() => {
    const byWeight = qty > 0 ? issueQtyKg(detail?.gweight, qty) : null;
    if (byWeight != null) return byWeight;
    const baseQty = merge ? Number(merge.qty) : shortageQty;
    if (baseQty > 0 && detail?.total_weight_kg != null && qty > 0) {
      return (Number(detail.total_weight_kg) * qty) / baseQty;
    }
    return detail?.total_weight_kg;
  })();
  const itemDcode = detail?.prime_item_dcode ?? card?.prime_item_dcode;
  // Same Est. time as Create — live for Edit; View / Approve use saved plan picks (+ getById fallback)
  const { estimate: liveEstimate, loading: estimateLoading, planError: livePlanError } = useJobCardProductionEstimate({
    itemDcode,
    qty,
    stages: planStages,
    picks,
    active: Boolean(itemDcode && planStages?.length && (merge || parsedQty.ok || readOnly)),
  });
  const { estimate: oldEstimate } = useJobCardProductionEstimate({
    itemDcode,
    qty: merge?.qty,
    stages: planStages,
    picks,
    active: Boolean(merge && itemDcode && planStages?.length),
  });
  const baseEstimate = (liveEstimate?.valid ? liveEstimate : null) || (merge ? null : detail?.production_time) || liveEstimate;
  // Merge: keep the old-qty estimate so the plan shows old → new time / shifts.
  const estimate = merge && baseEstimate?.valid && oldEstimate?.valid ? { ...baseEstimate, prev: oldEstimate } : baseEstimate;
  const missing = readOnly ? null : livePlanError;

  const close = () => !saving && onClose();

  const savedPlan = detail?.process_plan ?? card?.process_plan;
  const hasSavedPlan = Array.isArray(savedPlan) && savedPlan.length > 0;

  const toolingBlock = isSa
    ? null
    : toolingBlocksMaintainJobCardSave({
        toolingRequired,
        toolingStatus: detail?.tooling ?? detail?.tooling_approved ?? card?.tooling_approved,
        processTooling: detail?.process_tooling ?? card?.process_tooling,
      });

  const submit = async () => {
    if (isView || saving) return;
    // Merge: Confirm only (view) — parent runs the save.
    if (merge && onConfirm) {
      onConfirm();
      return;
    }
    setShowErrors(true);
    const incomplete = stagePlanIncomplete(planStages, picks, isSa, allProcesses);
    if (!jobDate || !status || (qtyEditable && !parsedQty.ok) || incomplete) {
      return toast.error("Please fill in all required fields marked in red.");
    }
    if (missing) return toast.error(missing);
    if (showAsNew && cannotCreateMessage) return toast.error(cannotCreateMessage);
    if (showAsNew && !planStages?.length) return toast.error("Add process plan before saving new job card.");
    if (planStages?.length && toolingBlock) return toast.error(toolingBlock);
    // Maintain Status (SA): no Complete stage above an incomplete earlier stage (and no demote Stage1 while Stage2+ Complete).
    if (showMachineStatus && planStages?.length) {
      const ordered = [...planStages].sort((a, b) => (Number(a.stage_no) || 0) - (Number(b.stage_no) || 0));
      const stageDone = (stage) => {
        const pick = picks[stage.stage_no] || {};
        const ids = (pick.machine_ids || []).map(Number).filter(Boolean);
        if (!ids.length) return String(pick.machine_status?.["0"] || "").toLowerCase() === "complete";
        return ids.every((id) => String(pick.machine_status?.[id] || "").toLowerCase() === "complete");
      };
      const stageHasComplete = (stage) => {
        const pick = picks[stage.stage_no] || {};
        const ids = (pick.machine_ids || []).map(Number).filter(Boolean);
        if (!ids.length) return String(pick.machine_status?.["0"] || "").toLowerCase() === "complete";
        return ids.some((id) => String(pick.machine_status?.[id] || "").toLowerCase() === "complete");
      };
      for (let i = 0; i < ordered.length; i += 1) {
        const stage = ordered[i];
        if (!stageHasComplete(stage) || i === 0) continue;
        const incomplete = ordered.slice(0, i).find((s) => !stageDone(s));
        if (incomplete) {
          return toast.error(`Stage ${incomplete.stage_no} must be Complete before Stage ${stage.stage_no}.`);
        }
      }
    }
    if (!sopAckRef.current?.assertAcknowledged()) return;
    setSaving(true);
    setActiveSubmit("save");
    try {
      const body = { status, remarks, job_date: jobDate || undefined };
      if (qtyEditable && parsedQty.ok) body.planqty = parsedQty.value;
      if (showAsNew && isSa) {
        const manualNo = String(erpJobcardno ?? "").trim();
        if (manualNo) {
          const n = Number(manualNo);
          if (!Number.isFinite(n) || n <= 0 || !Number.isInteger(n)) {
            return toast.error("Job Card No must be a whole number.");
          }
          body.jobcardno = n;
        }
      }
      if (planStages?.length) {
        body.process_plan = planStages.map((s) => {
          const pick = picks[s.stage_no] || {};
          const row = {
            stage_no: s.stage_no,
            process_id: pick.process_id,
            machine_ids: pick.machine_ids,
            rm_item_dcodes: pick.rm_item_dcodes,
          };
          // Machine-level status — Super Admin only; others keep existing via backend withPlanStatuses
          if (showMachineStatus) {
            row.machine_status = Object.fromEntries(
              (pick.machine_ids || []).map(Number).filter(Boolean).map((id) => [id, pick.machine_status?.[id] || "pending"])
            );
          }
          return row;
        });
      }
      const res = await jobCardService.update(card.docno, body);
      toast.success(res?.message || "Job card updated.");
      onSaved();
    } catch (err) {
      toast.error(err?.message || "Failed to update job card.");
    } finally {
      setSaving(false);
      setActiveSubmit(null);
    }
  };

  const footer = (
    <RmStoreDrawerFooter
      onClose={close}
      loading={saving}
      disabled={
        loading ||
        Boolean(merge && missing) ||
        Boolean(showAsNew && cannotCreateMessage) ||
        Boolean(showAsNew && !stages?.length) ||
        Boolean(!readOnly && stages?.length && toolingBlock)
      }
      readOnly={isView}
      isEdit={!isView && !merge}
      canApprove={false}
      activeSubmit={activeSubmit}
      onSave={() => void submit()}
      saveLabel={onConfirm ? "Confirm" : "Save"}
      loadingLabel="Saving..."
    />
  );

  const cardNo = detail?.job_card_no || card.job_card_no || "Job Card";

  return (
    <Drawer
      isOpen
      onClose={close}
      onSubmit={isView ? close : () => void submit()}
      title={merge ? `Merge Into ${cardNo}` : isView ? `View ${cardNo}` : showAsNew ? "New Job Card" : `Edit ${cardNo}`}
      description={
        merge
          ? undefined
          : showAsNew
          ? "Prime item → process · machine · RM per stage"
          : detail?.prime_item_code
            ? `Prime item ${detail.prime_item_code}`
            : undefined
      }
      maxWidth={JOB_CARD_DRAWER_MAX_WIDTH}
      stackLevel={stackLevel}
      footer={footer}
    >
      {loading || !detail ? (
        <div className="py-10 flex items-center justify-center text-[11px] text-slate-500 gap-2">
          <Loader2 size={14} className="animate-spin" /> Loading…
        </div>
      ) : (
        <div className="min-w-0 max-w-full space-y-2 pb-1">
          {showAsNew ? <JobCardCreateWarning message={cannotCreateMessage} /> : null}
          {merge ? (
            <DrawerSection title="Merge Summary" bar="bg-amber-500">
              <MergeSummary target={merge} />
            </DrawerSection>
          ) : null}

          <DrawerSection
            title="Prime Item Details"
            bar="bg-indigo-500"
            badge={
              detail?.status ? (
                <span className={`px-2 py-0.5 text-[9px] font-black uppercase border ${STATUS_BADGE[detail.status] || STATUS_BADGE.Pending}`}>
                  {detail.status}
                </span>
              ) : null
            }
          >
            <PrimeItemSummary
              item={{
                ...detail,
                total_qty: qty,
                gweight: detail.gweight,
                total_weight_kg: issueQty ?? detail.total_weight_kg,
                weight_missing: detail.weight_missing,
                items: merge
                  ? merge.items.map((it) => ({
                      itemdcode: it.itemdcode,
                      item_code: it.item_code,
                      qty: it.after,
                      before: it.before,
                      after: it.after,
                    }))
                  : detail.items,
                children: merge ? undefined : detail.children, // chips show merged item totals
                rm: detail.rm,
                process_tooling: detail.process_tooling,
              }}
              jobCard
              qtyDisplay={
                merge ? (
                  <span className={`${IMS_TABLE_CELL_NUMBER} font-bold tabular-nums`}>
                    <OldNew from={merge.qty} to={merge.after_qty} fmt={(v) => Number(v).toLocaleString()} />
                  </span>
                ) : null
              }
              qtyEdit={
                qtyEditable
                  ? {
                      value: planQty,
                      onChange: setPlanQty,
                      disabled: saving,
                      invalid: !parsedQty.ok,
                      message: parsedQty.message,
                    }
                  : null
              }
              extra={
                <>
                  <DrawerDetailField
                    label="Job Card No"
                    value={
                      showAsNew && !readOnly && isSa ? (
                        <input
                          type="number"
                          min={1}
                          step={1}
                          value={erpJobcardno}
                          onChange={(e) => setErpJobcardno(e.target.value)}
                          disabled={saving || erpNoLoading}
                          className={`${OK_INPUT} w-full`}
                        />
                      ) : (
                        <span className="font-mono font-bold text-indigo-700">
                          {detail.job_card_no || (showAsNew && erpJobcardno ? erpJobcardno : "—")}
                        </span>
                      )
                    }
                  />
                  <DrawerDetailField
                    label="Doc Date"
                    value={
                      readOnly ? (
                        <span className="tabular-nums">{formatDocDate(detail.doc_dt ?? detail.job_date) || "—"}</span>
                      ) : (
                        <input type="date" value={jobDate} onChange={(e) => setJobDate(e.target.value)} disabled={saving} className={showErrors && !jobDate ? ERR_INPUT : OK_INPUT} />
                      )
                    }
                  />
                  <DrawerDetailField
                    label="Status"
                    value={
                      readOnly ? (
                        <span className={`border px-2 py-0.5 text-[9px] font-black uppercase ${STATUS_BADGE[detail.status] || STATUS_BADGE.Pending}`}>
                          {detail.status || "—"}
                        </span>
                      ) : (
                        <select value={status} onChange={(e) => setStatus(e.target.value)} disabled={saving} className={showErrors && !status ? ERR_INPUT : OK_INPUT}>
                          {JOB_CARD_STATUSES.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      )
                    }
                  />
                </>
              }
            />
          </DrawerSection>

          <DrawerSection
            title={`Process Plan · ${primeCode || "—"}`}
            badge={
              <PlanBadge
                count={(readOnly ? detail.process_plan : planStages)?.length || 0}
                estimate={estimate}
                loading={estimateLoading && !estimate?.valid}
                qty={qty}
                onAddStage={isSa && !readOnly && !saving && planStages?.length ? addStage : undefined}
              />
            }
          >
            {readOnly ? (
              <SavedPlanTable
                plan={detail.process_plan}
                stages={stages}
                allProcesses={allProcesses}
                estimate={estimate}
                estimateLoading={estimateLoading && !estimate?.valid}
                issueQty={issueQty}
                showMachineStatus={showMachineStatus}
                tooling_approved={detail.tooling_approved}
                tooling={detail.tooling}
              />
            ) : (
              <PlanBody
                showErrors={showErrors}
                stages={planStages}
                allProcesses={allProcesses}
                picks={picks}
                disabled={saving}
                onPick={setPick}
                onRemoveStage={isSa && !readOnly ? removeStage : undefined}
                estimate={estimate}
                estimateLoading={estimateLoading}
                issueQty={issueQty}
                showMachineStatus={showMachineStatus}
                tooling_approved={detail.tooling_approved}
                tooling={detail.tooling}
              />
            )}
          </DrawerSection>

          {readOnly ? (
            <div className="px-1">
              <FormLabel>Remarks</FormLabel>
              <span className={`${IMS_TABLE_CELL_TEXT} text-[12px] text-slate-800 break-words block mt-1`}>{detail.remarks || "—"}</span>
            </div>
          ) : (
            <FormTextarea
              label="Remarks"
              labelIcon={<MessageSquareQuote size={12} className="text-indigo-500" />}
              rows={3}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Optional notes"
              disabled={saving}
              maxLength={500}
            />
          )}

          {!isView && !merge ? (
            <ModuleSopAcknowledgment
              ref={sopAckRef}
              key={`job-card-${showAsNew ? "add" : mode}`}
              moduleSlug={MODULE}
              permissionType={showAsNew ? "add" : "edit"}
              isOpen
            />
          ) : null}
        </div>
      )}
    </Drawer>
  );
}

/**
 * Default pick for a process:
 *   M/C — first machine; default_mc ON → all mapped machines; multi_jc ON → user can add more
 *   RM  — priority-1 wire only (one wire; wire1 OR wire2, never both)
 */
function defaultsFor(process) {
  const allMacIds = (process.machines || []).map((m) => m.machine_id).filter((id) => id != null);
  const ids = process.default_mc === true ? allMacIds : allMacIds.slice(0, 1);
  const machine_status = {};
  for (const id of ids) machine_status[id] = "pending";
  const firstRm = process.rm_items?.[0]?.rm_item_dcode; // array order = priority
  return {
    process_id: process.process_id,
    machine_ids: ids,
    rm_item_dcodes: firstRm != null ? [firstRm] : [],
    machine_status,
  };
}

function itemRmFromStage(stage) {
  for (const p of stage?.processes || []) if (p.rm_items?.length) return p.rm_items;
  return [];
}

/** Super Admin: mapped stage process stays first; other approved processes come from Process Master. */
function saStageProcess(stage, allProcesses, processId) {
  const id = Number(processId);
  if (!id) return null;
  const mapped = (stage?.processes || []).find((p) => Number(p.process_id) === id);
  const master = (allProcesses || []).find((p) => Number(p.process_id) === id);
  if (!mapped && !master) return null;
  const base = mapped || master;
  return {
    ...base,
    ...(master || {}),
    process_id: id,
    process_name: base.process_name || master?.process_name,
    machines: master?.machines?.length ? master.machines : mapped?.machines || [],
    rm_items: mapped?.rm_items?.length ? mapped.rm_items : itemRmFromStage(stage),
  };
}

function planOptionStyle(idx) {
  if (idx < 0) return undefined;
  const c = getSuperAdminRowRmColor(0);
  return { backgroundColor: c.soft, borderLeft: `3px solid ${c.accent}` };
}

/** SearchableSelect loads 50 rows a page. Send one page, and the full filtered total. */
function pageSelectRows(rows, page = 1, limit = 50) {
  const list = Array.isArray(rows) ? rows : [];
  const size = Math.max(1, Number(limit) || 50);
  const p = Math.max(1, Number(page) || 1);
  const start = (p - 1) * size;
  return { data: list.slice(start, start + size), total: list.length };
}

// Required selections for a stage; machine and RM depend on the selected process.
const missingStageFields = (p, pick) => ({
  process: !p,
  machine: p?.inhouse === true && p?.machines?.length && !pick.machine_ids?.length,
  rm: Boolean(p?.rm_wire) && !pick.rm_item_dcodes?.length,
});

/** Same process the plan row shows. Super Admin may pick a process that is not on the mapped stage list. */
function processForPick(stage, pick, isSa, allProcesses) {
  if (isSa) return saStageProcess(stage, allProcesses, pick?.process_id);
  return (stage?.processes || []).find((p) => Number(p.process_id) === Number(pick?.process_id)) || null;
}

function stagePlanIncomplete(stages, picks, isSa, allProcesses) {
  return (stages || []).some((s) => {
    const pick = picks[s.stage_no] || {};
    return Object.values(missingStageFields(processForPick(s, pick, isSa, allProcesses), pick)).some(Boolean);
  });
}
const stageCell = (error) => TD + (error ? " !bg-red-100 ring-1 ring-inset ring-red-500" : "");

/* ───────────── Drawer UI pieces (IMS style) ───────────── */

const CountBadge = ({ children }) => (
  <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-100 px-2 py-0.5 uppercase">{children}</span>
);

/* ───────────── Process plan table (IMS style: one row per stage) ───────────── */

const TH = JOB_CARD_PLAN_TH;
const TD = JOB_CARD_PLAN_TD;

function PlanTable({ children, showMachineStatus = false }) {
  const colWidths = jobCardPlanColgroupWidths(showMachineStatus);
  return (
    /** max-w-full so drawer overflow-x-hidden does not clip Time/Shift — scroll inside. */
    <div className="max-w-full min-w-0 overflow-x-auto overscroll-x-contain">
      <table className={`w-full table-fixed border-collapse text-left ${jobCardPlanTableMinWidthClass(showMachineStatus)}`}>
        <colgroup>
          {colWidths.map((width, i) => (
            <col key={i} style={{ width }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th className={`${TH} text-center`}>Stage</th>
            <th className={TH}>Process</th>
            <th className={TH}>M/C</th>
            <th
              className={`${TH} text-right`}
              title="Open backlog on selected M/C (same as dropdown load)"
            >
              Current Load
            </th>
            <th className={TH}>RM</th>
            <th className={`${TH} text-right`} title="(gweight × Total Qty) + extra % — same as RM Store">
              RM Required
            </th>
            <th className={`${TH} text-right`} title="RM stock available (KG)">
              RM Available
            </th>
            <th className={`${TH} text-center`}>Tooling</th>
            {showMachineStatus ? <th className={TH}>Status</th> : null}
            <th className={`${TH} text-right`}>Time Required</th>
            <th className={`${TH} text-right`}>Shift Required</th>
            <th
              className={`${TH} text-right border-r-0`}
              title={`When M/C is free to start this JC (today + open load, ${SHIFT_HOURS}h shift/day)`}
            >
              Next Available
            </th>
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** RM on process → KG (missing qty = 0). No RM in master/process → dash. */
function IssueQtyCell({ show, issueQty, empty = "—" }) {
  if (!show) {
    return <td className={`${TD} ${IMS_TABLE_CELL_TEXT} text-right text-[11px] text-slate-400`}>{empty}</td>;
  }
  const kg = Number(issueQty);
  const n = Number.isFinite(kg) && kg > 0 ? Math.round(kg) : 0;
  return (
    <td className={`${TD} ${IMS_TABLE_CELL_TEXT} text-right tabular-nums text-[11px] font-semibold text-slate-800`}>
      {n.toLocaleString()}
    </td>
  );
}

/** RM on process → store KG (null/missing = 0). No RM → dash. */
function RmAvailableCell({ show, availableQty, requiredQty, loading, empty = "—" }) {
  if (!show) {
    return <td className={`${TD} ${IMS_TABLE_CELL_TEXT} text-right text-[11px] text-slate-400`}>{empty}</td>;
  }
  if (loading) {
    return (
      <td className={`${TD} text-right`}>
        <Loader2 size={12} className="inline animate-spin text-slate-400" />
      </td>
    );
  }
  const raw = Number(availableQty);
  const kg = Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : 0;
  const req = Number(requiredQty);
  const reqN = Number.isFinite(req) && req > 0 ? Math.round(req) : 0;
  const short = reqN > 0 && kg < reqN;
  return (
    <td
      className={`${TD} ${IMS_TABLE_CELL_TEXT} text-right tabular-nums text-[11px] font-semibold ${short ? "text-rose-600" : "text-slate-800"}`}
      title={short ? `Available ${kg.toLocaleString()} KG is less than RM Required` : undefined}
    >
      {kg.toLocaleString()}
    </td>
  );
}

/** Section badge: time = sum of shown Time Required lines (matches table). */
function PlanBadge({ count, estimate, loading, qty, onAddStage }) {
  const shownSec = sumShownTimeSeconds(estimate);
  const hasTime = estimate?.valid && (shownSec > 0 || estimate.total_seconds != null);
  return (
    <div className="ml-auto flex items-center gap-2 flex-wrap justify-end">
      {loading ? (
        <span className="text-[10px] text-slate-500 flex items-center gap-1">
          <Loader2 size={12} className="animate-spin" /> Est. time…
        </span>
      ) : hasTime ? (
        <span className={`${IMS_TABLE_CELL_TEXT} text-[11px] font-semibold text-slate-700 tabular-nums`}>
          <OldNew
            from={estimate.prev?.valid ? sumShownTimeSeconds(estimate.prev) || estimate.prev.total_seconds : null}
            to={shownSec || estimate.total_seconds}
            fmt={formatProductionDuration}
          />
          <span className="text-slate-300 mx-1.5">·</span>
          <OldNew from={estimate.prev?.valid ? estimate.prev.shifts : null} to={estimate.shifts} /> shift{estimate.shifts === 1 ? "" : "s"} ({estimate.shift_hours}h)
          <span className="text-slate-300 mx-1.5">·</span>
          <OldNew from={estimate.prev?.valid ? estimate.prev.qty : null} to={Number(estimate.qty ?? qty ?? 0)} fmt={(v) => Number(v).toLocaleString()} /> pcs
        </span>
      ) : null}
      {count ? <CountBadge>{count} stages</CountBadge> : null}
      {onAddStage ? (
        <button type="button" onClick={onAddStage} title="Add stage" aria-label="Add stage" className="h-7 w-7 inline-flex items-center justify-center border border-indigo-200 bg-indigo-50 text-indigo-700">
          <Plus size={14} />
        </button>
      ) : null}
    </div>
  );
}

const timeTd = `${TD} ${IMS_TABLE_CELL_TEXT} text-right tabular-nums text-[11px] whitespace-nowrap overflow-visible`;

function stageEstimateRow(estimate, stageNo) {
  if (!estimate?.valid) return null;
  return (estimate.stages || []).find((s) => Number(s.stage_no) === Number(stageNo)) || null;
}

/** Hover: same minute values as cells; multi → header Total = sum of machine Totals. */
function machineTimeTitle(machines) {
  if (!machines?.length) return "";
  const totalSec = machines.reduce((s, m) => s + displayDurationSeconds(m.seconds), 0);
  const totalShifts = machines.reduce((s, m) => s + (Number(m.shifts) || 0), 0);
  const head =
    machines.length > 1
      ? `Multiple machines (${machines.length}) · Total ${formatProductionDuration(totalSec)} · ${totalShifts} shift${totalShifts === 1 ? "" : "s"}`
      : "";
  const lines = machines.map((m) => {
    const name = [m.machine_name, m.machine_number ? `(${m.machine_number})` : null].filter(Boolean).join(" ");
    const setup = displayDurationSeconds(m.setup_seconds);
    const run = displayDurationSeconds(m.run_seconds);
    const total = displayDurationSeconds(m.seconds);
    return `${name || "—"}: Setup ${formatProductionDuration(setup)} · Run ${formatProductionDuration(run)} · Total ${formatProductionDuration(total)} · ${m.shifts ?? 0} shift${m.shifts === 1 ? "" : "s"}`;
  });
  return [head, ...lines].filter(Boolean).join("\n");
}

/** Stage time / shifts = sum of its machine lines (or the stage total when no machine lines). */
function stageTotals(estimate, stageNo) {
  const row = stageEstimateRow(estimate, stageNo);
  if (!row) return null;
  const machines = row.machines || [];
  if (!machines.length) return row.seconds == null ? null : { sec: displayDurationSeconds(row.seconds), shifts: row.shifts ?? null, machines };
  return {
    sec: machines.reduce((s, m) => s + displayDurationSeconds(m.seconds), 0),
    shifts: machines.reduce((s, m) => s + (Number(m.shifts) || 0), 0),
    machines,
  };
}

/** "old → new" — before red · after green (merge estimate; always both when `from` exists). */
const OldNew = ({ from, to, fmt = (v) => v ?? "—" }) =>
  from != null ? (
    <>
      <span className="font-semibold text-rose-600">{fmt(from)}</span>
      <span className="font-normal text-slate-400"> → </span>
      <span className="font-bold text-emerald-700">{fmt(to)}</span>
    </>
  ) : (
    fmt(to)
  );

/** Time / Shift cells — stage sum; hover = machine-wise. Merge mode shows old → new. */
function TimeShiftCells({ estimate, stageNo, loading }) {
  if (loading) {
    return (
      <td colSpan={2} className={`${TD} text-right`}>
        <Loader2 size={12} className="inline animate-spin text-slate-400" />
      </td>
    );
  }
  const now = stageTotals(estimate, stageNo);
  const old = stageTotals(estimate?.prev, stageNo);
  if (!now) {
    return (
      <>
        <td className={timeTd}>—</td>
        <td className={timeTd}>—</td>
      </>
    );
  }
  const title = machineTimeTitle(now.machines);
  return (
    <>
      <td className={timeTd} title={title}>
        <div className="leading-6 font-semibold text-slate-800">
          <OldNew from={old?.sec} to={now.sec} fmt={formatProductionDuration} />
        </div>
      </td>
      <td className={timeTd} title={title}>
        <div className="leading-6 font-semibold text-indigo-700">
          <OldNew from={old?.shifts} to={now.shifts} />
        </div>
      </td>
    </>
  );
}

/** kind: `load` (after M/C) | `date` (last col). */
function MacLoadCell({ machineIds = [], loadById = {}, ready = false, kind = "load" }) {
  const ids = (machineIds || []).map(Number).filter((n) => n > 0);
  const last = kind === "date";
  const cls = `${timeTd}${last ? " border-r-0" : ""}`;
  if (!ids.length) return <td className={cls}>—</td>;
  if (!ready) {
    return (
      <td className={cls}>
        <Loader2 size={12} className="inline animate-spin text-slate-400" />
      </td>
    );
  }
  return (
    <td className={`${cls} font-semibold ${last ? "text-emerald-700" : "text-slate-700"}`}>
      <div className="flex flex-col gap-0.5 leading-5">
        {ids.map((id) => {
          const load = loadById[String(id)] || loadById[id];
          return (
            <div key={id}>
              {last ? fmtNextAvailableDate(load, SHIFT_HOURS) : fmtMachineLoadSub(load) || "0 sh / 0.0h"}
            </div>
          );
        })}
      </div>
    </td>
  );
}

const StageNo = ({ no, onRemove }) => (
  <td className={`${TD} text-center`}>
    <div className="inline-flex flex-col items-center gap-1">
      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">{no}</span>
      {onRemove ? (
        <button type="button" onClick={onRemove} className="text-[9px] font-bold uppercase text-rose-600" title="Remove stage">
          Remove
        </button>
      ) : null}
    </div>
  </td>
);

/** Process.tooling → prime/JC tooling status (Pending / Yes / No, same as Tooling module); else —. */
function PlanToolingStatusCell({ processHasTooling, tooling_approved, tooling }) {
  if (!processHasTooling) {
    return <td className={`${TD} text-center text-[11px] text-slate-400`}>{JOB_CARD_PLAN_RM_EMPTY_VIEW}</td>;
  }
  const key = jobCardPlanToolingKey({ tooling_approved, tooling });
  const b = TOOLING_BADGE[key] || TOOLING_BADGE.pending;
  return (
    <td className={`${TD} text-center`}>
      <span className={`px-1.5 py-0.5 text-[9px] font-black uppercase border ${b.cls}`}>{b.label}</span>
    </td>
  );
}

function ViewRmCell({ hasRm, label }) {
  return (
    <td className={`${TD} ${IMS_TABLE_CELL_TEXT} text-[11px] ${hasRm ? "text-slate-800" : "text-slate-400"}`}>
      {hasRm ? label || "—" : JOB_CARD_PLAN_RM_EMPTY_VIEW}
    </td>
  );
}

/**
 * Status column — one control per selected machine (machine-level).
 * Multi M/C: short name + status stacked; single M/C: status only.
 */
function MachineStatusCell({
  machines = [],
  machineIds = [],
  machineStatus = {},
  onChange,
  disabled = false,
  readOnly = false,
}) {
  const ids = (machineIds || []).map(Number).filter(Boolean);
  const byId = new Map((machines || []).map((m) => [Number(m.machine_id), m]));

  if (!ids.length) {
    return <td className={`${TD} text-[11px] text-slate-400`}>—</td>;
  }

  const setOne = (mid, st) => {
    if (!onChange) return;
    onChange({ ...(machineStatus || {}), [mid]: st });
  };

  return (
    <td className={TD}>
      <div className="flex flex-col gap-1">
        {ids.map((mid) => {
          const m = byId.get(mid);
          const name = m?.machine_name || m?.macname || m?.name || m?.macno || `M/C ${mid}`;
          const status = machineStatus?.[mid] || m?.status || "pending";
          return (
            <div key={mid} className="flex items-center gap-1.5 min-w-0">
              {ids.length > 1 ? (
                <span className="w-10 shrink-0 truncate text-[9px] font-bold uppercase text-slate-500" title={name}>
                  {name}
                </span>
              ) : null}
              {readOnly || !onChange ? (
                <span className={`shrink-0 border px-1.5 py-0.5 text-[9px] font-black uppercase ${PROCESS_STATUS_BADGE[status] || ""}`}>
                  {PROCESS_STATUS_LABELS[status] || status}
                </span>
              ) : (
                <select
                  value={status}
                  disabled={disabled}
                  className={`${OK_INPUT} min-w-0 flex-1 text-[10px]`}
                  onChange={(e) => setOne(mid, e.target.value)}
                >
                  {PROCESS_STATUS_VALUES.map((s) => (
                    <option key={s} value={s}>{PROCESS_STATUS_LABELS[s] || s}</option>
                  ))}
                </select>
              )}
            </div>
          );
        })}
      </div>
    </td>
  );
}

/** New / Edit body: loading / empty / editable table. RM Available from estimate (backend). */
function PlanBody({ stages, allProcesses = [], picks, showErrors = false, disabled, onPick, onRemoveStage, estimate, estimateLoading, issueQty, showMachineStatus = false, tooling_approved, tooling }) {
  const user = useSelector(selectUser);
  const authRole = useSelector(selectRole);
  const isSa = isProductionSuperAdmin(user);
  // Super Admin = all RM, mapped first. SP1 = mapped. Others = first locked.
  // If RM wire ON but no mapped RM → StageRow falls back to all RM master.
  const rmSelectionMode = isSa ? "all" : issueRmSelectionMode(user, authRole) === "first" ? "first" : "mapped";

  if (stages === undefined) {
    return (
      <div className="px-4 py-6 flex items-center justify-center gap-2 text-[11px] text-slate-500">
        <Loader2 size={14} className="animate-spin" /> Loading prime process…
      </div>
    );
  }
  if (!stages?.length) {
    return <p className="px-4 py-4 text-[11px] text-amber-700">No prime process saved for this item in Engineering → Prime Process Master.</p>;
  }
  return (
    <PlanTable showMachineStatus={showMachineStatus}>
      {stages.map((s) => (
        <StageRow
          key={s.stage_no}
          stage={s}
          allProcesses={allProcesses}
          isSa={isSa}
          pick={picks[s.stage_no] || {}}
          showErrors={showErrors}
          disabled={disabled}
          onRemove={s.extra && onRemoveStage && !disabled ? () => onRemoveStage(s.stage_no) : undefined}
          onChange={(patch) => onPick(s.stage_no, patch)}
          estimate={estimate}
          estimateLoading={estimateLoading}
          issueQty={issueQty}
          showMachineStatus={showMachineStatus}
          tooling_approved={tooling_approved}
          tooling={tooling}
          rmSelectionMode={rmSelectionMode}
        />
      ))}
    </PlanTable>
  );
}

/** View / Approve — saved process_plan, read only. Tooling comes live from the prime process (`stages`). */
function SavedPlanTable({ plan, stages, allProcesses = [], estimate, estimateLoading = false, issueQty, showMachineStatus = false, tooling_approved, tooling }) {
  const allMacIds = useMemo(() => {
    const ids = [];
    for (const step of plan || []) {
      const parsed = parseProcessPlan([step])[0] || step;
      for (const m of parsed.machines || []) ids.push(m.machine_id);
    }
    return ids;
  }, [plan]);
  const { loadById, ready: loadReady } = useMachineLiveLoad(allMacIds);

  if (!plan?.length) return <p className="px-4 py-4 text-[11px] text-slate-500">No process plan saved.</p>;
  const processOf = (step) =>
    (stages || []).find((s) => s.stage_no === step.stage_no)?.processes.find((p) => p.process_id === step.process_id)
    || (allProcesses || []).find((p) => Number(p.process_id) === Number(step.process_id));
  return (
    <PlanTable showMachineStatus={showMachineStatus}>
      {plan.map((step) => {
        const process = processOf(step);
        const hasRmWire = Boolean(process?.rm_wire ?? step.rm_wire) || Boolean((step.rm_items || []).length);
        const processHasTooling = Boolean(process?.tooling ?? step.tooling);
        const parsed = parseProcessPlan([step])[0] || step;
        const macIds = (parsed.machines || []).map((m) => m.machine_id);
        return (
          <tr key={step.stage_no}>
            <StageNo no={step.stage_no} />
            <td className={`${TD} ${IMS_TABLE_CELL_TEXT} text-slate-800 font-semibold`}>{step.process_name || "—"}</td>
            <td className={`${TD} ${IMS_TABLE_CELL_TEXT}`}>{machinesText(step) || "—"}</td>
            <MacLoadCell machineIds={macIds} loadById={loadById} ready={loadReady} kind="load" />
            <ViewRmCell hasRm={hasRmWire} label={viewRmLabel(step, process)} />
            <IssueQtyCell show={hasRmWire} issueQty={issueQty} empty={JOB_CARD_PLAN_RM_EMPTY_VIEW} />
            <RmAvailableCell
              show={hasRmWire}
              availableQty={estimate?.rm_available_by_stage?.[step.stage_no] ?? estimate?.rm_available_by_stage?.[String(step.stage_no)]}
              requiredQty={issueQty}
              loading={estimateLoading}
              empty={JOB_CARD_PLAN_RM_EMPTY_VIEW}
            />
            <PlanToolingStatusCell processHasTooling={processHasTooling} tooling_approved={tooling_approved} tooling={tooling} />
            {showMachineStatus ? (
              <MachineStatusCell
                machines={parsed.machines}
                machineIds={macIds}
                machineStatus={Object.fromEntries((parsed.machines || []).map((m) => [m.machine_id, m.status || "pending"]))}
                readOnly
              />
            ) : null}
            <TimeShiftCells estimate={estimate} stageNo={step.stage_no} loading={estimateLoading} />
            <MacLoadCell machineIds={macIds} loadById={loadById} ready={loadReady} kind="date" />
          </tr>
        );
      })}
    </PlanTable>
  );
}

function StageRow({
  stage,
  allProcesses = [],
  isSa = false,
  pick,
  showErrors,
  disabled,
  onRemove,
  onChange,
  estimate,
  estimateLoading,
  issueQty,
  showMachineStatus = false,
  tooling_approved,
  tooling,
  rmSelectionMode = "first",
}) {
  const process = useMemo(
    () => (isSa ? saStageProcess(stage, allProcesses, pick.process_id) : stage.processes.find((p) => p.process_id === pick.process_id)),
    [isSa, stage, allProcesses, pick.process_id]
  );
  const mappedProcessIds = useMemo(() => (stage.processes || []).map((p) => Number(p.process_id)), [stage.processes]);
  const processOptions = isSa
    ? [
        ...(stage.processes || []).map((p) => ({ id: p.process_id, label: p.process_name })),
        ...(allProcesses || [])
          .filter((p) => !mappedProcessIds.includes(Number(p.process_id)))
          .map((p) => ({ id: p.process_id, label: p.process_name })),
      ]
    : stage.processes.map((p) => ({ id: p.process_id, label: p.process_name }));
  const mappedRmItems = process?.rm_items || [];
  const hasRm = Boolean(process?.rm_wire);
  // RM wire ON but prime process has no rm_items → allow All RM pick (same as Engineering fallback).
  // Super Admin always loads all RM, mapped first.
  const needsAllRm = hasRm && (isSa || !mappedRmItems.length);
  const [allRmFallback, setAllRmFallback] = useState([]);
  const processMachineIds = useMemo(
    () => [...new Set((process?.machines || []).map((m) => Number(m.machine_id)).filter((n) => Number.isFinite(n) && n > 0))],
    [process?.machines]
  );
  const { loadById: machineLoadById, ready: machineLoadReady } = useMachineLiveLoad(processMachineIds);
  const mappedMachineIds = useMemo(() => {
    const mapped = (stage.processes || []).find((p) => Number(p.process_id) === Number(pick.process_id));
    return (mapped?.machines || []).map((m) => Number(m.machine_id)).filter((n) => n > 0);
  }, [stage.processes, pick.process_id]);
  const machineOptions = useMemo(() => {
    const list = (process?.machines || []).map((m) => {
      const id = m.machine_id;
      const load = machineLoadById[String(id)] || machineLoadById[id];
      const sub = !processMachineIds.length
        ? ""
        : !machineLoadReady && !load
          ? "…"
          : fmtMachineLoadSub(load) || "0 sh / 0.0h";
      return {
        id,
        label: m.macno ? `${m.macname || m.machine_name || m.name} (${m.macno})` : m.macname || m.machine_name || m.name,
        sub,
      };
    });
    const rank = new Map(mappedMachineIds.map((id, i) => [id, i]));
    return list.slice().sort((a, b) => {
      const ai = rank.has(Number(a.id)) ? rank.get(Number(a.id)) : Number.POSITIVE_INFINITY;
      const bi = rank.has(Number(b.id)) ? rank.get(Number(b.id)) : Number.POSITIVE_INFINITY;
      return ai - bi;
    });
  }, [process?.machines, machineLoadById, processMachineIds.length, machineLoadReady, mappedMachineIds]);
  useEffect(() => {
    if (!needsAllRm || disabled) {
      setAllRmFallback([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await productionErpHelpers.getRmItemsViews({
          permission_module: MODULE,
          permission_action: "view",
          page: 1,
          limit: 5000,
        });
        if (!cancelled) setAllRmFallback(mapErpRmItems(res?.data));
      } catch {
        if (!cancelled) setAllRmFallback([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [needsAllRm, disabled, pick.process_id]);

  const effectiveRmMode = needsAllRm ? "all" : rmSelectionMode;
  const rmOpts = buildRmOptions(mappedRmItems, effectiveRmMode, allRmFallback);
  const selectedRmKey = (pick.rm_item_dcodes || [])[0];
  const rmValue = rmListHasKey(rmOpts, selectedRmKey) ? String(selectedRmKey) : "";
  const mappedRmOrder = mappedRmItems.map((m) => rmOptionKey(m));
  const machineNeeded = process?.inhouse === true;
  const machineReady = !machineNeeded || (pick.machine_ids || []).length > 0;
  const showRmQty = hasRm && Boolean(selectedRmKey);
  // "first" lock only when mapped wires exist; empty mapping must stay selectable.
  // Inhouse: RM opens only after a machine is selected.
  const rmDisabled =
    disabled || !process || !machineReady || !rmOpts.length || (rmSelectionMode === "first" && mappedRmItems.length > 0 && !needsAllRm);
  const selectedMachines = (process?.machines || []).filter((m) =>
    (pick.machine_ids || []).map(Number).includes(Number(m.machine_id))
  );
  const rmOptionColor = (item) => {
    const idx = mappedRmOrder.indexOf(String(item?.id ?? ""));
    return idx >= 0 ? getSuperAdminRowRmColor(0) : null;
  };

  // Mapped RM exists + pick empty → auto first wire. All-RM fallback: user must pick (no auto).
  useEffect(() => {
    if (disabled || needsAllRm || !machineReady || !rmOpts.length || rmListHasKey(rmOpts, selectedRmKey)) return;
    onChange({ rm_item_dcodes: [rmOpts[0].rm_item_dcode ?? rmOpts[0].id] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled, needsAllRm, machineReady, pick.process_id, rmOpts.length, selectedRmKey]);

  return (
    <tr>
      <StageNo no={stage.stage_no} onRemove={onRemove} />
      <td className={stageCell(showErrors && !process)}>
        <ListSelect
          label="Process"
          options={processOptions}
          value={pick.process_id}
          disabled={disabled}
          getOptionStyle={isSa ? (item) => planOptionStyle(mappedProcessIds.indexOf(Number(item.id))) : undefined}
          onChange={(id) => {
          const mapped = stage.processes.find((p) => Number(p.process_id) === Number(id));
          const next = isSa ? mapped || saStageProcess(stage, allProcesses, id) : mapped;
          onChange(next ? defaultsFor(next) : { process_id: null, machine_ids: [], rm_item_dcodes: [], machine_status: {} });
        }} />
      </td>
      <td className={stageCell(showErrors && missingStageFields(process, pick).machine)}>
        {process && process.inhouse !== true ? (
          <span className="text-[11px] text-slate-400">{JOB_CARD_PLAN_RM_EMPTY_EDIT}</span>
        ) : (
          <>
            {/* Default 1 machine (or all if default_mc). multi_jc / default_mc → multi-select. */}
            <ListSelect
              key={`m-${pick.process_id}`}
              label="Machine"
              multiple={Boolean(process?.multi_jc || process?.default_mc)}
              options={machineOptions}
              getOptionStyle={isSa ? (item) => planOptionStyle(mappedMachineIds.indexOf(Number(item.id))) : undefined}
              subLabelKey="sub"
              value={
                process?.multi_jc || process?.default_mc
                  ? pick.machine_ids || []
                  : (pick.machine_ids || [])[0]
              }
              disabled={disabled || !process}
              onChange={(v) => {
                const machine_ids =
                  process?.multi_jc || process?.default_mc
                    ? Array.isArray(v) ? v : v == null ? [] : [v]
                    : v == null ? [] : [v];
                onChange({ machine_ids, rm_item_dcodes: [] });
              }}
            />
            {process?.multi_jc ? <span className="mt-1 block text-[9px] font-bold uppercase text-indigo-600">Multiple Machines</span> : null}
            {process?.default_mc ? <span className="mt-1 block text-[9px] font-bold uppercase text-emerald-600">Default all MC</span> : null}
          </>
        )}
      </td>
      <MacLoadCell machineIds={pick.machine_ids} loadById={machineLoadById} ready={machineLoadReady} kind="load" />
      <td className={stageCell(showErrors && missingStageFields(process, pick).rm)}>
        {hasRm ? (
          // Mapped RMs from prime process; if none → All RM master (user picks).
          <div className="min-w-0 w-full max-w-full">
            <SearchableSelect
              key={`r-${pick.process_id}-${effectiveRmMode}-${rmOpts.length}`}
              value={rmValue}
              onChange={(id) => {
                if (rmSelectionMode === "first" && mappedRmItems.length > 0 && !needsAllRm) return;
                if (id == null || id === "") {
                  onChange({ rm_item_dcodes: [] });
                  return;
                }
                const picked = rmOpts.find((r) => rmOptionKey(r) === String(id));
                const dcode = picked?.rm_item_dcode ?? id;
                onChange({ rm_item_dcodes: dcode != null && dcode !== "" ? [dcode] : [] });
              }}
              fetchService={async (params) => {
                const res = await fetchRmWireOptions(rmOpts, params, { mappedItems: mappedRmItems });
                return pageSelectRows(res?.data, params?.page, params?.limit);
              }}
              getByIdService={(id) => getRmWireById(rmOpts, id)}
              dataKey="id"
              labelKey="item_code"
              subLabelKey="sub"
              selectedLabelKey="item_code"
              showDuplicateSubLabel
              preserveApiOrder
              usePortal
              labelOnlyDisplay
              disabled={rmDisabled}
              placeholder={
                needsAllRm
                  ? rmOpts.length
                    ? "All RM…"
                    : "Loading RM…"
                  : rmOpts.length
                    ? "Search RM wire…"
                    : "No RM mapping"
              }
              emptyMessage={rmOpts.length ? "No match" : needsAllRm ? "No RM in master" : "No RM mapping"}
              heightClass="h-8"
              getOptionStyle={(item) => {
                const c = rmOptionColor(item);
                return c ? { backgroundColor: c.soft, borderLeft: `3px solid ${c.accent}` } : undefined;
              }}
            />
          </div>
        ) : (
          <span className="text-[11px] text-slate-400">{JOB_CARD_PLAN_RM_EMPTY_EDIT}</span>
        )}
      </td>
      <IssueQtyCell show={showRmQty} issueQty={issueQty} />
      <RmAvailableCell
        show={showRmQty}
        availableQty={estimate?.rm_available_by_stage?.[stage.stage_no] ?? estimate?.rm_available_by_stage?.[String(stage.stage_no)]}
        requiredQty={issueQty}
        loading={estimateLoading}
      />
      <PlanToolingStatusCell
        processHasTooling={Boolean(process?.tooling)}
        tooling_approved={tooling_approved}
        tooling={tooling}
      />
      {showMachineStatus ? (
        <MachineStatusCell
          machines={selectedMachines}
          machineIds={pick.machine_ids}
          machineStatus={pick.machine_status}
          disabled={disabled}
          onChange={(machine_status) => onChange({ machine_status })}
        />
      ) : null}
      <TimeShiftCells estimate={estimate} stageNo={stage.stage_no} loading={estimateLoading} />
      <MacLoadCell machineIds={pick.machine_ids} loadById={machineLoadById} ready={machineLoadReady} kind="date" />
    </tr>
  );
}

/** Select from a fixed list (label = placeholder; the table header names the column). `multiple` → arrays of ids. */
function ListSelect({ label, options, value, disabled, onChange, multiple = false, subLabelKey = "", subLabelBold = false, getOptionStyle, getOptionClassName }) {
  return (
    <div className="min-w-0 w-full max-w-full">
      <SearchableSelect
        {...(multiple ? { multiple: true, showTags: true, maxVisibleTags: 4 } : {})}
        value={multiple ? value || [] : value ?? ""}
        onChange={(v) =>
          multiple
            ? onChange((Array.isArray(v) ? v : []).map(Number))
            : onChange(v == null || v === "" ? null : Number(v))
        }
        fetchService={async ({ search = "", page = 1, limit = 50 }) => {
          const q = String(search).trim().toLowerCase();
          const data = q
            ? options.filter((o) =>
                [o.label, o.sub].filter(Boolean).join(" ").toLowerCase().includes(q)
              )
            : options;
          return pageSelectRows(data, page, limit);
        }}
        getByIdService={async (id) => options.find((o) => String(o.id) === String(id)) || null}
        dataKey="id"
        labelKey="label"
        subLabelKey={subLabelKey || undefined}
        subLabelBold={Boolean(subLabelKey && subLabelBold)}
        showDuplicateSubLabel={Boolean(subLabelKey)}
        placeholder={`Select ${label.toLowerCase()}…`}
        disabled={disabled}
        heightClass={multiple ? "h-auto min-h-8" : "h-8"}
        preserveApiOrder
        usePortal
        labelOnlyDisplay
        getOptionStyle={getOptionStyle}
        getOptionClassName={getOptionClassName}
      />
    </div>
  );
}
