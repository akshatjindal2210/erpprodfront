"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Loader2, X, Minimize2, Maximize2, RefreshCcw, Edit3, Trash2, Copy, Eye, RefreshCw } from "lucide-react";
import { toast } from "react-toastify";
import { useSelector } from "react-redux";
import { useRouter } from "next/navigation";

import { taskService, StatCard, DeleteModal, useViewMode, usePersistedScroll, TABS, STAT_CARDS, COLOR_LEGEND, QUICK_FILTER_LABELS, FOOTER_SCOPE_SHORT, buildReportTaskListApiParams,
  applyReportDisplayTaskFilter, getRowMeta, getActiveStatKey, EmptyState, TaskCard, useReportFilters, getTaskDataTableRowClassName } from "@/apps/task/lib/common";

const FETCH_LIMIT = 1000;
const DISPLAY_CHUNK = 100;
import { categoryService } from "@/apps/task/lib/services/categoryApi";
import { extractList } from "@/apps/task/lib/helpers/utilHelper";
import { TASK_STATUSES, PRIORITIES, TASK_STATUS_CONFIG, PRIORITY_CONFIG } from "@/apps/task/lib/ui/common/Constants";
import { buildTaskDetailUrl } from "@/apps/task/lib/helpers/taskRouteHelper";
import { useListDrawerHotkeys } from "@/platform/hooks/list/useListDrawerHotkeys";

import { IMS_LIST_PAGE_SHELL } from "@/ui/common/list/listPageShellClasses";
import { ListPageToolbar, ListPageToolbarLayout } from "@/ui/common/list/ListPageToolbar";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import { useListPageExport } from "@/platform/hooks/list/useListPageExport";
import TaskListFooter, { ListPageFooterContextStrip, ListFooterColorLegend, consoleListSelectionLabel } from "@/apps/task/lib/ui/TaskListFooter";
import { appListFooterFromClientFilter } from "@/ui/common/list/listPageFooter";
import { applyTaskListQuickSearch } from "@/apps/task/lib/helpers/taskListQuickSearch";
import ImsSegmentedTabs from "@/ui/common/list/ImsSegmentedTabs";
import DataTable from "@/ui/primitives/DataTable";

import TaskModal from "@/apps/task/modules/tasks/TaskModal";
import { buildTaskListHeaders, buildTaskExportHeaders } from "@/apps/task/modules/tasks/taskListTableHeaders";

import { ReassignModal } from "../tasks/SubPageExtra";
import { canAccessTaskReport, getTaskHomePath } from "@/apps/task/lib/config/appConfig";
import { REPORT_FILTER_SS, clearSessionKeys, readQuickFilterSession, readSessionString, writeSessionString } from "@/apps/task/lib/helpers/taskListFilterSession";

const MODULE = "tasks";

