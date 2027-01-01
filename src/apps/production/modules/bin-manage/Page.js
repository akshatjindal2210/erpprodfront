"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Clock, Edit3, Eye, Layers, List, Plus, Printer, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "react-toastify";
import { binManageService } from "@/apps/production/lib/services/binManage";
import { binLiveEntryTypeLabel, binManageBinsDisplay, binManageEndDisplay, binManageLocationDisplay, binManageQtyDisplay, binManageStartDisplay, binManageTypeLabel, binManageTypeTone } from "@/apps/production/lib/helpers/binManageHelper";
import BinManageStartModal from "@/apps/production/modules/bin-manage/BinManageStartModal";
import BinManageViewDrawer from "@/apps/production/modules/bin-manage/BinManageViewDrawer";
import RootCardScanModal from "@/apps/production/modules/production-entry/RootCardScanModal";
import { printFromBackendHtml } from "@/apps/ims/lib/utils/printHtmlDocument";
import { IMS_LIST_PAGE_SHELL } from "@/ui/common/list/listPageShellClasses";
import AppListFooter, { ListFooterColorLegend, ListPageFooterContextStrip } from "@/ui/common/list/listPageFooter";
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
import DataTable from "@/ui/primitives/DataTable";
import DeleteModal from "@/ui/common/modals/DeleteModal";
import { auditPair } from "@/platform/utils/list/auditListUi";

const MOD = "production_bin_manage";
const TABS = { PENDING: "pending", REGISTER: "register" };
const PENDING_FILTER = { PENDING: "pending", REPORT: "report", BIN: "bin", PROCESS: "process" };
const VIEW = { PENDING: "pending", REPORT: "report", BIN: "bin", PROCESS: "process" };
const PENDING_COLOR_LEGEND = [
  { label: "Bin attached", barColor: "#10b981" },
  { label: "No bin", barColor: "#f43f5e" },
];
const REPORT_VIEWS = { SUMMARY: "summary", BINS: "bins" };
// The shared delete dialog calls service.delete(); Root Cards use their own endpoint.
const ROOT_CARD_DELETE_SERVICE = { delete: (id) => binManageService.deleteRootCard(id) };
// Negative ids identify the Root Card itself, whether or not it has a bin.
const ROOT_CARD_COMPLETE_SERVICE = {
  delete: (id) => binManageService.batch({ type: "complete", lines: [{ end_bin: -Number(id) }] }),
};
const TYPE_OPTIONS = [
  { label: "All types", value: "" },
  { label: "Assign", value: "assign" },
  { label: "Transfer", value: "transfer" },
  { label: "Relieve", value: "relieve" },
  { label: "Location", value: "location" },
  { label: "Handover", value: "handover" },
  { label: "Complete", value: "complete" },
];

const cell = (v) => <span className="text-[10px] text-slate-700 truncate block">{v || "—"}</span>;
const mono = (v) => (
  <span className="font-mono font-bold text-slate-800 text-[10px] tracking-tight truncate block">{v || "—"}</span>
);
const num = (v) => Number(v) || 0;
const processKey = (r) => (r?.run_proc != null ? String(r.run_proc) : "none");
/** Column headings of Process Report. */
const PROCESS_REPORT_HEADINGS = { process: "Process", jc: "Job Card", qty: "Qty" };

