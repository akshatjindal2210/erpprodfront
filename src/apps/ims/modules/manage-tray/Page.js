"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Clock, Edit3, Eye, Layers, List, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { toast } from "react-toastify";
import { manageTrayService } from "@/apps/ims/lib/services/manageTray";
import { isManageTrayInUse, manageTrayEntryTypeLabel, manageTrayEntryTypeTone, manageTrayLinkProgress, manageTrayRegisterHint, manageTrayStatusMeta } from "@/apps/ims/lib/helpers/manageTrayHelper";
import ManageTrayLinkModal from "@/apps/ims/modules/manage-tray/ManageTrayLinkModal";
import ManageTrayStartModal from "@/apps/ims/modules/manage-tray/ManageTrayStartModal";
import { formatDateTime } from "@/platform/utils/core/utilHelper";
import { IMS_LIST_PAGE_SHELL } from "@/ui/common/list/listPageShellClasses";
import AppListFooter from "@/ui/common/list/listPageFooter";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import { useListPageExport } from "@/platform/hooks/list/useListPageExport";
import { useListDrawerHotkeys } from "@/platform/hooks/list/useListDrawerHotkeys";
import ActionButton from "@/ui/primitives/ActionButton";
import { ListPageToolbar, ListPageToolbarLayout, LIST_PAGE_ACTION_CLASS } from "@/ui/common/list/ListPageToolbar";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import ImsSegmentedTabs from "@/ui/common/list/ImsSegmentedTabs";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import { useViewDateFilterDefaults } from "@/ui/common/list/dateFilterDefaults";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { applyClientSearch, nextSortParams, sortRowsByKey } from "@/ui/common/list/clientListSearch";
import { pipeMetaRenderers } from "@/apps/ims/lib/helpers/pipeMetaDisplay";
import DataTable from "@/ui/primitives/DataTable";
import DeleteModal from "@/ui/common/modals/DeleteModal";

const TABS = { PENDING: "pending", REGISTER: "register" };
const PENDING_FILTER = { PENDING: "pending", REPORT: "report" };
const VIEW = { PENDING: "pending", REPORT: "report" };
const REGISTER_TYPE_OPTIONS = [
  { label: "All types", value: "" },
  { label: "Assign", value: "assign" },
  { label: "Reassign", value: "reassign" },
  { label: "Receive", value: "receive" },
];
const REPORT_VIEWS = { SUMMARY: "summary", TRAYS: "trays" };

const cell = (v) => <span className="text-[10px] text-slate-700">{v ?? "—"}</span>;
const num = (v) => Number(v) || 0;
const numCell = (v) => <span className="text-[10px] font-bold tabular-nums text-slate-800">{v != null && v !== "" ? num(v) : "—"}</span>;

function manageTraySearchParts(row) {
  const meta = manageTrayStatusMeta(row);
  const { linked, required } = manageTrayLinkProgress(row);
  return [
    row?.id,
    row?.register_id,
    row?.packing_number,
    row?.category_name,
    row?.item_code,
    row?.created_by_name,
    row?.updated_by_name,
    row?.box_count,
    row?.link_count,
    row?.open_in_hand,
    row?.code,
    row?.type,
    row?.entry_type,
    manageTrayEntryTypeLabel(row?.type ?? row?.entry_type),
    row?.batch_id,
    row?.pool_status,
    row?.box_no_uid,
    row?.acc_name,
    meta?.label,
    linked,
    required,
    required ? `${linked}/${required}` : null,
  ].filter((v) => v != null && v !== "");
}

function poolBadgeClass(label) {
  const s = String(label || "").toUpperCase();
  if (s === "VACANT") return "bg-emerald-50 text-emerald-700 border-emerald-100";
  if (s === "PACKING AREA" || s === "IN USE" || s === "OUT") return "bg-amber-50 text-amber-800 border-amber-200";
  if (s === "STORE IN" || s === "STORAGE") return "bg-slate-100 text-slate-700 border-slate-200";
  if (s === "CUSTOMER END" || s === "WITH CUSTOMER") return "bg-indigo-50 text-indigo-700 border-indigo-100";
  return "bg-slate-50 text-slate-500 border-slate-200";
}