export default function ReportPage({ reportPage }) {
  const currentUser = useSelector((state) => state.auth.user);
  const role = String(useSelector((state) => state.auth.role) || currentUser?.type || "").toLowerCase();
  const router = useRouter();

  useEffect(() => {
    const access = canAccessTaskReport(role, currentUser);
    if (access === false) {
      router.replace(`${getTaskHomePath(role)}?unauthorized=true`);
    }
  }, [role, currentUser, router]);

  // ── Original state ────────────────────────────────────────────────────────
  const [tasks,       setTasks]       = useState([]);
  const [loading,     setLoading]     = useState(true);
  const [totalItems,  setTotalItems]  = useState(0);
  const [viewMode,    handleViewMode] = useViewMode();
  const [stats,       setStats]       = useState({
    open_tasks: 0, updated_tasks: 0,
    total: 0, pending: 0, in_progress: 0, completed: 0,
    action_required: 0, creator_pending: 0,
    overdue: 0, new_today: 0, reminder: 0, upcoming_due: 0,
  });

  const [activeTab,      setActiveTab]      = useState(() =>
    readSessionString(REPORT_FILTER_SS.activeTab, "all"),
  );
  const [statusFilter,   setStatusFilter]   = useState(() =>
    readSessionString(REPORT_FILTER_SS.status, "All"),
  );
  const [priorityFilter, setPriorityFilter] = useState(() =>
    readSessionString(REPORT_FILTER_SS.priority, "All"),
  );
  const [categoryFilter, setCategoryFilter] = useState(() =>
    readSessionString(REPORT_FILTER_SS.category, "All"),
  );
  const [quickFilter,    setQuickFilter]    = useState(() =>
    readQuickFilterSession(REPORT_FILTER_SS.quick, "action_required"),
  );
  const [displayLimit, setDisplayLimit] = useState(DISPLAY_CHUNK);
  const [sortKey,        setSortKey]        = useState(() =>
    readSessionString(REPORT_FILTER_SS.sortKey, "task_id"),
  );
  const [sortDir,        setSortDir]        = useState(() =>
    readSessionString(REPORT_FILTER_SS.sortDir, "desc"),
  );
  const [tempSearch, setTempSearch] = useState(() =>
    readSessionString(REPORT_FILTER_SS.search, ""),
  );
  const [categoryOptions, setCategoryOptions] = useState([]);
  const cardScrollRef = useRef(null);
  const tableContainerRef = useRef(null);

  const [cloneTask,  setCloneTask]  = useState(null);
  const [selected,   setSelected]   = useState(null);
  const [modalOpen,  setModalOpen]  = useState(false);
  const [selfModal,  setSelfModal]  = useState(false);
  const [editTask,   setEditTask]   = useState(null);
  const [deleteTask, setDeleteTask] = useState(null);
  const [isFullScreen, setIsFullScreen] = useState(false);

  const {
    selectedAssignedBy,
    setSelectedAssignedBy,
    selectedDepartment,
    setSelectedDepartment,
    selectedDesignation,
    setSelectedDesignation,
    selectedUser,
    setSelectedUser,
    departmentsLists,
    filteredUsers,
    teamMemberOptions,
    assignedByOptions,
    departmentOptions,
    designationOptions,
    showDepartmentDropdown,
    showDesignationDropdown,
    showAssignedByDropdown,
    showTeamMemberDropdown,
    clearFilters,
  } = useReportFilters(currentUser);

  // Sync state to sessionStorage (Report keys — separate from Tasks)
  useEffect(() => {
    writeSessionString(REPORT_FILTER_SS.activeTab, activeTab);
    writeSessionString(REPORT_FILTER_SS.search, tempSearch);
    writeSessionString(REPORT_FILTER_SS.status, statusFilter);
    writeSessionString(REPORT_FILTER_SS.priority, priorityFilter);
    writeSessionString(REPORT_FILTER_SS.category, categoryFilter);
    writeSessionString(REPORT_FILTER_SS.quick, quickFilter || "");
    writeSessionString(REPORT_FILTER_SS.sortKey, sortKey);
    writeSessionString(REPORT_FILTER_SS.sortDir, sortDir);
  }, [activeTab, tempSearch, statusFilter, priorityFilter, categoryFilter, quickFilter, sortKey, sortDir]);

  useEffect(() => {
    categoryService.getViews({
      permission_module: "task_report",
      permission_action: "view",
      limit: 500,
    })
      .then((res) => {
        setCategoryOptions(extractList(res));
      })
      .catch(() => {
        setCategoryOptions([]);
      });
  }, []);

  // ── Fetch tasks ───────────────────────────────────────────────────────────
  const fetchTasks = useCallback(async () => {
    if (!currentUser?.id) {
      setTasks([]);
      setTotalItems(0);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const filterState = {
        activeTab,
        statusFilter,
        priorityFilter,
        categoryFilter,
        quickFilter,
        sortKey,
        sortDir,
        selectedAssignedBy,
        selectedDepartment,
        selectedDesignation,
        selectedUser,
      };
      const params = buildReportTaskListApiParams(filterState, currentUser, {
        page: 1,
        limit: FETCH_LIMIT,
      });

      const res       = await taskService.getAll(params);
      const raw       = res.data?.data?.items ?? res.data?.data ?? res.data ?? [];
      const safeTasks = Array.isArray(raw) ? raw : [];
      setTasks(safeTasks);
      setTotalItems(res.data?.data?.total ?? res.data?.total ?? safeTasks.length);
      if (res.data?.data?.stats) setStats(res.data.data.stats);
    } catch (err) {
      if (err?.response?.status === 401) return;
      if (err?.response?.status === 403) {
        router.replace(`${getTaskHomePath(role)}?unauthorized=true`);
        return;
      }
      toast.error(err.response?.data?.message || "Failed to load tasks");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, priorityFilter, categoryFilter, sortKey, sortDir, activeTab, quickFilter, selectedAssignedBy, selectedDepartment, selectedDesignation, selectedUser, currentUser, router, role]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  useEffect(() => {
    setDisplayLimit(DISPLAY_CHUNK);
    setSelected(null);
  }, [tempSearch, statusFilter, priorityFilter, categoryFilter, quickFilter, activeTab, sortKey, sortDir, selectedAssignedBy, selectedDepartment, selectedDesignation, selectedUser]);

  const scopedTasks = useMemo(() => {
    return applyReportDisplayTaskFilter(tasks, { statusFilter, quickFilter });
  }, [tasks, statusFilter, quickFilter]);

  const displayTasks = useMemo(
    () => applyTaskListQuickSearch(scopedTasks, tempSearch),
    [scopedTasks, tempSearch],
  );

  const visibleTasks = useMemo(
    () => displayTasks.slice(0, displayLimit),
    [displayTasks, displayLimit],
  );

  // ── Derived UI ────────────────────────────────────────────────────────────
  /** Infinite scroll pages the loaded client slice (fetch cap). Footer must not claim more than loaded. */
  const displayCount = displayTasks.length;
  const serverTotal = Number(totalItems) || 0;
  const hasMore = visibleTasks.length < displayTasks.length;
  const hasFilter =
    Boolean(String(tempSearch || "").trim()) ||
    statusFilter !== "All" ||
    priorityFilter !== "All" ||
    categoryFilter !== "All" ||
    !!quickFilter ||
    !!selectedAssignedBy ||
    !!selectedDepartment ||
    !!selectedUser;

  const footerClientFilter = useMemo(
    () =>
      appListFooterFromClientFilter({
        tempSearch,
        sourceRows: scopedTasks,
        filteredRows: displayTasks,
      }),
    [tempSearch, scopedTasks, displayTasks],
  );
  const activeStatKey = getActiveStatKey(quickFilter, statusFilter, activeTab);

  const handleLoadMore = useCallback(() => {
    if (!loading && hasMore) setDisplayLimit((n) => n + DISPLAY_CHUNK);
  }, [loading, hasMore]);

  const activeFilterLabel = useMemo(() => {
    if (quickFilter)                            return QUICK_FILTER_LABELS[quickFilter];
    if (statusFilter && statusFilter !== "All") return QUICK_FILTER_LABELS[statusFilter];
    return null;
  }, [quickFilter, statusFilter]);

  const footerScopeLabel = useMemo(() => {
    if (quickFilter && FOOTER_SCOPE_SHORT[quickFilter]) return FOOTER_SCOPE_SHORT[quickFilter];
    if (statusFilter && statusFilter !== "All" && FOOTER_SCOPE_SHORT[statusFilter]) {
      return FOOTER_SCOPE_SHORT[statusFilter];
    }
    return activeFilterLabel;
  }, [quickFilter, statusFilter, activeFilterLabel]);

  const statCardCls = (key) => activeStatKey === key ? "shadow-[0_8px_16px_-4px_rgba(0,0,0,0.15)] -translate-y-0.5" : "hover:shadow-sm hover:scale-[1.01]";

  // ── Filter helpers ────────────────────────────────────────────────────────
  const getDefaultQuickFilterForTab = () => "action_required";

  const clearAllFilters = () => {
    setQuickFilter(null); setStatusFilter("All");
    setPriorityFilter("All"); setCategoryFilter("All");
  };

  const handleStatClick = (key) => {
    setQuickFilter(null);
    setStatusFilter("All");
    setPriorityFilter("All");
    setCategoryFilter("All");
    if (key === "total")       { setQuickFilter("total"); return; }
    if (key === "pending")     { setStatusFilter("pending");     return; }
    if (key === "in_progress") { setStatusFilter("in_progress"); return; }
    if (key === "completed")   { setStatusFilter("completed");   return; }
    setQuickFilter(key);
  };

  const handleReset = () => {
    setTempSearch("");
    setSortKey("task_id");
    setSortDir("desc");
    clearAllFilters();
    setActiveTab("all");
    setQuickFilter(getDefaultQuickFilterForTab("all"));
    setSelected(null);
    setDisplayLimit(DISPLAY_CHUNK);
    clearFilters();
    clearSessionKeys(REPORT_FILTER_SS);
  };

  const clearActiveBannerFilter = () => {
    if (activeTab !== "all") setActiveTab("all");
    setQuickFilter(null);
    setStatusFilter("All");
  };

  // ── Modal helpers ─────────────────────────────────────────────────────────
  const openEditModal = useCallback((task) => {
    if (!task) return;
    if (task.task_type === "self") { setEditTask(task); setSelfModal(true); }
    else { setEditTask(task); setModalOpen(true); }
  }, []);
  const closeAssignModal = () => { setModalOpen(false); setEditTask(null); };
  const closeSelfModal   = () => { setSelfModal(false); setEditTask(null); };

  const handleClone = useCallback((task) => {
    if (!task) return;
    setCloneTask({ ...task, status: "pending", completed_at: null });
  }, []);

  const navigateToTask = useCallback((task) => {
    if (!task?.task_id) return;
    router.push(buildTaskDetailUrl(task.task_id, { report: true }), { scroll: false });
  }, [router]);

  // State for modal
  const [reassignModalOpen, setReassignModalOpen] = useState(false);
  const [selectedTaskForReassign, setSelectedTaskForReassign] = useState(null);
  const [loadingReassign, setLoadingReassign] = useState(false);

  // Example submit handler
  const handleReassignSubmit = async ({ reassign_to }) => {
    if (!selectedTaskForReassign) return;

    setLoadingReassign(true);
    try {
      await taskService.reassignTask(selectedTaskForReassign.task_id, { old: selectedUser, new: reassign_to });
      setReassignModalOpen(false);
      setSelectedTaskForReassign(null);
      toast.success("Task reassigned successfully");
      fetchTasks();
    } catch (error) {
      toast.error("Failed to reassign task", error);
    } finally {
      setLoadingReassign(false);
    }
  };

  const handleOpenReassignModal = useCallback((task) => {
    setSelectedTaskForReassign(task);
    setReassignModalOpen(true);
  }, []);

  
  // Table Full Screen Mode
  const toggleFullScreen = () => {
    if (!isFullScreen) {
      if (tableContainerRef.current?.requestFullscreen) {
        tableContainerRef.current.requestFullscreen();
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  // Listen for Esc key or closing fullscreen
  useEffect(() => {
    const handler = () => setIsFullScreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", handler);
    return () => document.removeEventListener("fullscreenchange", handler);
  }, []);

  usePersistedScroll(cardScrollRef, "reportCardScrollTop", viewMode === "card");

  
  const onDepartmentChange = (id) => {
    setSelectedDepartment(id);
    setSelectedUser("");
  };

  const tabItems = useMemo(
    () => TABS.map((tab) => ({ id: tab.key, label: tab.label, icon: tab.icon })),
    [],
  );

  const handleFilterApply = (data = {}) => {
    if (data.status !== undefined) {
      setStatusFilter(data.status || "All");
      setQuickFilter(null);
    }
    if (data.priority !== undefined) setPriorityFilter(data.priority || "All");
    if (data.category_id !== undefined) setCategoryFilter(data.category_id || "All");
    if (data.assigned_by_id !== undefined) {
      setSelectedAssignedBy(data.assigned_by_id || "");
    }
    if (data.department_id !== undefined) {
      setSelectedDepartment(data.department_id || "");
      setSelectedUser("");
    }
    if (data.designation_id !== undefined) setSelectedDesignation(data.designation_id || "");
    if (data.user_id !== undefined) setSelectedUser(data.user_id || "");
  };

  const extraFilters = useMemo(() => {
    const filters = [];

    if (showAssignedByDropdown) {
      filters.push({
        label: "Assigned By",
        key: "assigned_by_id",
        value: selectedAssignedBy || "",
        searchable: true,
        placeholder: "Search users…",
        options: [
          { label: "All Users", value: "" },
          ...(assignedByOptions || []).map((o) => ({
            label: o.name || o.label,
            value: String(o.id ?? o.value),
          })),
        ],
      });
    }
    if (showDepartmentDropdown) {
      filters.push({
        label: "Department",
        key: "department_id",
        value: selectedDepartment || "",
        searchable: true,
        placeholder: "Search departments…",
        options: [
          { label: "All Departments", value: "" },
          ...(departmentOptions || []).map((o) => ({
            label: o.name || o.label,
            value: String(o.id ?? o.value),
          })),
        ],
      });
    }
    if (showDesignationDropdown) {
      filters.push({
        label: "Designation",
        key: "designation_id",
        value: selectedDesignation || "",
        searchable: true,
        placeholder: "Search designations…",
        options: [
          { label: "All Designations", value: "" },
          ...(designationOptions || []).map((o) => ({
            label: o.name || o.label,
            value: String(o.id ?? o.value),
          })),
        ],
      });
    }
    if (showTeamMemberDropdown) {
      filters.push({
        label: "Assigned To",
        key: "user_id",
        value: selectedUser || "",
        searchable: true,
        placeholder: "Search users…",
        options: [
          { label: "All Users", value: "" },
          ...(teamMemberOptions || []).map((o) => ({
            label: o.name || o.label,
            value: String(o.id ?? o.value),
          })),
        ],
      });
    }
    return filters;
  }, [
    showAssignedByDropdown,
    showDepartmentDropdown,
    showDesignationDropdown,
    showTeamMemberDropdown,
    selectedAssignedBy,
    selectedDepartment,
    selectedDesignation,
    selectedUser,
    assignedByOptions,
    departmentOptions,
    designationOptions,
    teamMemberOptions,
  ]);

  const moreFilters = useMemo(
    () => [
      {
        label: "Status",
        key: "status",
        value: statusFilter,
        preserveOrder: true,
        options: [
          { label: "All Status", value: "All" },
          ...TASK_STATUSES.map((s) => ({
            label: TASK_STATUS_CONFIG[s]?.label ?? s,
            value: s,
          })),
        ],
      },
      {
        label: "Priority",
        key: "priority",
        value: priorityFilter,
        preserveOrder: true,
        options: [
          { label: "All Priority", value: "All" },
          ...PRIORITIES.map((p) => ({
            label: PRIORITY_CONFIG[p]?.label ?? p,
            value: p,
          })),
        ],
      },
      {
        label: "Category",
        key: "category_id",
        value: categoryFilter,
        searchable: true,
        placeholder: "Search categories…",
        options: [
          { label: "All Categories", value: "All" },
          ...categoryOptions
            .filter((c) => c && (c.id != null || c.category_id != null))
            .map((c) => ({
              label: c.name || c.category_name || String(c.id ?? c.category_id),
              value: String(c.id ?? c.category_id),
            })),
        ],
      },
    ],
    [statusFilter, priorityFilter, categoryFilter, categoryOptions],
  );

  const exportHeaders = useMemo(() => buildTaskExportHeaders({ showTargetDate: true }), []);

  const selectedRecord = useMemo(
    () => displayTasks.find((t) => t.task_id === selected) || null,
    [displayTasks, selected],
  );

  const isSelectedOwner = useMemo(() => {
    if (!selectedRecord || !currentUser?.id) return false;
    if (role === "super_admin") return true;
    return selectedRecord.task_type === "self"
      ? String(selectedRecord.created_by_id) === String(currentUser.id)
      : String(selectedRecord.assigned_by_id) === String(currentUser.id);
  }, [selectedRecord, currentUser?.id, role]);

  const getSelectedRow = useCallback(
    () => displayTasks.find((t) => String(t.task_id) === String(selected)) || null,
    [displayTasks, selected],
  );

  const { tableHotkeyProps } = useListDrawerHotkeys({
    module: MODULE,
    modalOpen: modalOpen || selfModal || !!cloneTask || !!deleteTask || reassignModalOpen,
    selectedId: selected,
    getSelectedRow,
    openAdd: null,
    openEdit: useCallback((row) => {
      if (!row) return;
      const isOwner = row.task_type === "self"
        ? String(row.created_by_id) === String(currentUser?.id)
        : String(row.assigned_by_id) === String(currentUser?.id);
      if (!isOwner && role !== "super_admin") {
        toast.info("Only the task owner can edit");
        return;
      }
      openEditModal(row);
    }, [currentUser?.id, role, openEditModal]),
    openDelete: useCallback((row) => {
      if (!row) return;
      const isOwner = row.task_type === "self"
        ? String(row.created_by_id) === String(currentUser?.id)
        : String(row.assigned_by_id) === String(currentUser?.id);
      if (!isOwner && role !== "super_admin" && role !== "admin") {
        toast.info("Only the task owner can delete");
        return;
      }
      setDeleteTask(row);
    }, [currentUser?.id, role]),
    canDeleteSelection: useCallback(() => !!selected && (isSelectedOwner || role === "admin"), [selected, isSelectedOwner, role]),
    canEditSelection: useCallback(() => !!selected && isSelectedOwner, [selected, isSelectedOwner]),
    editBlockedMessage: "Select a task you own to edit",
    deleteBlockedMessage: "Select a task you own to delete",
  });

  const showReassign = !!selectedUser;

  const HEADERS = useMemo(
    () =>
      buildTaskListHeaders({
        activeTab,
        currentUserId: currentUser?.id,
        userRole: role,
        quickFilter,
        statusFilter,
        onNavigate: navigateToTask,
        onEdit: openEditModal,
        onDelete: (t) => setDeleteTask(t),
        onClone: handleClone,
        onReassign: handleOpenReassignModal,
        showReassign,
        showTargetDate: true,
      }),
    [
      activeTab,
      currentUser?.id,
      role,
      quickFilter,
      statusFilter,
      navigateToTask,
      openEditModal,
      handleClone,
      handleOpenReassignModal,
      showReassign,
    ],
  );

  const { exporting, handleExport, exportDisabled } = useListPageExport({
    moduleName: "Task Report",
    rows: displayTasks,
    headers: exportHeaders,
  });

  return (
    <div className={IMS_LIST_PAGE_SHELL}>
      <div
        ref={tableContainerRef}
        className={`bg-white border border-slate-300 flex flex-col flex-1 min-h-0 rounded-none shadow-sm overflow-hidden transition-all duration-300 ${
          isFullScreen ? "fixed inset-0 z-[999] h-screen w-screen" : ""
        }`}
      >
        <ListPageToolbar>
          <ListPageToolbarLayout
            tabs={
              <ImsSegmentedTabs
                active={activeTab}
                onChange={(id) => {
                  setActiveTab(id);
                  setStatusFilter("All");
                  setPriorityFilter("All");
                  setCategoryFilter("All");
                  setQuickFilter(getDefaultQuickFilterForTab(id));
                  setSelected(null);
                }}
                tabs={tabItems}
              />
            }
            actions={
              <>
                <button
                  type="button"
                  disabled={!selectedRecord}
                  onClick={() => navigateToTask(selectedRecord)}
                  className="h-9 shrink-0 px-3 rounded-none border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider shadow-none"
                >
                  <Eye size={14} /> View
                </button>
                <button
                  type="button"
                  disabled={!selectedRecord || !isSelectedOwner}
                  onClick={() => openEditModal(selectedRecord)}
                  title="Edit (Ctrl+Alt+E / Ctrl+E in app, F2)"
                  className="h-9 shrink-0 px-3 rounded-none border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider shadow-none"
                >
                  <Edit3 size={14} /> Edit
                </button>
                <button
                  type="button"
                  disabled={!selectedRecord}
                  onClick={() => handleClone(selectedRecord)}
                  className="h-9 shrink-0 px-3 rounded-none border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider shadow-none"
                >
                  <Copy size={14} /> Clone
                </button>
                {showReassign && (
                  <button
                    type="button"
                    disabled={!selectedRecord}
                    onClick={() => handleOpenReassignModal(selectedRecord)}
                    className="h-9 shrink-0 px-3 rounded-none border border-slate-300 bg-white text-purple-700 hover:bg-purple-50 disabled:opacity-50 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider shadow-none"
                  >
                    <RefreshCw size={14} /> Reassign
                  </button>
                )}
                <button
                  type="button"
                  disabled={!selectedRecord || !(isSelectedOwner || role === "admin")}
                  onClick={() => setDeleteTask(selectedRecord)}
                  title="Delete (Ctrl+Alt+D / Ctrl+D in app, Delete)"
                  className="h-9 shrink-0 px-3 rounded-none border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 disabled:opacity-50 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider shadow-none"
                >
                  <Trash2 size={14} /> Delete
                </button>
                <div className="hidden sm:block w-px h-6 bg-slate-300 mx-1 shrink-0" />
                <button
                  type="button"
                  onClick={fetchTasks}
                  disabled={loading}
                  className="h-9 px-3 border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 rounded-none inline-flex items-center justify-center disabled:opacity-60"
                  aria-label="Refresh"
                >
                  <RefreshCcw size={14} className={loading ? "animate-spin text-indigo-600" : ""} />
                </button>
                <button
                  type="button"
                  onClick={toggleFullScreen}
                  className="h-9 px-3 border border-slate-300 bg-white text-slate-500 hover:text-indigo-600 hover:bg-slate-50 rounded-none inline-flex items-center justify-center"
                  title={isFullScreen ? "Exit Fullscreen" : "Full Screen Mode"}
                >
                  {isFullScreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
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
        </ListPageToolbar>

        <ListPageFilterStrip>
          <DateRangeFilter
            showDate={false}
            applyExtrasOnChange
            extraFilters={extraFilters}
            moreFilters={moreFilters}
            moreFiltersTitle="More filters"
            searchValue={tempSearch}
            onSearchChange={setTempSearch}
            searchPlaceholder="Search by title, description…"
            searchLabel="Quick Search"
            searchVariant="quick"
            applyOnSearchEnter={false}
            showSearchButton={false}
            onApply={handleFilterApply}
            onReset={handleReset}
          />
        </ListPageFilterStrip>

        <div className="shrink-0 relative z-0 px-3 py-2 border-b border-slate-200 bg-slate-50/80">
          <div className="flex gap-2 overflow-x-auto md:grid md:grid-cols-3 lg:grid-cols-6 md:overflow-visible pb-0.5 md:pb-0">
            {STAT_CARDS.map(({ key, label, icon, bg, text, border, barColor }) => (
              <div
                key={key}
                onClick={() => handleStatClick(key)}
                className={`cursor-pointer transition-all rounded-none shrink-0 w-[9.5rem] md:w-auto md:min-w-0 ${statCardCls(key)}`}
              >
                <StatCard
                  label={label}
                  value={stats[key] ?? 0}
                  icon={icon}
                  iconBg={bg}
                  iconText={text}
                  borderColor={border}
                  barColor={barColor}
                />
              </div>
            ))}
          </div>
        </div>

        <div className="flex-1 min-h-0 h-0 relative z-10 bg-white flex flex-col overflow-hidden isolate">
          {viewMode === "card" ? (
            <div ref={cardScrollRef} className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 custom-scrollbar bg-slate-50/60">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {loading && visibleTasks.length === 0 ? (
                  <div className="col-span-4 py-16 text-center text-slate-400">
                    <Loader2 size={28} className="mx-auto mb-2 animate-spin text-indigo-500 opacity-60" />
                    <p className="text-sm">Loading tasks…</p>
                  </div>
                ) : displayTasks.length === 0 ? (
                  <div className="col-span-4 py-16 text-center">
                    <EmptyState activeTab={activeTab} hasFilter={hasFilter} onReset={handleReset} />
                  </div>
                ) : (
                  visibleTasks.map((task) => (
                    <TaskCard
                      key={task.task_id}
                      task={task}
                      selected={String(selected) === String(task.task_id)}
                      onSelect={(t) => setSelected(t?.task_id ?? null)}
                      onEdit={openEditModal}
                      onDelete={(t) => setDeleteTask(t)}
                      onClone={handleClone}
                      rowMeta={getRowMeta(task, activeTab, currentUser?.id, quickFilter, statusFilter)}
                      report
                    />
                  ))
                )}
              </div>
              {!loading && hasMore && (
                <div className="flex justify-center py-4">
                  <button
                    type="button"
                    onClick={handleLoadMore}
                    className="px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-indigo-600 border border-indigo-200 rounded-none hover:bg-indigo-50"
                  >
                    Load more
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 min-h-0 h-0 min-w-0 flex flex-col">
            <DataTable
              headers={HEADERS}
              data={visibleTasks}
              loading={loading}
              viewMode="table"
              showSelection
              idKey="task_id"
              getRowId={(row) => row.task_id}
              selectedId={selected}
              onSelect={setSelected}
              emptyIcon={Eye}
              emptyMessage="No tasks found"
              sortKey={sortKey}
              sortDir={sortDir}
              getRowClassName={getTaskDataTableRowClassName}
              onSort={(key) => {
                if (key === "_actions" || key === "reminder_date" || key === "last_remark") return;
                setDisplayLimit(DISPLAY_CHUNK);
                if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
                else { setSortKey(key); setSortDir("asc"); }
              }}
              onLoadMore={handleLoadMore}
              hasMore={hasMore}
              totalItems={displayCount}
              allowCopy
              onRowDoubleClick={(row) => navigateToTask(row)}
              hotkeysDisabled={tableHotkeyProps.hotkeysDisabled}
            />
            </div>
          )}
        </div>

        <TaskListFooter
          shown={visibleTasks.length}
          total={displayCount}
          noun="Tasks"
          isFiltered={footerClientFilter.isFiltered}
          databaseTotal={footerClientFilter.databaseTotal}
          extra={serverTotal > displayCount ? `${serverTotal} total` : undefined}
          centerContent={<ListFooterColorLegend items={COLOR_LEGEND} compact scrollStrip />}
          contextHint={
            footerScopeLabel ? (
              <ListPageFooterContextStrip tone="cyan" onClear={clearActiveBannerFilter} clearLabel="Show all">
                {footerScopeLabel}
              </ListPageFooterContextStrip>
            ) : null
          }
          selected={selected}
          selectedRecord={selectedRecord}
          selectionLabel={consoleListSelectionLabel.taskTitle}
          onClearSelection={() => setSelected(null)}
        />
      </div>

      <TaskModal
        open={modalOpen}
        onClose={closeAssignModal}
        onSuccess={fetchTasks}
        editTask={editTask}
        taskType="assigned"
        currentUser={currentUser}
      />
      <TaskModal
        open={selfModal}
        onClose={closeSelfModal}
        onSuccess={() => { closeSelfModal(); fetchTasks(); }}
        editTask={editTask}
        taskType="self"
        currentUser={currentUser}
      />
      <TaskModal
        open={!!cloneTask}
        onClose={() => setCloneTask(null)}
        onSuccess={() => { setCloneTask(null); fetchTasks(); }}
        editTask={null}
        prefillTask={cloneTask}
        taskType={cloneTask?.task_type ?? "assigned"}
        currentUser={currentUser}
      />
      <DeleteModal
        item={deleteTask}
        onClose={() => setDeleteTask(null)}
        onSuccess={() => { setSelected(null); fetchTasks(); }}
        service={taskService}
        entityLabel="Task"
        idKey="task_id"
        nameKey="title"
        warningMessage="This action cannot be undone. All notes, attachments and activity logs will also be deleted."
      />
      <ReassignModal
        open={reassignModalOpen}
        onClose={() => {
          setReassignModalOpen(false);
          setSelectedTaskForReassign(null);
        }}
        users={filteredUsers}
        loading={loadingReassign}
        onSubmit={handleReassignSubmit}
      />
    </div>
  );
}

