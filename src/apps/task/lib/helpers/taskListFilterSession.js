/**
 * Session-scoped list filters (Tasks vs Report — separate keys).
 * Survive in-app navigation (detail → back); clear on Reset or browser/app close.
 */

function canUseSession() {
  return typeof window !== "undefined";
}

export function readSessionString(key, fallback = "") {
  if (!canUseSession()) return fallback;
  try {
    const v = sessionStorage.getItem(key);
    return v == null ? fallback : v;
  } catch {
    return fallback;
  }
}

export function writeSessionString(key, value) {
  if (!canUseSession()) return;
  try {
    sessionStorage.setItem(key, value == null ? "" : String(value));
  } catch {
    /* ignore quota / private mode */
  }
}

export function clearSessionKeys(keys) {
  if (!canUseSession()) return;
  try {
    (Array.isArray(keys) ? keys : Object.values(keys)).forEach((k) => {
      sessionStorage.removeItem(k);
    });
  } catch {
    /* ignore */
  }
}

/** Tasks list page — independent from Report */
export const TASK_FILTER_SS = {
  activeTab: "task_filter_active_tab",
  search: "task_filter_search",
  status: "task_filter_status",
  priority: "task_filter_priority",
  category: "task_filter_category",
  user: "task_filter_assigned_by",
  department: "task_filter_department",
  designation: "task_filter_designation",
  assignedTo: "task_filter_assigned_to",
  quick: "task_filter_quick",
  sortKey: "task_filter_sort_key",
  sortDir: "task_filter_sort_dir",
};

/** Task Report list page */
export const REPORT_FILTER_SS = {
  activeTab: "report_filter_active_tab",
  search: "report_filter_search",
  status: "report_filter_status",
  priority: "report_filter_priority",
  category: "report_filter_category",
  quick: "report_filter_quick",
  sortKey: "report_filter_sort_key",
  sortDir: "report_filter_sort_dir",
  page: "report_filter_page",
  pageSize: "report_filter_page_size",
  assignedBy: "report_filter_assigned_by",
  department: "report_filter_department",
  designation: "report_filter_designation",
  user: "report_filter_user",
};

/** Tasks list filters as saved by Tasks Page (used by task detail sidebar). */
export function readTaskFilterStateFromSession() {
  if (!canUseSession()) return null;
  return {
    activeTab: readSessionString(TASK_FILTER_SS.activeTab, "assigned_to_me"),
    search: readSessionString(TASK_FILTER_SS.search, ""),
    statusFilter: readSessionString(TASK_FILTER_SS.status, "All"),
    priorityFilter: readSessionString(TASK_FILTER_SS.priority, "All"),
    categoryFilter: readSessionString(TASK_FILTER_SS.category, "All"),
    userFilter: readSessionString(TASK_FILTER_SS.user, "All"),
    quickFilter: readQuickFilterSession(TASK_FILTER_SS.quick, "action_required"),
    sortKey: readSessionString(TASK_FILTER_SS.sortKey, "task_id"),
    sortDir: readSessionString(TASK_FILTER_SS.sortDir, "desc"),
  };
}

/** Tasks list API params — shared by Tasks Page and task detail sidebar. */
export function buildTaskListApiParams(filterState, currentUserId, pagination = {}) {
  const { activeTab, statusFilter, priorityFilter, categoryFilter, userFilter, quickFilter, sortKey, sortDir } = filterState;
  return {
    ...pagination,
    status: statusFilter !== "All" ? statusFilter : undefined,
    priority: priorityFilter !== "All" ? priorityFilter : undefined,
    category_id: categoryFilter !== "All" ? categoryFilter : undefined,
    assigned_by_id: userFilter !== "All" ? userFilter : undefined,
    sortBy: `t.${sortKey}`,
    order: sortDir,
    action_required_today: quickFilter === "action_required" ? true : undefined,
    view:
      activeTab === "assigned_to_me" ? "assigned_to" :
      activeTab === "assigned_by_me" ? "assigned_by" :
      activeTab === "create_by_me" ? "created" : undefined,
    created_by_id: activeTab === "create_by_me" ? currentUserId : undefined,
    created_by: activeTab === "create_by_me" ? currentUserId : undefined,
    task_type: activeTab === "self" ? "self" : undefined,
    include_closed: activeTab === "all" ? true : undefined,
    overdue: quickFilter === "overdue" || undefined,
    new_today: quickFilter === "new_today" || undefined,
    reminder: quickFilter === "reminder" || undefined,
    upcoming_due: quickFilter === "upcoming_due" || undefined,
    creator_pending: quickFilter === "creator_pending" || undefined,
    open_tasks: quickFilter === "open_tasks" || undefined,
    updated_tasks: quickFilter === "updated_tasks" || undefined,
    report: false,
  };
}

/** Client-side scope applied by Tasks Page on the fetched list. */
export function applyTaskDisplayFilter(tasks, { activeTab, statusFilter, quickFilter }, currentUserId) {
  const base = activeTab === "create_by_me"
    ? tasks.filter((t) => String(t.created_by_id ?? t.created_by) === String(currentUserId))
    : tasks;
  if (statusFilter === "completed") return base;
  return quickFilter === "action_required"
    ? base.filter((t) => t.status !== "completed")
    : base;
}

/** quickFilter: missing key → default; stored "" → null */
export function readQuickFilterSession(key, defaultValue = "action_required") {
  if (!canUseSession()) return defaultValue;
  try {
    const v = sessionStorage.getItem(key);
    if (v == null) return defaultValue;
    if (v === "") return null;
    return v;
  } catch {
    return defaultValue;
  }
}