export default function ManageTrayPage() {
  const canAccess = useCanAccess();
  const viewAccess = useMemo(() => canAccess("manage_tray", "view"), [canAccess]);
  const dateFilterDefaults = useViewDateFilterDefaults(viewAccess);
  const [tab, setTab] = useState(TABS.PENDING);
  const pendingTab = tab === TABS.PENDING;
  const [pendingFilter, setPendingFilter] = useState(PENDING_FILTER.PENDING);
  const isReport = pendingTab && pendingFilter === PENDING_FILTER.REPORT;
  const pending = pendingTab && !isReport;
  const [reportView, setReportView] = useState(REPORT_VIEWS.SUMMARY);
  const [reportFilter, setReportFilter] = useState(null);
  const [viewMode, handleViewMode] = useViewMode();
  const [rows, setRows] = useState([]);
  const [reportSummary, setReportSummary] = useState(null);
  const [tempSearch, setTempSearch] = useState("");
  const [sort, setSort] = useState({ sortKey: "", sortDir: "asc" });
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkRecord, setLinkRecord] = useState(null);
  const [linkReadOnly, setLinkReadOnly] = useState(false);
  const [startOpen, setStartOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState(null);
  const [fromDate, setFromDate] = useState(dateFilterDefaults.from);
  const [toDate, setToDate] = useState(dateFilterDefaults.to);
  const [registerType, setRegisterType] = useState("");
  const restoreSelectedIdRef = useRef(null);
  useEffect(() => {
    if (!dateFilterDefaults.from && !dateFilterDefaults.to) return;
    setFromDate(dateFilterDefaults.from);
    setToDate(dateFilterDefaults.to);
  }, [dateFilterDefaults.from, dateFilterDefaults.to]);

  const summaryRows = useMemo(() => {
    const s = reportSummary;
    if (!s) return [];
    const buckets = [
      { id: "total", status: "Total", customer: "", count: num(s.total_count), pool: "all" },
      { id: "vacant", status: "Vacant", customer: "", count: num(s.vacant_count), pool: "vacant" },
      { id: "storage", status: "Store In", customer: "", count: num(s.storage_count), pool: "storage" },
      { id: "packing", status: "Packing Area", customer: "", count: num(s.packing_area_count), pool: "in_use" },
    ];
    const customers = (s.customers || [])
      .filter((c) => String(c.acc_name || "").trim())
      .map((c, i) => ({
        id: `cust-${c.acc_code ?? `x${i}`}`,
        status: "Customer",
        customer: c.acc_name,
        count: num(c.count),
        pool: "with_customer",
        acc_code: c.acc_code,
      }));
    return [...buckets, ...customers];
  }, [reportSummary]);

  const reportSummaryView = isReport && reportView === REPORT_VIEWS.SUMMARY;
  const reportTrayView = isReport && reportView === REPORT_VIEWS.TRAYS;
  const tableSource = reportSummaryView ? summaryRows : rows;
  const filteredRows = useMemo(() => {
    const searched = applyClientSearch(tableSource, tempSearch, {
      getParts: reportSummaryView
        ? (r) => [r.status, r.customer, r.count]
        : reportTrayView
          ? manageTraySearchParts
          : (row) => manageTraySearchParts(row).filter((part) => part !== row?.acc_name),
      skipSort: Boolean(sort.sortKey),
    });
    if (!sort.sortKey) return searched;
    const rowsForSort = sort.sortKey === "status"
      ? searched.map((row) => (row.status != null ? row : { ...row, status: manageTrayStatusMeta(row).label }))
      : searched;
    return sortRowsByKey(rowsForSort, sort.sortKey, sort.sortDir);
  }, [tableSource, tempSearch, reportSummaryView, reportTrayView, sort]);

  const selectedRow = useMemo(
    () => filteredRows.find((r) => String(r.id) === String(selected)) ?? null,
    [filteredRows, selected]
  );
  // Delete only on Register — Pending uses New to assign trays.
  const canDeleteSelection = useMemo(() => {
    if (isReport || pendingTab || !selectedRow) return false;
    if (selectedRow?.is_deleted) return false;
    return Number(selectedRow?.id) > 0;
  }, [isReport, selectedRow, pendingTab]);

  const manageTraySelectionLabel = useCallback(
    (r) => {
      if (reportSummaryView) {
        return `Selected: ${r?.status ?? "—"}${r?.customer ? ` · ${r.customer}` : ""} · ${num(r?.count).toLocaleString()} trays`;
      }
      let s = !pendingTab
        ? `Selected: #${r?.id ?? "—"} · ${manageTrayEntryTypeLabel(r?.type ?? r?.entry_type)} · ${r?.packing_number ?? r?.tray_code ?? "—"}${r?.approved ? " · COMPLETE" : ""}`
        : `Selected: ${r?.packing_number ?? "—"}`;
      if (!pendingTab && isManageTrayInUse(r)) s += " · Already in use";
      return s;
    },
    [reportSummaryView, pendingTab]
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (isReport) {
        const summaryRes = await manageTrayService.reportSummary();
        setReportSummary(summaryRes?.data ?? null);
        if (reportView === REPORT_VIEWS.TRAYS) {
          const ledgerRes = await manageTrayService.reportLedger({
            page: 1,
            limit: 2000,
            sortBy: "type",
            order: "ASC",
            filters: {
              pool_status: reportFilter?.pool || "all",
              acc_code: reportFilter?.acc_code ?? null,
              unassigned: reportFilter?.unassigned === true,
            },
          });
          setRows(ledgerRes?.data ?? []);
        } else {
          setRows([]);
        }
      } else {
        setReportSummary(null);
        const res = await manageTrayService.getAll({
          page: 1,
          limit: 500,
          sortBy: "created_at",
          order: "DESC",
          filters: {
            approved: !pendingTab,
            ...(!pendingTab && fromDate ? { from_date: fromDate } : {}),
            ...(!pendingTab && toDate ? { to_date: toDate } : {}),
            ...(!pendingTab && registerType ? { type: registerType } : {}),
          },
        });
        const data = res?.data ?? [];
        setRows(data);
        if (pendingTab && !isReport && data.length === 0) setPendingFilter(PENDING_FILTER.REPORT);
      }
    } catch (err) {
      toast.error(err?.message || "Failed to load");
      setRows([]);
      if (isReport) setReportSummary(null);
    } finally {
      setLoading(false);
    }
  }, [pendingTab, isReport, reportView, reportFilter, fromDate, toDate, registerType]);

  useEffect(() => {
    const restoreId = restoreSelectedIdRef.current;
    restoreSelectedIdRef.current = null;
    void (async () => {
      await load();
      if (restoreId != null) setSelected(String(restoreId));
      else setSelected(null);
    })();
  }, [load]);

  useEffect(() => {
    setSelected(null);
  }, [tempSearch]);

  useEffect(() => {
    setSort({ sortKey: "", sortDir: "asc" });
  }, [tab, pendingFilter, reportView]);

  const handleTabChange = useCallback((nextTab) => {
    setTab(nextTab);
    setTempSearch("");
    setSelected(null);
    setPendingFilter(PENDING_FILTER.PENDING);
    setReportView(REPORT_VIEWS.SUMMARY);
    setReportFilter(null);
    if (nextTab === TABS.REGISTER) setRegisterType("");
  }, []);

  const handlePageViewChange = useCallback((next) => {
    setTempSearch("");
    setSelected(null);
    setReportView(REPORT_VIEWS.SUMMARY);
    setReportFilter(null);
    if (next === VIEW.REPORT) {
      setTab(TABS.PENDING);
      setPendingFilter(PENDING_FILTER.REPORT);
      return;
    }
    setTab(TABS.PENDING);
    setPendingFilter(PENDING_FILTER.PENDING);
  }, []);

  const viewValue = isReport ? VIEW.REPORT : VIEW.PENDING;

  const handlePendingFilterChange = useCallback((next) => {
    const view = next === VIEW.REPORT ? VIEW.REPORT : VIEW.PENDING;
    if (pendingTab && view === viewValue) return;
    setTempSearch("");
    setSelected(null);
    setReportView(REPORT_VIEWS.SUMMARY);
    setReportFilter(null);
    setTab(TABS.PENDING);
    setPendingFilter(view === VIEW.REPORT ? PENDING_FILTER.REPORT : PENDING_FILTER.PENDING);
  }, [pendingTab, viewValue]);

  const handleSearchReset = useCallback(() => {
    setTempSearch("");
    setSelected(null);
    setFromDate(dateFilterDefaults.from || "");
    setToDate(dateFilterDefaults.to || "");
    if (pendingTab) setPendingFilter(PENDING_FILTER.PENDING);
    else setRegisterType("");
    setReportView(REPORT_VIEWS.SUMMARY);
    setReportFilter(null);
  }, [pendingTab, dateFilterDefaults.from, dateFilterDefaults.to]);

  const openTraysForRow = useCallback((row) => {
    if (!row) return;
    const named = String(row.id || "").startsWith("cust-");
    setReportFilter({
      pool: row.pool || "all",
      acc_code: named ? row.acc_code ?? null : null,
      unassigned: named && row.acc_code == null,
      label: named ? row.customer : row.status,
    });
    setReportView(REPORT_VIEWS.TRAYS);
    setSelected(null);
    setTempSearch("");
  }, []);

  const handleReportViewChange = useCallback((next) => {
    if (next === REPORT_VIEWS.TRAYS && selectedRow && reportSummaryView) {
      openTraysForRow(selectedRow);
      return;
    }
    setReportView(next || REPORT_VIEWS.SUMMARY);
    setReportFilter(null);
    setSelected(null);
    setTempSearch("");
  }, [selectedRow, reportSummaryView, openTraysForRow]);

  const handleStartLinking = useCallback(() => {
    setStartOpen(true);
  }, []);

  const handleDeleteClick = useCallback(() => {
    if (pendingTab || isReport) return;
    if (!canDeleteSelection || !selectedRow) {
      toast.info("Select a register entry to remove.");
      return;
    }
    setDeleteItem({ ...selectedRow, register_id: selectedRow.id, _deleteRegisterEntry: true });
  }, [canDeleteSelection, selectedRow, pendingTab, isReport]);

  // Edit only on Register — Pending uses New to assign trays.
  const canEditLinking = useMemo(() => {
    if (pendingTab || isReport || !selectedRow || linkModalOpen) return false;
    if (selectedRow?.is_deleted) return false;
    return Number(selectedRow?.id) > 0;
  }, [isReport, selectedRow, linkModalOpen, pendingTab]);

  const openPackingForView = useCallback((row) => {
    if (!row) return;
    setSelected(String(row.id));
    setLinkRecord({ ...row, register_id: row.register_id ?? row.id });
    setLinkReadOnly(true);
    setLinkModalOpen(true);
  }, []);

  const openRegisterForEdit = useCallback((row) => {
    if (!row) return;
    if (row.is_deleted) {
      toast.info("This entry cannot be edited.");
      return;
    }
    setSelected(String(row.id));
    setLinkReadOnly(false);
    setLinkRecord({
      ...row,
      register_id: row.register_id ?? row.id,
      packing_number: row.packing_number,
      editRegister: true,
    });
    setLinkModalOpen(true);
  }, []);

  const handleEditClick = useCallback(() => {
    if (!selectedRow || isReport || pendingTab) return;
    openRegisterForEdit(selectedRow);
  }, [selectedRow, isReport, pendingTab, openRegisterForEdit]);

  const getSelectedRow = useCallback(() => selectedRow, [selectedRow]);

  const { openNewModal, tableHotkeyProps } = useListDrawerHotkeys({
    module: "manage_tray",
    modalOpen: linkModalOpen || startOpen || !!deleteItem,
    selectedId: selected,
    getSelectedRow,
    openAdd: handleStartLinking,
    canOpenNew: useCallback(() => true, []),
    openEdit: () => void handleEditClick(),
    canEditSelection: useCallback(() => canEditLinking, [canEditLinking]),
    onEditBlocked: useCallback(() => {
      if (pendingTab) toast.info("Use New to assign trays on a pending packing.");
      else if (!selectedRow) toast.info("Select a register entry to edit.");
      else if (selectedRow?.is_deleted) toast.info("This entry cannot be edited.");
      else toast.info("Select a register entry to edit.");
    }, [selectedRow, pendingTab]),
  });

  const registerPackingMeta = pipeMetaRenderers("font-mono font-bold text-slate-800 text-[10px] leading-tight");
  const listHeaders = useMemo(() => {
    const registerIdCol = [
      "Register ID",
      "id",
      (v) => (
        <span className="font-mono font-black text-indigo-700 bg-indigo-50 px-1.5 py-0.5 border border-indigo-100 text-[10px] tabular-nums">
          {v != null ? `#${v}` : "—"}
        </span>
      ),
      { width: "88px", fixed: true },
    ];
    const packingCol = pendingTab
      ? [
          "Packing No",
          "packing_number",
          (v) => <span className="font-mono font-bold text-slate-800 text-[10px] tracking-tight">{v || "—"}</span>,
          { width: "110px", fixed: true },
        ]
      : [
          "Packing No",
          "packing_number",
          registerPackingMeta.table,
          { width: "140px", fixed: true, cardRender: registerPackingMeta.card, copyValue: registerPackingMeta.copyValue },
        ];
    const base = pendingTab ? [packingCol] : [registerIdCol, packingCol];
    if (pendingTab) {
      base.push(
        [
          "Status",
          "status",
          () => (
            <span className="px-2 py-0.5 text-[9px] font-black uppercase border w-fit bg-violet-50 text-violet-700 border-violet-100">
              PENDING
            </span>
          ),
          { width: "84px" },
        ],
        ["Item", "item_code", cell, { width: "130px" }],
        ["Box", "box_count", (v) => numCell(v), { width: "52px" }],
        ["On tray", "link_count", (v) => numCell(v), { width: "60px" }],
        [
          "Left",
          "open_in_hand",
          (v, row) => numCell(v ?? row?.open_count),
          { width: "52px" },
        ],
        ["Created By", "created_by_name", cell, { width: "115px" }],
        ["Created At", "created_at", (v) => cell(formatDateTime(v)), { width: "145px" }]
      );
      return base;
    }
    base.push([
      "Type",
      "type",
      (v, row) => {
        const raw = v ?? row?.entry_type;
        return (
          <span className={`text-[10px] font-black uppercase px-1.5 py-0.5 border ${manageTrayEntryTypeTone(raw)}`}>
            {manageTrayEntryTypeLabel(raw)}
          </span>
        );
      },
      { width: "84px", fixed: true },
    ]);
    base.push(
      ["Item", "item_code", cell, { width: "120px" }],
      ["Customer", "acc_name", cell, { width: "160px" }],
      [
        "Trays",
        "link_count",
        (v) => (
          <span className="inline-flex min-w-[1.75rem] justify-center px-1.5 py-0.5 text-[10px] font-black tabular-nums text-slate-700 bg-slate-100 border border-slate-200">
            {num(v) || "—"}
          </span>
        ),
        { width: "56px" },
      ],
      ["Created By", "created_by_name", cell, { width: "110px" }],
      ["Created At", "created_at", (v) => cell(formatDateTime(v)), { width: "140px" }]
    );
    return base;
  }, [pendingTab, registerPackingMeta]);

  const ledgerHeaders = useMemo(
    () => [
      ["Tray Code", "code", (v) => <span className="font-mono font-bold text-slate-800 text-[10px]">{v || "—"}</span>, { width: "100px", fixed: true }],
      ["Type", "type", (v) => <span className="text-[10px] font-bold uppercase text-slate-700">{v || "—"}</span>, { width: "60px" }],
      [
        "Pool",
        "pool_label",
        (v) => (
          <span className={`px-2 py-0.5 text-[9px] font-black uppercase border ${poolBadgeClass(v)}`}>● {v || "—"}</span>
        ),
        { width: "120px" },
      ],
      ["Packing No", "packing_number", (v) => <span className="font-mono font-bold text-slate-800 text-[10px] tracking-tight">{v || "—"}</span>, { width: "100px" }],
      ["Customer", "acc_name", cell, { width: "160px" }],
      ["Item", "item_code", cell, { width: "90px" }],
      ["Sticker", "box_no_uid", (v) => <span className="font-mono text-[10px] text-slate-600">{v || "—"}</span>, { width: "130px" }],
      ["Qty", "qty", (v) => <span className="text-[10px] font-bold tabular-nums text-emerald-700">{v != null ? num(v) : "—"}</span>, { width: "60px" }],
      ["Batch", "batch_id", cell, { width: "110px" }],
      ["Assigned At", "assigned_at", (v) => cell(formatDateTime(v)), { width: "130px" }],
      ["Updated At", "updated_at", (v) => cell(formatDateTime(v)), { width: "130px" }],
    ],
    []
  );

  const summaryHeaders = useMemo(
    () => [
      [
        "Status",
        "status",
        (v) => (
          <span className={`px-2 py-0.5 text-[9px] font-black uppercase border ${poolBadgeClass(v === "Total" ? "" : v === "Customer" ? "CUSTOMER END" : v)}`}>
            {v || "—"}
          </span>
        ),
        { width: "140px" },
      ],
      [
        "Customer",
        "customer",
        (v) => <span className="text-[10px] font-bold uppercase text-slate-800">{v || "—"}</span>,
        { width: "240px" },
      ],
      [
        "Trays",
        "count",
        (v) => (
          <span className="font-black text-indigo-700 bg-indigo-50 px-2 py-0.5 border border-indigo-100 text-[11px] tabular-nums">
            {num(v).toLocaleString()}
          </span>
        ),
        { width: "90px" },
      ],
    ],
    []
  );

  const headers = reportSummaryView ? summaryHeaders : isReport ? ledgerHeaders : listHeaders;

  const { exporting, handleExport, exportDisabled } = useListPageExport({
    moduleName: isReport
      ? "Manage Tray Pool Ledger"
      : pendingTab
        ? "Manage Tray Pending"
        : "Manage Tray Registered",
    rows: filteredRows,
    headers,
  });

  const extraFilters = useMemo(() => {
    const filters = [
      {
        label: "View",
        key: "pageView",
        value: pendingTab ? viewValue : "",
        preserveOrder: true,
        variant: "quick",
        options: [
          { label: "Pending", value: VIEW.PENDING },
          { label: "Report", value: VIEW.REPORT },
        ],
      },
    ];
    if (!pendingTab) {
      filters.push({
        label: "Type",
        key: "registerType",
        value: registerType,
        preserveOrder: true,
        variant: "quick",
        options: REGISTER_TYPE_OPTIONS,
      });
    }
    return filters;
  }, [pendingTab, viewValue, registerType]);

  return (
    <div className={IMS_LIST_PAGE_SHELL}>
      <div className="bg-white border border-slate-300 flex flex-col flex-1 min-h-0 overflow-hidden rounded-none shadow-sm">
        <ListPageToolbar>
          <ListPageToolbarLayout
            tabs={
              <ImsSegmentedTabs
                className="mr-2"
                active={tab}
                onChange={handleTabChange}
                tabs={[
                  { id: TABS.REGISTER, label: "Register", icon: CheckCircle2 },
                  { id: TABS.PENDING, label: "Pending", icon: Clock },
                ]}
              />
            }
            subTabs={
              isReport ? (
                <ImsSegmentedTabs
                  className="mr-2"
                  active={reportView}
                  onChange={handleReportViewChange}
                  tabs={[
                    { id: REPORT_VIEWS.SUMMARY, label: "Summary", icon: List },
                    { id: REPORT_VIEWS.TRAYS, label: "By Tray", icon: Layers },
                  ]}
                />
              ) : null
            }
            actions={
              <>
                <ActionButton
                  module="manage_tray"
                  action="add"
                  label="New"
                  icon={Plus}
                  disabled={linkModalOpen || startOpen}
                  onClick={openNewModal}
                  title="Assign sticker to tray, reassign, or receive"
                  className={`${LIST_PAGE_ACTION_CLASS} px-3 sm:px-4`}
                />
                {!isReport && !pending && (
                  <ActionButton
                    module="manage_tray"
                    action="view"
                    variant="outline"
                    label="View"
                    icon={Eye}
                    disabled={!selectedRow || linkModalOpen}
                    record={null}
                    onClick={() => openPackingForView(selectedRow)}
                    title="View saved links from register"
                    className={`${LIST_PAGE_ACTION_CLASS} px-3 sm:px-4 bg-white border-slate-300`}
                  />
                )}
                {!isReport && !pendingTab && (
                  <ActionButton
                    module="manage_tray"
                    action="edit"
                    variant="outline"
                    label="Edit"
                    icon={Edit3}
                    disabled={!canEditLinking}
                    record={selectedRow}
                    onClick={() => void handleEditClick()}
                    title="Edit stickers and trays on this register entry"
                    className={`${LIST_PAGE_ACTION_CLASS} px-3 sm:px-4 bg-white border-slate-300`}
                  />
                )}
                {!isReport && !pendingTab && (
                  <ActionButton
                    module="manage_tray"
                    action="delete"
                    variant="danger"
                    label="Delete"
                    icon={Trash2}
                    disabled={!canDeleteSelection || linkModalOpen || startOpen}
                    onClick={handleDeleteClick}
                    title="Void entry (undo trays); row stays in register history"
                    className={`${LIST_PAGE_ACTION_CLASS} px-3 sm:px-4`}
                  />
                )}

                {reportSummaryView && selectedRow && (
                  <button
                    type="button"
                    onClick={() => openTraysForRow(selectedRow)}
                    className={`${LIST_PAGE_ACTION_CLASS} px-3 sm:px-4 border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 flex items-center gap-1.5`}
                  >
                    <Layers size={14} /> View Trays
                  </button>
                )}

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

          {reportTrayView && reportFilter && (
            <div className="flex items-center justify-between px-3 py-1.5 bg-amber-50 border border-amber-200">
              <span className="text-[10px] font-bold text-amber-800 uppercase">
                {reportFilter.label} — {filteredRows.length} tray{filteredRows.length === 1 ? "" : "s"}
              </span>
              <button
                type="button"
                onClick={() => setReportFilter(null)}
                className="text-amber-600 hover:text-amber-900 flex items-center gap-1 font-bold text-[10px] uppercase"
              >
                <X size={14} /> Show all trays
              </button>
            </div>
          )}

        </ListPageToolbar>

        <ListPageFilterStrip>
          <DateRangeFilter
            key={`${tab}-${pendingFilter}-${fromDate}-${toDate}`}
            showDate={!pendingTab}
            fromDate={!pendingTab ? fromDate : ""}
            toDate={!pendingTab ? toDate : ""}
            minDate={dateFilterDefaults.minDate}
            maxDate={dateFilterDefaults.maxDate}
            instantClientExtras
            searchVariant="quick"
            applyOnSearchEnter={false}
            extraFilters={extraFilters}
            searchValue={tempSearch}
            onSearchChange={setTempSearch}
            onReset={handleSearchReset}
            onApply={(data) => {
              if (pendingTab) return;
              setFromDate(String(data?.fromDate || "").slice(0, 10));
              setToDate(String(data?.toDate || "").slice(0, 10));
            }}
            onExtraFilterChange={(key, value) => {
              if (key === "pageView") handlePageViewChange(value);
              else if (key === "registerType") {
                setRegisterType(String(value ?? ""));
                setSelected(null);
              } else if (key === "pendingFilter") handlePendingFilterChange(value);
            }}
            searchPlaceholder={
              reportSummaryView
                ? "Search status or customer"
                : isReport
                  ? "Search tray code, type, or customer"
                  : !pendingTab
                    ? "Quick: #id, packing, item, type"
                    : "Search packing or item"
            }
            searchLabel="Quick Search"
          />
        </ListPageFilterStrip>

        <div className="flex-1 min-h-0 h-0 relative bg-white flex flex-col overflow-hidden isolate z-0">
          <DataTable
            key={`${tab}-${pendingFilter}-${reportView}-${reportFilter?.label || "all"}-${viewMode}`}
            headers={headers}
            data={filteredRows}
            loading={loading}
            viewMode={viewMode}
            selectedId={selected}
            onSelect={setSelected}
            getRowId={(r) => String(r.id)}
            allowCopy
            sortKey={sort.sortKey}
            sortDir={sort.sortDir}
            onSort={(key) => setSort((prev) => nextSortParams(prev, key))}
            onRowDoubleClick={(row) => {
              if (reportSummaryView) {
                openTraysForRow(row);
                return;
              }
              if (isReport || pending) return;
              openPackingForView(row);
            }}
            {...tableHotkeyProps}
          />
        </div>

        <AppListFooter
          shown={filteredRows.length}
          total={
            reportSummaryView ? summaryRows.length : rows.length
          }
          noun={
            reportSummaryView
              ? "summary rows"
              : reportTrayView
                ? "trays"
                : pending
                  ? "pending packings"
                  : "registered packings"
          }
          selected={selected}
          selectedRecord={selectedRow}
          selectionLabel={manageTraySelectionLabel}
          onClearSelection={() => setSelected(null)}
        />
      </div>

      <ManageTrayStartModal
        open={startOpen}
        onClose={() => setStartOpen(false)}
        onDone={() => {
          toast.success("Saved successfully.");
          void load();
        }}
        onStartPending={(row) => {
          setLinkRecord(row);
          setLinkModalOpen(true);
        }}
      />

      <ManageTrayLinkModal
        open={linkModalOpen}
        onClose={() => {
          setLinkModalOpen(false);
          setLinkRecord(null);
          setLinkReadOnly(false);
        }}
        record={linkRecord || selectedRow}
        readOnly={
          linkReadOnly ||
          (!linkRecord?.editRegister && !pending && isManageTrayInUse(linkRecord || selectedRow))
        }
        onSuccess={(data) => {
          const normPn = (v) => String(v ?? "").trim();
          const pn = normPn(data?.packing_number) || normPn(linkRecord?.packing_number || linkRecord?.id);
          const required = Number(data?.box_count) || 0;
          const linked = Number(data?.link_count) || 0;
          const complete = Boolean(data?.approved) || (required > 0 && linked >= required);
          toast.success(manageTrayRegisterHint(data));
          if (linkRecord?.editRegister || !pendingTab) {
            setTab(TABS.REGISTER);
            const regId = data?.register_id ?? data?.id ?? linkRecord?.register_id;
            setSelected(regId != null ? String(regId) : null);
          } else if (complete) {
            setTab(TABS.REGISTER);
            const regId = data?.register_id ?? data?.id;
            setSelected(regId != null ? String(regId) : null);
          } else {
            setTab(TABS.PENDING);
            setPendingFilter(PENDING_FILTER.PENDING);
            if (pn) restoreSelectedIdRef.current = pn;
            setSelected(pn ? String(pn) : null);
          }
          void load();
        }}
      />

      <DeleteModal
        item={deleteItem}
        onClose={() => setDeleteItem(null)}
        onSuccess={() => {
          load();
          setSelected(null);
        }}
        service={{
          delete: (recordId) =>
            deleteItem?._deleteRegisterEntry
              ? manageTrayService.delete({ register_id: recordId })
              : manageTrayService.delete({ packing_number: recordId, clear_links: true }),
        }}
        entityLabel={deleteItem?._deleteRegisterEntry ? "Register entry" : "Manage Tray links"}
        idKey={deleteItem?._deleteRegisterEntry ? "register_id" : "packing_number"}
        titleKey={deleteItem?._deleteRegisterEntry ? "id" : "packing_number"}
        moduleSlug="manage_tray"
        warningMessage={
          deleteItem?._deleteRegisterEntry
            ? "Removes this entry from the register list only. Trays and customer status stay unchanged."
            : "Clears live tray links on packing only. Register rows are not removed."
        }
      />
    </div>
  );
}