export default function BinManagePage() {
  const canAccess = useCanAccess();
  const viewAccess = useMemo(() => canAccess(MOD, "view"), [canAccess]);
  const dateFilterDefaults = useViewDateFilterDefaults(viewAccess);

  const [tab, setTab] = useState(TABS.PENDING);
  const [registerView, setRegisterView] = useState("roots");
  const pendingTab = tab === TABS.PENDING;
  // Register lists every saved Root Card; Movements keeps the movement history.
  const rootRegister = tab === TABS.REGISTER && registerView === "roots";
  const movementRegister = tab === TABS.REGISTER && registerView === "movements";
  const [pendingFilter, setPendingFilter] = useState(PENDING_FILTER.PENDING);
  const binReport = pendingTab && pendingFilter === PENDING_FILTER.BIN;
  const processReport = pendingTab && pendingFilter === PENDING_FILTER.PROCESS;
  const isReport = pendingTab && pendingFilter !== PENDING_FILTER.PENDING;
  const pending = pendingTab && !isReport;
  const [reportView, setReportView] = useState(REPORT_VIEWS.SUMMARY);
  const [reportFilter, setReportFilter] = useState(null);
  const [viewMode, handleViewMode] = useViewMode();
  const [rows, setRows] = useState([]);
  const [reportSummary, setReportSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tempSearch, setTempSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [sort, setSort] = useState({ sortKey: "created_at", sortDir: "desc" });
  const [selected, setSelected] = useState(null);
  const [startOpen, setStartOpen] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [viewOnly, setViewOnly] = useState(false);
  const [viewItem, setViewItem] = useState(null);
  const [viewKind, setViewKind] = useState("register");
  const [deleteItem, setDeleteItem] = useState(null);
  const [completeItem, setCompleteItem] = useState(null);
  const [editRootId, setEditRootId] = useState(null);
  const [printing, setPrinting] = useState(false);
  const [fromDate, setFromDate] = useState(dateFilterDefaults.from);
  const [toDate, setToDate] = useState(dateFilterDefaults.to);
  const loadSeqRef = useRef(0);

  useEffect(() => {
    if (!dateFilterDefaults.from && !dateFilterDefaults.to) return;
    setFromDate(dateFilterDefaults.from);
    setToDate(dateFilterDefaults.to);
  }, [dateFilterDefaults.from, dateFilterDefaults.to]);

  const processJcView = processReport && Boolean(reportFilter?.process) && !reportFilter?.pjobcardno;
  const summaryRows = useMemo(() => {
    // Process Report uses the same open Root Card list: first processes, then job cards of one process.
    if (processReport) {
      const qtyOf = (r) => num(r.qty);
      if (processJcView) {
        const jobs = new Map();
        for (const r of rows) {
          if (processKey(r) !== reportFilter.process) continue;
          const pjobcardno = r.pjobcardno || "__none__";
          const id = `jc-${reportFilter.process}-${pjobcardno}`;
          const job = jobs.get(id) || {
            id,
            status: reportFilter.label || r.run_proc_name || "Process",
            process: reportFilter.process,
            pjobcardno,
            jc: r.pjobcardno || "No JC",
            qty: 0,
          };
          job.qty += qtyOf(r);
          jobs.set(id, job);
        }
        return [...jobs.values()].sort((a, b) => String(a.jc).localeCompare(String(b.jc)));
      }
      const processes = new Map();
      let totalQty = 0;
      for (const r of rows) {
        const process = processKey(r);
        const status = r.run_proc_name || (process === "none" ? "No process" : process);
        const row = processes.get(process) || { id: `process-${process}`, status, process, qty: 0 };
        row.qty += qtyOf(r);
        totalQty += qtyOf(r);
        processes.set(process, row);
      }
      return [
        { id: "total", status: "Total", qty: totalQty },
        ...[...processes.values()].sort((a, b) => a.status.localeCompare(b.status)),
      ];
    }
    const s = reportSummary;
    if (!s) return [];
    // Root Card statuses and counts are calculated by the backend.
    if (!binReport) return Array.isArray(s.summary) ? s.summary : [];
    return [
      { id: "total", status: "Total", count: num(s.total_count), pool: "all" },
      { id: "vacant", status: "Vacant", count: num(s.vacant_count), pool: "vacant" },
      { id: "occupied", status: "Occupied", count: num(s.occupied_count), pool: "occupied" },
      // JC level — occupied bins per job card (IMS Tray summary per-customer style)
      ...(Array.isArray(s.by_jc) ? s.by_jc : []).map((r) => ({
        id: `jc-${r.pjobcardno || "__none__"}`,
        status: "Occupied",
        jc: r.pjobcardno || "No JC",
        count: num(r.count),
        pool: "occupied",
        pjobcardno: r.pjobcardno || "__none__",
      })),
    ];
  }, [reportSummary, binReport, processReport, processJcView, reportFilter, rows]);

  const reportSummaryView = isReport && reportView === REPORT_VIEWS.SUMMARY;
  const reportDetailsView = isReport && reportView === REPORT_VIEWS.BINS;
  const reportBinsView = binReport && reportDetailsView;
  const rootList = (reportDetailsView && !binReport) || pending || rootRegister;
  const tableSource = useMemo(() => {
    if (reportSummaryView) return summaryRows;
    if (processReport && reportFilter?.process) {
      return rows.filter((r) => processKey(r) === reportFilter.process
        && (!reportFilter.pjobcardno || (r.pjobcardno || "__none__") === reportFilter.pjobcardno));
    }
    return rows;
  }, [reportSummaryView, summaryRows, processReport, reportFilter, rows]);

  const load = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    try {
      let nextRows = [];
      let nextSummary = null;

      if (processReport) {
        const res = await binManageService.reportBins({ page: 1, limit: 2000, pool: "all" });
        nextRows = (Array.isArray(res?.data) ? res.data : []).filter((r) => !r.closed);
      } else if (isReport) {
        const summaryRes = await binManageService.reportSummary(binReport);
        nextSummary = summaryRes?.data || null;
        if (reportView === REPORT_VIEWS.BINS) {
          const ledgerRes = await binManageService.reportBins({
            page: 1,
            limit: 2000,
            byBin: binReport,
            pool: reportFilter?.pool || "all",
            pjobcardno: reportFilter?.pjobcardno || null,
            search: null,
          });
          nextRows = Array.isArray(ledgerRes?.data) ? ledgerRes.data : [];
        }
      } else if (pendingTab) {
        const res = await binManageService.getPending({ page: 1, limit: 1000 });
        nextRows = Array.isArray(res?.data) ? res.data : [];
      } else if (rootRegister) {
        const res = await binManageService.reportBins({
          page: 1, limit: 2000, pool: "all", register: true,
          from_date: fromDate || null, to_date: toDate || null,
        });
        nextRows = Array.isArray(res?.data) ? res.data : [];
      } else {
        const res = await binManageService.getAll({
          page: 1,
          limit: 1000,
          filters: {
            type: typeFilter || null,
            from_date: fromDate || null,
            to_date: toDate || null,
          },
        });
        nextRows = Array.isArray(res?.data) ? res.data : [];
      }

      // Ignore stale responses (e.g. Pending fetch finishing after switch to Register)
      if (seq !== loadSeqRef.current) return;

      setRows(nextRows);
      setReportSummary(nextSummary);
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      toast.error(err?.message || "Failed to load");
      setRows([]);
      if (isReport) setReportSummary(null);
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [pendingTab, isReport, binReport, processReport, rootRegister, reportView, reportFilter, fromDate, toDate, typeFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setSelected(null);
  }, [tempSearch]);

  useEffect(() => {
    const liveList = reportSummaryView || rootList || reportBinsView;
    setSort({
      sortKey: reportBinsView ? "id" : liveList ? (reportSummaryView ? "code" : "id") : "created_at",
      sortDir: reportBinsView || reportSummaryView ? "asc" : "desc",
    });
  }, [tab, pendingFilter, reportView, reportSummaryView, rootList, reportBinsView]);

  const filtered = useMemo(() => {
    const searched = applyClientSearch(tableSource, tempSearch, {
      getParts: (r) =>
        reportSummaryView
          ? [r.status, r.jc, processReport ? r.qty : r.count, r.pool]
          : rootList || reportBinsView
            ? [
                r.id,
                r.rootcode,
                r.code,
                r.machine_name,
                r.rm_code,
                r.lot,
                r.pjobcardno,
                r.item_code,
                r.itemdcode,
                r.entrytype,
                binLiveEntryTypeLabel(r.entrytype),
                r.ref,
                r.qty,
                r.kg,
                r.location_no,
                binManageLocationDisplay(r),
                reportBinsView
                  ? r.occupied ? "occupied" : "vacant"
                  : r.rootstatus,
              ]
            : [
                r.id,
                r.type,
                binManageTypeLabel(r.type),
                r.start_bin,
                r.end_bin,
                binManageBinsDisplay(r),
                binManageQtyDisplay(r),
                r.id != null ? `#${r.id}` : null,
                r.maccode,
                binManageLocationDisplay(r),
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
  }, [tableSource, tempSearch, sort, reportSummaryView, rootList, reportBinsView, processReport]);

  const selectedRow = useMemo(
    () => filtered.find((r) => String(r.id) === String(selected)) ?? null,
    [filtered, selected]
  );
  const getSelectedRow = useCallback(
    () => filtered.find((r) => String(r.id) === String(selected)) ?? null,
    [filtered, selected]
  );

  const canDeleteSelection = useMemo(
    () => rootRegister
      ? canAccess(MOD, "delete").allowed && Boolean(selectedRow && Number(selectedRow.id) > 0)
      : movementRegister &&
      canAccess(MOD, "delete").allowed &&
      Boolean(selectedRow && Number(selectedRow?.id) > 0 && !selectedRow?.is_deleted) &&
      !(Number(selectedRow?.bindocno) > 0), // Production Entry ledger rows — change from PE
    [selectedRow, movementRegister, rootRegister, canAccess]
  );
  const canEditSelection = useMemo(
    () => rootRegister
      ? canAccess(MOD, "edit").allowed && Boolean(selectedRow && Number(selectedRow.id) > 0 && !selectedRow.closed)
      : movementRegister &&
      canAccess(MOD, "edit").allowed &&
      Boolean(selectedRow && Number(selectedRow?.id) > 0 && !selectedRow?.is_deleted) &&
      !(Number(selectedRow?.bindocno) > 0), // Production Entry ledger rows — change from PE
    [selectedRow, movementRegister, rootRegister, canAccess]
  );

  const selectionLabel = useCallback(
    (r) => {
      if (reportSummaryView) return `Selected: ${r?.jc || r?.status || "—"} · ${num(processReport ? r?.qty : r?.count)}`;
      if (reportBinsView) return `Selected: ${r?.code || "—"} · ${r?.pjobcardno || "—"} · ${r?.occupied ? "Occupied" : "Vacant"}`;
      if (rootList) {
        return `Selected: ${r?.rootcode || "—"} · ${r?.pjobcardno || "—"}${r?.rootstatus ? ` · ${r.rootstatus}` : ""}`;
      }
      const bin = binManageBinsDisplay(r) || "—";
      return `Selected: #${r?.id ?? "—"} · ${binManageTypeLabel(r?.type)} · ${bin}${r?.pjobcardno ? ` · ${r.pjobcardno}` : ""}`;
    },
    [reportSummaryView, rootList, reportBinsView, processReport]
  );

  const handleTabChange = useCallback((nextTab) => {
    setTempSearch("");
    setSelected(null);
    // Keep the current data when the selected tab is already open.
    if (nextTab === tab && !isReport) return;
    loadSeqRef.current += 1;
    setRows([]);
    setReportSummary(null);
    setTab(nextTab);
    setPendingFilter(PENDING_FILTER.PENDING);
    setReportView(REPORT_VIEWS.SUMMARY);
    setReportFilter(null);
    if (nextTab === TABS.REGISTER) setTypeFilter("");
  }, [tab, isReport]);

  const handlePageViewChange = useCallback((next) => {
    const nextFilter = Object.values(PENDING_FILTER).includes(next) ? next : PENDING_FILTER.PENDING;
    if (pendingTab && nextFilter === pendingFilter) return;
    loadSeqRef.current += 1;
    setRows([]);
    setReportSummary(null);
    setTempSearch("");
    setSelected(null);
    setReportView(REPORT_VIEWS.SUMMARY);
    setReportFilter(null);
    setTab(TABS.PENDING);
    setPendingFilter(nextFilter);
  }, [pendingTab, pendingFilter]);

  const viewValue = pendingTab ? pendingFilter : "";

  const handlePendingFilterChange = useCallback(
    (next) => {
      const view = next === VIEW.REPORT ? VIEW.REPORT : VIEW.PENDING;
      if (pendingTab && view === viewValue) return;
      setTempSearch("");
      setSelected(null);
      setReportView(REPORT_VIEWS.SUMMARY);
      setReportFilter(null);
      setTab(TABS.PENDING);
      setPendingFilter(view === VIEW.REPORT ? PENDING_FILTER.REPORT : PENDING_FILTER.PENDING);
    },
    [pendingTab, viewValue]
  );

  const handleSearchReset = useCallback(() => {
    setTempSearch("");
    setSelected(null);
    setFromDate(dateFilterDefaults.from || "");
    setToDate(dateFilterDefaults.to || "");
    if (pendingTab) setPendingFilter(PENDING_FILTER.PENDING);
    else setTypeFilter("");
    setReportView(REPORT_VIEWS.SUMMARY);
    setReportFilter(null);
  }, [pendingTab, dateFilterDefaults.from, dateFilterDefaults.to]);

  const openBinsForRow = useCallback((row) => {
    if (!row) return;
    // Process Report: process → its job cards → Root Cards of that job card.
    if (processReport && row.process && !row.pjobcardno) {
      setReportFilter({ process: row.process, label: row.status });
      setReportView(REPORT_VIEWS.SUMMARY);
      setSelected(null);
      setTempSearch("");
      return;
    }
    setReportFilter({
      pool: row.pool || "all",
      pjobcardno: row.pjobcardno || null,
      process: row.process || null,
      label: row.jc ? `${row.status} · ${row.jc}` : row.status,
    });
    setReportView(REPORT_VIEWS.BINS);
    setSelected(null);
    setTempSearch("");
  }, [processReport]);

  const handleReportViewChange = useCallback(
    (next) => {
      if (next === REPORT_VIEWS.BINS && selectedRow && reportSummaryView) {
        openBinsForRow(selectedRow);
        return;
      }
      setReportView(next || REPORT_VIEWS.SUMMARY);
      setReportFilter(null);
      setSelected(null);
      setTempSearch("");
    },
    [selectedRow, reportSummaryView, openBinsForRow]
  );

  const openAdd = useCallback(() => {
    setViewOnly(false);
    setEditItem(null);
    setStartOpen(true);
  }, []);

  const openEdit = useCallback((row) => {
    if (rootRegister && row?.id) {
      if (row.closed) {
        toast.info("A completed Root Card cannot be edited.");
        return;
      }
      setEditRootId(Number(row.id));
      return;
    }
    if (!movementRegister) {
      toast.info("Open Register → Movements to edit a movement.");
      return;
    }
    if (!row?.id) {
      toast.info("Select a row to edit.");
      return;
    }
    setViewOnly(false);
    setEditItem(row);
    setStartOpen(true);
  }, [movementRegister, rootRegister]);

  // Reprint the selected saved Root Card with its existing code.
  const reprintRootCard = async () => {
    if ((!rootRegister && !pending) || !selectedRow?.id || printing) return;
    setPrinting(true);
    try {
      const res = await binManageService.printRootCard(selectedRow.id);
      const data = res?.data;
      if (!data?.html || !printFromBackendHtml(data.html, { title: data.print_title || "ROOT CARD" })) {
        toast.error("Could not open the Root Card.");
      }
    } catch (err) {
      toast.error(err?.message || "Could not print the Root Card.");
    } finally {
      setPrinting(false);
    }
  };

  const openView = useCallback(
    (row) => {
      if (!row?.id) {
        toast.info("Select a row to view.");
        return;
      }
      setSelected(String(row.id));
      if (reportSummaryView) {
        openBinsForRow(row);
        return;
      }
      // Live Pending / Report bins → ViewDrawer; Register → same StartModal as Edit (readOnly)
      if (rootList || reportBinsView) {
        setViewKind(pending ? "pending" : "bins");
        setViewItem(row);
        return;
      }
      setViewOnly(true);
      setEditItem(row);
      setStartOpen(true);
    },
    [pending, reportBinsView, rootList, reportSummaryView, openBinsForRow]
  );

  const canViewSelection = useMemo(
    () => Boolean(selectedRow && Number(selectedRow?.id) > 0) && !reportSummaryView,
    [selectedRow, reportSummaryView]
  );

  const { openNewModal, tableHotkeyProps } = useListDrawerHotkeys({
    module: MOD,
    modalOpen: startOpen || !!deleteItem || !!completeItem || !!viewItem || editRootId != null,
    selectedId: selected,
    getSelectedRow,
    openAdd,
    openEdit,
    canEditSelection: useCallback(() => canEditSelection, [canEditSelection]),
    openDelete: useCallback((row) => {
      if (rootRegister && row) setDeleteItem({ ...row, deleteRootCard: true });
      else if (movementRegister) setDeleteItem(row);
    }, [movementRegister, rootRegister]),
    canDeleteSelection: useCallback(() => canDeleteSelection, [canDeleteSelection]),
  });

  const registerHeaders = useMemo(
    () => [
      // prod_bin_transaction columns only (inbin/outbin shown as bin code)
      [
        "Doc No",
        "id",
        (v) => mono(v != null ? String(v) : null),
        { width: "80px", fixed: true, copyValue: (r) => (r?.id != null ? String(r.id) : "") },
      ],
      [
        "Type",
        "type",
        (v) => (
          <span className={`px-2 py-0.5 text-[9px] font-black uppercase border ${binManageTypeTone(v)}`}>
            {binManageTypeLabel(v)}
          </span>
        ),
        { width: "88px", fixed: true, copyValue: (r) => binManageTypeLabel(r?.type) },
      ],
      [
        "In Bin",
        "start_bin",
        (_v, row) => mono(binManageStartDisplay(row) || row?.data?.start_code || row?.inbin),
        { width: "120px", copyValue: (r) => String(binManageStartDisplay(r) || r?.data?.start_code || r?.inbin || "") },
      ],
      [
        "Out Bin",
        "end_bin",
        (_v, row) => mono(binManageEndDisplay(row) || row?.data?.end_code || row?.outbin),
        { width: "120px", copyValue: (r) => String(binManageEndDisplay(r) || r?.data?.end_code || r?.outbin || "") },
      ],
      ["Job Card", "pjobcardno", (v) => mono(v), { width: "110px" }],
      ["Machine", "maccode", (v) => cell(v != null ? String(v) : null), { width: "80px" }],
      [
        "Qty",
        "qty",
        (v) => (
          <span className="text-[10px] font-bold tabular-nums text-slate-800">
            {v != null && v !== "" ? num(v).toLocaleString() : "—"}
          </span>
        ),
        { width: "80px", copyValue: (r) => (r?.qty != null ? String(num(r.qty)) : "") },
      ],
      [
        "Qty (kg)",
        "kg",
        (v) =>
          Number(v) > 0 ? (
            <span className="text-[10px] font-semibold tabular-nums text-indigo-600">{Number(v)} kg</span>
          ) : (
            cell(null)
          ),
        { width: "90px", copyValue: (r) => (Number(r?.kg) > 0 ? String(Number(r.kg)) : "") },
      ],
      ["Remark", "remark", cell, { width: "200px" }],
      ...auditPair("Created", "created_by", "created_at"),
      ...auditPair("Updated", "updated_by", "updated_at", { hideUnlessNameKey: "updated_by" }),
    ],
    []
  );

  const summaryHeaders = useMemo(
    () => [
      [
        processReport ? PROCESS_REPORT_HEADINGS.process : "Status",
        "status",
        (v, row) => (
          <span
            className={`px-2 py-0.5 text-[9px] font-black uppercase border ${
              processReport && row.process
                ? "bg-indigo-50 text-indigo-700 border-indigo-100"
                : v === "Vacant" || v === "Inactive"
                ? "bg-emerald-50 text-emerald-700 border-emerald-100"
                : v === "Occupied" || v === "Active" || v === "Awaiting qty"
                  ? "bg-amber-50 text-amber-800 border-amber-200"
                  : "bg-slate-50 text-slate-700 border-slate-200"
            }`}
          >
            {v || "—"}
          </span>
        ),
        { width: processReport ? "200px" : "130px", copyValue: (r) => r.status || "" },
      ],
      [
        processReport ? PROCESS_REPORT_HEADINGS.jc : "Job Card",
        "jc",
        (v) =>
          v ? (
            <span className={`font-mono font-bold text-[10px] ${v === "No JC" ? "text-slate-400" : "text-slate-800"}`}>{v}</span>
          ) : (
            <span className="text-[10px] font-bold uppercase text-slate-400">All</span>
          ),
        { width: "160px", copyValue: (r) => r?.jc || "All" },
      ],
      [
        processReport ? PROCESS_REPORT_HEADINGS.qty : binReport ? "Bins" : "Root Cards",
        processReport ? "qty" : "count",
        (v) => (
          <span className="font-black text-indigo-700 bg-indigo-50 px-2 py-0.5 border border-indigo-100 text-[11px] tabular-nums">
            {num(v).toLocaleString()}
          </span>
        ),
        { width: "90px" },
      ],
    ],
    [binReport, processReport]
  );

  const binsHeaders = useMemo(
    () => [
      ["Root Card", "rootcode", (v) => mono(v), { width: "170px", copyValue: (r) => r.rootcode || "" }],
      ["Bin", "code", (v) => mono(v), { width: "120px", copyValue: (r) => r.code || "" }],
      [
        "Status",
        "rootstatus",
        (v) => (
          <span
            className={`px-2 py-0.5 text-[9px] font-black uppercase border ${
              v === "Active" || v === "Awaiting qty"
                ? "bg-amber-50 text-amber-800 border-amber-200"
                : "bg-emerald-50 text-emerald-700 border-emerald-100"
            }`}
          >
            {v || "—"}
          </span>
        ),
        { width: "130px", copyValue: (r) => r?.rootstatus || "" },
      ],
      [
        "Job Card",
        "pjobcardno",
        (v) => <span className="font-mono font-bold text-slate-800 text-[10px]">{v || "—"}</span>,
        { width: "120px" },
      ],
      ["Machine", "machine_name", (v) => cell(v), { width: "110px", copyValue: (r) => r.machine_name || "" }],
      ["MRN UID", "rm_code", (v) => mono(v), { width: "130px", copyValue: (r) => r.rm_code || "" }],
      ["Lot", "lot", (v) => cell(v), { width: "70px", copyValue: (r) => (r.lot != null ? String(r.lot) : "") }],
      ["Item Code", "item_code", (v) => mono(v), { width: "120px", copyValue: (r) => r.item_code || "" }],
      ["Entry Type", "entrytype", (v) => cell(v ? binLiveEntryTypeLabel(v) : null), { width: "100px", copyValue: (r) => r?.entrytype ? binLiveEntryTypeLabel(r.entrytype) : "" }],
      [
        "Qty",
        "qty",
        (_v, row) =>
          Number(row?.qty) > 0 ? (
            <span className="text-[10px] font-bold tabular-nums text-slate-800 cursor-help" title={row.qty_tip || undefined}>
              {num(row.qty).toLocaleString()}
            </span>
          ) : (
            cell(null)
          ),
        { width: "90px", copyValue: (r) => (Number(r?.qty) > 0 ? String(Number(r.qty)) : "") },
      ],
      [
        "Qty (kg)",
        "kg",
        (_v, row) =>
          Number(row?.kg) > 0 ? (
            <span className="text-[10px] font-semibold tabular-nums text-indigo-600 cursor-help" title={row.kg_tip || undefined}>
              {Number(row.kg)} kg
            </span>
          ) : (
            cell(null)
          ),
        { width: "100px", copyValue: (r) => (Number(r?.kg) > 0 ? `${Number(r.kg)} kg` : "") },
      ],
      [
        "Run Process",
        "run_proc_name",
        (_v, row) => {
          // production + transfer bins both carry PE run/next via ref
          if (!row?.pjobcardno) return cell(null);
          return cell(row.run_proc_name || (row.run_proc != null ? String(row.run_proc) : null));
        },
        {
          width: "130px",
          copyValue: (r) =>
            r?.pjobcardno ? r.run_proc_name || (r.run_proc != null ? String(r.run_proc) : "") : "",
        },
      ],
      [
        "Next Process",
        "next_proc_name",
        (_v, row) => {
          if (!row?.pjobcardno) return cell(null);
          return cell(row.next_proc_name || (row.next_proc != null ? String(row.next_proc) : null));
        },
        {
          width: "130px",
          copyValue: (r) =>
            r?.pjobcardno ? r.next_proc_name || (r.next_proc != null ? String(r.next_proc) : "") : "",
        },
      ],
      [
        "Location",
        "location_no",
        (_v, row) => cell(binManageLocationDisplay(row)),
        { width: "100px", copyValue: (r) => binManageLocationDisplay(r) || "" },
      ],
    ],
    []
  );

  // By Bin report: original bin columns, with the current Root Card.
  const reportBinHeaders = useMemo(() => {
    const col = (key) => binsHeaders.find((h) => h[1] === key);
    return [
      col("code"),
      col("rootcode"),
      [
        "Status",
        "occupied",
        (v) => (
          <span
            className={`px-2 py-0.5 text-[9px] font-black uppercase border ${
              v ? "bg-amber-50 text-amber-800 border-amber-200" : "bg-emerald-50 text-emerald-700 border-emerald-100"
            }`}
          >
            {v ? "Occupied" : "Vacant"}
          </span>
        ),
        { width: "100px", copyValue: (r) => (r?.occupied ? "Occupied" : "Vacant") },
      ],
      col("pjobcardno"),
      col("item_code"),
      col("qty"),
      col("kg"),
      col("run_proc_name"),
      col("next_proc_name"),
      col("location_no"),
    ];
  }, [binsHeaders]);

  const rootRegisterHeaders = useMemo(
    () => [
      // Root Card docno (prod_root_card.docno), shown first like in Movements.
      registerHeaders[0],
      ...binsHeaders,
      ...auditPair("Created", "userc", "datec"),
      ...auditPair("Updated", "usere", "datee", { hideUnlessNameKey: "usere" }),
    ],
    [binsHeaders, registerHeaders]
  );
  // Pending colors only the Bin cell: green = bin attached; red = no bin.
  const pendingHeaders = useMemo(
    () => binsHeaders.map((h) => (h[1] !== "code" ? h : [
      h[0],
      "code",
      (v, row) => (
        <span className={`inline-block max-w-full truncate px-2 py-0.5 font-mono text-[10px] font-bold border ${
          row.binid ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-rose-50 text-rose-700 border-rose-200"
        }`}>
          {row.binid ? v : "No bin"}
        </span>
      ),
      h[3],
    ])),
    [binsHeaders]
  );
  const headers = reportSummaryView ? summaryHeaders : reportBinsView ? reportBinHeaders : rootRegister ? rootRegisterHeaders : pending ? pendingHeaders : rootList ? binsHeaders : registerHeaders;

  const { exporting, handleExport, exportDisabled } = useListPageExport({
    moduleName: isReport
      ? reportDetailsView
        ? binReport ? "Material Handling Bins" : "Material Handling Root Cards"
        : processReport ? "Material Handling Process Summary" : binReport ? "Material Handling Bin Summary" : "Material Handling Root Card Summary"
      : pending
        ? "Material Handling Pending"
        : "Material Handling Register",
    rows: filtered,
    headers,
  });

  const extraFilters = useMemo(() => {
    // Register shows only its own filters; Pending and reports share the View selector.
    const filters = pendingTab ? [
      {
        label: "View",
        key: "pageView",
        value: viewValue,
        preserveOrder: true,
        variant: "quick",
        options: [
          { label: "Pending", value: VIEW.PENDING },
          { label: "Root Card Report", value: VIEW.REPORT },
          { label: "Bin Report", value: VIEW.BIN },
          { label: "Process Report", value: VIEW.PROCESS },
        ],
      },
    ] : [];
    if (movementRegister) {
      filters.push({
        label: "Type",
        key: "registerType",
        value: typeFilter,
        preserveOrder: true,
        variant: "quick",
        options: TYPE_OPTIONS,
      });
    }
    return filters;
  }, [pendingTab, movementRegister, viewValue, typeFilter]);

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
                    { id: REPORT_VIEWS.BINS, label: binReport ? "By Bin" : "Root Cards", icon: Layers },
                  ]}
                />
              ) : !pendingTab ? (
                <ImsSegmentedTabs
                  className="mr-2"
                  active={registerView}
                  onChange={(next) => {
                    if (next === registerView) return;
                    loadSeqRef.current += 1;
                    setRows([]);
                    setSelected(null);
                    setTempSearch("");
                    setRegisterView(next);
                  }}
                  tabs={[
                    { id: "roots", label: "Root Cards", icon: Layers },
                    { id: "movements", label: "Movements", icon: List },
                  ]}
                />
              ) : null
            }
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
                  action="view"
                  variant="outline"
                  label="View"
                  icon={Eye}
                  disabled={!canViewSelection || startOpen}
                  record={null}
                  onClick={() => openView(selectedRow)}
                  title="View selected row detail"
                  className={`${LIST_PAGE_ACTION_CLASS} px-3 sm:px-4 bg-white border-slate-300`}
                />
                {pending && (
                  <ActionButton
                    module={MOD}
                    action="add"
                    variant="outline"
                    label="Complete"
                    icon={CheckCircle2}
                    disabled={!canViewSelection || startOpen}
                    record={null}
                    onClick={() => selectedRow && setCompleteItem(selectedRow)}
                    title="Complete selected Root Card"
                    className={`${LIST_PAGE_ACTION_CLASS} px-3 sm:px-4 bg-white border-slate-300`}
                  />
                )}
                {(rootRegister || pending) && (
                  <ActionButton
                    module={MOD}
                    action="view"
                    variant="outline"
                    label="Print"
                    icon={Printer}
                    disabled={!canViewSelection || startOpen || printing}
                    record={null}
                    onClick={() => void reprintRootCard()}
                    title="Print selected Root Card"
                    className={`${LIST_PAGE_ACTION_CLASS} px-3 sm:px-4 bg-white border-slate-300`}
                  />
                )}
                {(rootRegister || movementRegister) && (
                  <ActionButton
                    module={MOD}
                    action="edit"
                    variant="outline"
                    label="Edit"
                    icon={Edit3}
                    disabled={!canEditSelection}
                    record={selectedRow}
                    onClick={() => openEdit(selectedRow)}
                    title={rootRegister ? "Edit selected Root Card" : "Edit selected register"}
                    className={`${LIST_PAGE_ACTION_CLASS} px-3 sm:px-4 bg-white border-slate-300`}
                  />
                )}
                {(rootRegister || movementRegister) && (
                  <ActionButton
                    module={MOD}
                    action="delete"
                    variant="danger"
                    label="Delete"
                    icon={Trash2}
                    disabled={!canDeleteSelection || startOpen}
                    onClick={() => selectedRow && setDeleteItem(rootRegister ? { ...selectedRow, deleteRootCard: true } : selectedRow)}
                    title={rootRegister ? "Permanently delete selected Root Card" : "Remove register entry"}
                    className={`${LIST_PAGE_ACTION_CLASS} px-3 sm:px-4`}
                  />
                )}

                {reportSummaryView && selectedRow ? (
                  <button
                    type="button"
                    onClick={() => openBinsForRow(selectedRow)}
                    className={`${LIST_PAGE_ACTION_CLASS} px-3 sm:px-4 border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 flex items-center gap-1.5`}
                  >
                    <Layers size={14} /> {binReport ? "View Bins" : processReport && !selectedRow?.pjobcardno && selectedRow?.process ? "View Job Cards" : "View Root Cards"}
                  </button>
                ) : null}

                <div className="hidden sm:block w-px h-6 bg-slate-300 mx-0.5 shrink-0" />

                <button
                  type="button"
                  onClick={() => void load()}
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
                disabled={loading || exportDisabled}
                exporting={exporting}
                onExport={handleExport}
              />
            }
          />
        </ListPageToolbar>

        <ListPageFilterStrip>
          <DateRangeFilter
            key={`${tab}-${registerView}-${pendingFilter}-${fromDate}-${toDate}`}
            showDate={!pendingTab}
            fromDate={!pendingTab ? fromDate || "" : ""}
            toDate={!pendingTab ? toDate || "" : ""}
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
              setSelected(null);
              setFromDate(String(data?.fromDate || "").slice(0, 10));
              setToDate(String(data?.toDate || "").slice(0, 10));
            }}
            onExtraFilterChange={(key, value) => {
              if (key === "pageView") handlePageViewChange(value);
              else if (key === "registerType") {
                setTypeFilter(String(value ?? ""));
                setSelected(null);
              } else if (key === "pendingFilter") handlePendingFilterChange(value);
            }}
            searchPlaceholder={
              reportSummaryView
                ? processReport ? (processJcView ? "JC…" : "Process…") : "Status, JC…"
                : rootList || reportBinsView
                  ? "Root Card, bin, JC…"
                  : "Root Card, bin, JC, type, remark…"
            }
            searchLabel="Quick Search"
          />
        </ListPageFilterStrip>

        <div className="flex-1 min-h-0 h-0 relative bg-white flex flex-col overflow-hidden isolate z-0">
          <DataTable
            key={`${tab}-${registerView}-${pendingFilter}-${reportView}-${reportFilter?.label || "all"}-${viewMode}`}
            headers={headers}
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
            onRowDoubleClick={(row) => {
              if (reportSummaryView) openBinsForRow(row);
              else openView(row);
            }}
            emptyMessage={
              reportBinsView
                ? "No bins found."
                : reportSummaryView
                ? binReport ? "No bin data." : "No Root Card data."
                : rootRegister
                  ? "No Root Cards found."
                  : pending
                    ? "No Root Cards awaiting qty."
                    : "No material movements yet."
            }
            {...tableHotkeyProps}
          />
        </div>

        <AppListFooter
          shown={filtered.length}
          total={reportSummaryView ? summaryRows.length : rows.length}
          noun={
            reportBinsView
              ? "bins"
              : reportSummaryView
              ? "summary rows"
              : reportDetailsView || rootRegister
                ? "Root Cards"
                : pending
                  ? "pending Root Cards"
                  : "register rows"
          }
          centerContent={pending ? <ListFooterColorLegend items={PENDING_COLOR_LEGEND} compact scrollStrip /> : null}
          // Show the summary drill-down filter in the footer, as in IMS lists.
          contextHint={
            (reportDetailsView || processJcView) && reportFilter ? (
              <ListPageFooterContextStrip
                tone="cyan"
                onClear={() => {
                  // One step back: Root Cards → job cards, job cards → processes.
                  if (processReport && reportFilter.process && reportFilter.pjobcardno) {
                    setReportFilter({ process: reportFilter.process, label: String(reportFilter.label || "").split(" · ")[0] });
                    setReportView(REPORT_VIEWS.SUMMARY);
                  } else {
                    setReportFilter(null);
                    setReportView(REPORT_VIEWS.SUMMARY);
                  }
                  setSelected(null);
                }}
                clearLabel={processReport ? "Back" : binReport ? "Show all bins" : "Show all Root Cards"}
              >
                {reportFilter.label}
              </ListPageFooterContextStrip>
            ) : null
          }
          selected={selected}
          selectedRecord={selectedRow}
          selectionLabel={selectionLabel}
          onClearSelection={() => setSelected(null)}
        />
      </div>

      <BinManageStartModal
        open={startOpen}
        editItem={editItem}
        readOnly={viewOnly}
        onClose={() => {
          setStartOpen(false);
          setEditItem(null);
          setViewOnly(false);
        }}
        onCreated={load}
        onDone={() => {
          toast.success(editItem?.id ? "Updated successfully." : "Saved successfully.");
          setEditItem(null);
          setViewOnly(false);
          const alreadyRegister = tab === TABS.REGISTER;
          // Ledger write → Register. Avoid stale load() with old Pending closure.
          loadSeqRef.current += 1;
          setRows([]);
          setTab(TABS.REGISTER);
          setPendingFilter(PENDING_FILTER.PENDING);
          setReportView(REPORT_VIEWS.SUMMARY);
          setReportFilter(null);
          if (alreadyRegister) void load();
        }}
      />

      <BinManageViewDrawer
        open={Boolean(viewItem)}
        row={viewItem}
        kind={viewKind}
        onClose={() => setViewItem(null)}
      />

      {editRootId != null && (
        <RootCardScanModal
          open
          editId={editRootId}
          onClose={() => setEditRootId(null)}
          onUpdated={() => {
            setEditRootId(null);
            void load();
          }}
        />
      )}

      {completeItem ? (
        <DeleteModal
          item={completeItem}
          onClose={() => setCompleteItem(null)}
          onSuccess={() => {
            setCompleteItem(null);
            setSelected(null);
            load();
          }}
          service={ROOT_CARD_COMPLETE_SERVICE}
          entityLabel="Root Card"
          title="Complete Root Card"
          tone="complete"
          confirmButtonLabel="Complete"
          confirmPrompt={`Complete Root Card "${completeItem.rootcode}"?`}
          warningMessage="The Root Card will move out of Pending and remain in the Register. Its attached bin will be freed."
          successMessage="Root Card completed."
        />
      ) : null}

      {deleteItem ? (
        <DeleteModal
          item={deleteItem}
          onClose={() => setDeleteItem(null)}
          onSuccess={() => {
            setDeleteItem(null);
            setSelected(null);
            load();
          }}
          service={deleteItem.deleteRootCard ? ROOT_CARD_DELETE_SERVICE : binManageService}
          entityLabel={deleteItem.deleteRootCard ? "Root Card" : "Material Handling register"}
          idKey="id"
          titleKey={deleteItem.deleteRootCard ? "rootcode" : "end_bin"}
          warningMessage={deleteItem.deleteRootCard
            ? "This permanently deletes the Root Card and frees its attached bin. This action cannot be undone."
            : "Removes the register log. Setup assign (qty 0) also clears the JC stamp on the bin when no other setup remains. Qty moves are not reversed."}
          moduleSlug={MOD}
        />
      ) : null}
    </div>
  );
}
