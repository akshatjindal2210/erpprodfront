"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { RefreshCcw, Activity } from "lucide-react";
import { toast } from "react-toastify";
import { useViewDateFilterDefaults } from "@/ui/common/list/dateFilterDefaults";

import { activityLogService } from "@/common/services/activityLogService";
import { useActivityLogFilters } from "@/common/logs/useActivityLogFilters";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import { IMS_LIST_PAGE_SHELL, IMS_TABLE_CELL_DATE, IMS_TABLE_CELL_TEXT } from "@/ui/common/list/listPageShellClasses";
import DataTable from "@/ui/primitives/DataTable";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import { useListPageExport } from "@/platform/hooks/list/useListPageExport";
import { ListPageToolbar, ListPageToolbarLayout } from "@/ui/common/list/ListPageToolbar";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { formatDateTime } from "@/platform/utils/core/utilHelper";
import { formatActivityLogValue, getActivityLogSections, getActivityLogMoreSections, hasActivityLogDetails, formatActivityLogActionLabel, getActivityLogActionBadgeClass, shouldHideCrmActivityLogCodes, filterCrmActivityLogFields } from "@/platform/utils/core/activityLogDisplay";
import { fetchAllListPages, sortRowsByKey, applyClientSearch } from "@/ui/common/list/clientListSearch";
import ActivityLogModuleEntityCell from "@/ui/common/list/ActivityLogModuleEntityCell";
import ActivityLogDetailPills from "@/ui/common/list/ActivityLogDetailPills";
import { APP_TYPE_LABELS } from "@/config/portalModules.data";

/** Entry activity: keep useful pills only (skip raw dump noise). */
const ENTRY_PILL_KEEP = new Set(["jc", "pjobcardno", "machine", "shift", "prd", "ok", "rej", "loss", "in bin", "out bin", "remark", "process", "operator", "qc person", "run proc", "next proc", "itemdcode", "item code"]);

function entryActivityPills(logData) {
  let payload = logData;
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload);
    } catch {
      return null;
    }
  }
  if (!payload || typeof payload !== "object") return null;

  const src = payload.info && typeof payload.info === "object" ? payload.info : payload;
  const out = {};
  for (const [key, value] of Object.entries(src)) {
    if (value == null || value === "") continue;
    const k = String(key).trim();
    const low = k.toLowerCase();
    if (low === "summary" || low === "ref" || low === "success" || low === "change") continue;
    if (ENTRY_PILL_KEEP.has(low) || low.includes("→") || low.includes("bin") || low.includes("qty") || low.includes("remark") || low.includes("ok") || low.includes("prd") || low.includes("jc")) {
      out[k] = value;
    }
  }
  // Prefer dedicated info built for entry change logs
  if (payload.info && typeof payload.info === "object" && Object.keys(payload.info).length) {
    const clean = {};
    for (const [key, value] of Object.entries(payload.info)) {
      if (value == null || value === "") continue;
      const low = String(key).toLowerCase();
      if (["dept", "docdt", "docno", "tray id", "operator id", "qc person id"].includes(low)) continue;
      clean[key] = value;
    }
    if (Object.keys(clean).length) return clean;
  }
  return Object.keys(out).length ? out : null;
}

function formatLogAppLabel(appType) {
  const key = String(appType || "").toLowerCase();
  if (!key) return "—";
  if (key === "portal") return "Portal";
  return APP_TYPE_LABELS[key] || key;
}

export default function AppActivityLogPage({ appType, moduleSlug, moduleName = "Activity Log", crossApp = false }) {
  const canAccess = useCanAccess();
  const viewAccess = useMemo(
    () => (moduleSlug ? canAccess(moduleSlug, "view") : { allowed: true, days: 0 }),
    [canAccess, moduleSlug],
  );

  const [allItems, setAllItems] = useState([]);
  const [displayLimit, setDisplayLimit] = useState(100);
  const [loading, setLoading] = useState(true);
  const [viewMode, handleViewMode] = useViewMode();

  const dateFilterDefaults = useViewDateFilterDefaults(viewAccess);

  const [tempSearch, setTempSearch] = useState("");
  const [expandedLogId, setExpandedLogId] = useState(null);

  const [params, setParams] = useState({
    page: 1,
    pageSize: 100,
    search: "",
    fromDate: dateFilterDefaults.from,
    toDate: dateFilterDefaults.to,
    filterApp: "",
    userId: "",
    module: "",
    actionType: "",
    sortKey: "created_at",
    sortDir: "desc",
  });

  const { extraFilters } = useActivityLogFilters({
    appType,
    crossApp,
    values: {
      app_type: params.filterApp,
      user_id: params.userId,
      module: params.module,
      action_type: params.actionType,
    },
  });

  useEffect(() => {
    if (dateFilterDefaults.from || dateFilterDefaults.to) {
      setParams((prev) => ({
        ...prev,
        fromDate: dateFilterDefaults.from,
        toDate: dateFilterDefaults.to,
      }));
    }
  }, [dateFilterDefaults.from, dateFilterDefaults.to]);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setDisplayLimit(100);
    try {
      const { data } = await fetchAllListPages(async (page, limit) => {
        const response = await activityLogService.getLogs({
          app_type: crossApp ? (params.filterApp || undefined) : appType,
          page,
          limit,
          search: params.search || undefined,
          date_from: params.fromDate ? `${params.fromDate} 00:00:00` : undefined,
          date_to: params.toDate ? `${params.toDate} 23:59:59` : undefined,
          user_id: params.userId || undefined,
          module: params.module || undefined,
          action_type: params.actionType || undefined,
          all_users: "true",
        });
        const chunk = response?.data ?? [];
        const reported = Number(response?.pagination?.total ?? response?.total);
        return { data: chunk, total: Number.isFinite(reported) ? reported : chunk.length };
      }, 1000);
      setAllItems(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err?.message || "Could not load the activity logs. Please try again.");
      setAllItems([]);
    } finally {
      setLoading(false);
    }
  }, [appType, crossApp, params.search, params.fromDate, params.toDate, params.filterApp, params.userId, params.module, params.actionType]);

  useEffect(() => {
    void fetchLogs();
  }, [params.pageSize, params.search, params.fromDate, params.toDate, params.filterApp, params.userId, params.module, params.actionType, fetchLogs]);

  const filteredItems = useMemo(() => {
    let data = allItems;
    if (String(tempSearch || "").trim()) {
      data = applyClientSearch(data, tempSearch, { skipSort: !!params.sortKey });
    }
    return sortRowsByKey(data, params.sortKey, params.sortDir);
  }, [allItems, tempSearch, params.sortKey, params.sortDir]);

  const items = useMemo(() => filteredItems.slice(0, displayLimit), [filteredItems, displayLimit]);

  useEffect(() => {
    setDisplayLimit(100);
  }, [tempSearch]);

  const handleLoadMore = useCallback(() => {
    if (!loading && items.length < filteredItems.length) {
      setDisplayLimit((n) => n + 100);
    }
  }, [loading, items.length, filteredItems.length]);

  const handleSearch = (data) => {
    setParams((prev) => ({
      ...prev,
      page: 1,
      search: String(tempSearch || "").trim(),
      fromDate: data.fromDate,
      toDate: data.toDate,
      filterApp: data.app_type || "",
      userId: data.user_id || "",
      module: data.module || "",
      actionType: data.action_type || "",
    }));
  };

  const handleReset = () => {
    setTempSearch("");
    setParams((prev) => ({
      ...prev,
      page: 1,
      search: "",
      fromDate: dateFilterDefaults.from,
      toDate: dateFilterDefaults.to,
      filterApp: "",
      userId: "",
      module: "",
      actionType: "",
    }));
  };

  const HEADERS = [
    [
      "#",
      "id",
      (_v, _row, i) => <span className={IMS_TABLE_CELL_TEXT}>{i + 1}</span>,
      { fixed: true, width: "50px", align: "center" },
    ],
    [
      "Action",
      "action_type",
      (v) => {
        const cls = getActivityLogActionBadgeClass(v);
        return (
          <span className={`px-2 py-0.5 border text-[9px] font-black uppercase tracking-widest ${cls}`}>
            {formatActivityLogActionLabel(v)}
          </span>
        );
      },
      { width: "100px", align: "center" },
    ],
    ...(crossApp
      ? [[
          "App",
          "app_type",
          (v) => <span className={IMS_TABLE_CELL_TEXT}>{formatLogAppLabel(v)}</span>,
          { width: "110px" },
        ]]
      : []),
    [
      "Module / Entity",
      "module",
      (_v, row) => <ActivityLogModuleEntityCell row={row} appType={appType || row.app_type} />,
      { width: "180px" },
    ],
    [
      "Details",
      "log_data",
      (v, row) => {
        const mod = String(row.module || row.entity || "").toLowerCase();
        const isEntryLog = mod === "entry" || mod === "production_entry" || mod === "production_bin_manage";
        const isOpen = expandedLogId === row.id;

        if (isEntryLog) {
          const pills = entryActivityPills(v);
          return (
            <ActivityLogDetailPills
              title={row.description || "—"}
              pills={pills}
              open={isOpen}
              onToggle={pills ? () => setExpandedLogId(isOpen ? null : row.id) : null}
            />
          );
        }

        const hideCodes = shouldHideCrmActivityLogCodes(appType || row.app_type, row);
        const hideContactType = String(row?.module || row?.entity || "").trim().toLowerCase() === "crm_contact_master";
        const sections = [...getActivityLogSections(v), ...getActivityLogMoreSections(v)]
          .map((section) => ({
            ...section,
            data: filterCrmActivityLogFields(section.data, hideCodes, hideContactType),
          }))
          .filter((section) => section.data && Object.keys(section.data).length);
        const hasDetails = sections.length > 0 || (!hideCodes && hasActivityLogDetails(v));
        const visibleSections = isOpen ? sections : [];

        const renderSection = (section) => (
          <div key={section.title} className="flex flex-col gap-1">
            <span className="text-[8px] font-black uppercase tracking-widest text-indigo-500">{section.title}</span>
            <div className="flex flex-wrap gap-1">
              {Object.entries(section.data || {}).map(([key, value]) => (
                <div
                  key={`${section.title}-${key}`}
                  className="flex flex-col bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded-sm min-w-[60px] max-w-full"
                >
                  <span className="text-[7px] text-slate-400 uppercase font-black leading-none mb-0.5">{key}</span>
                  <span className="text-[9px] text-slate-700 font-bold break-words whitespace-pre-wrap">
                    {formatActivityLogValue(value)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        );

        return (
          <div className="flex flex-col gap-1 py-1">
            <span className={IMS_TABLE_CELL_TEXT}>{row.description}</span>
            {hasDetails ? (
              <button
                type="button"
                onClick={() => setExpandedLogId(isOpen ? null : row.id)}
                className="self-start text-[10px] font-bold text-indigo-600 hover:text-indigo-800 uppercase tracking-wide"
              >
                {isOpen ? "Hide details" : "View details"}
              </button>
            ) : (
              <span className="text-[10px] text-slate-400 italic">No extra details</span>
            )}
            {isOpen && visibleSections.length > 0 && (
              <div className="flex flex-col gap-1.5 mt-1">{visibleSections.map(renderSection)}</div>
            )}
          </div>
        );
      },
      { width: "350px" },
    ],
    ["Created By", "user_name", (v) => <span className={IMS_TABLE_CELL_TEXT}>{v || "—"}</span>, { width: "110px" }],
    [
      "Created At",
      "created_at",
      (v) => <span className={IMS_TABLE_CELL_DATE}>{v ? formatDateTime(v) : "—"}</span>,
      { width: "150px" },
    ],
  ];

  const { exporting, handleExport, exportDisabled } = useListPageExport({
    moduleName,
    rows: items,
    headers: HEADERS,
    onExport: async () => {
      try {
        const response = await activityLogService.getLogs({
          app_type: crossApp ? (params.filterApp || undefined) : appType,
          page: 1,
          limit: 100000,
          isExport: "true",
          search: String(tempSearch || "").trim() || params.search || undefined,
          date_from: params.fromDate ? `${params.fromDate} 00:00:00` : undefined,
          date_to: params.toDate ? `${params.toDate} 23:59:59` : undefined,
          user_id: params.userId || undefined,
          module: params.module || undefined,
          action_type: params.actionType || undefined,
          all_users: "true",
        });
        return response.data || [];
      } catch (_err) {
        toast.error("Could not load the data for export. Please try again.");
        return [];
      }
    },
  });

  return (
    <div className={IMS_LIST_PAGE_SHELL}>
      <div className="bg-white border border-slate-300 flex flex-col flex-1 min-h-0 rounded-none shadow-sm overflow-hidden">
        <ListPageToolbar>
          <ListPageToolbarLayout
            actions={
              <button
                type="button"
                onClick={() => void fetchLogs(false)}
                disabled={loading}
                className="h-9 shrink-0 px-3 border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 inline-flex items-center justify-center gap-2 transition-all disabled:opacity-60 touch-manipulation"
                aria-label="Refresh"
              >
                {loading ? (
                  <RefreshCcw size={14} className="shrink-0 animate-spin text-indigo-600" aria-hidden />
                ) : (
                  <RefreshCcw size={14} className="shrink-0" aria-hidden />
                )}
              </button>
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
            key={`${params.fromDate}-${params.toDate}`}
            fromDate={params.fromDate}
            toDate={params.toDate}
            onApply={handleSearch}
            onReset={handleReset}
            searchValue={tempSearch}
            onSearchChange={setTempSearch}
            searchPlaceholder="Search by user, module, or action"
            searchLabel="Quick Search"
            searchVariant="quick"
            applyOnSearchEnter
            applyExtrasOnChange={false}
            minDate={dateFilterDefaults.minDate}
            maxDate={dateFilterDefaults.maxDate}
            extraFilters={extraFilters}
          />
        </ListPageFilterStrip>

        <div className="flex-1 min-h-0 h-0 relative bg-white flex flex-col overflow-hidden isolate z-0">
          <DataTable
            headers={HEADERS}
            data={items}
            loading={loading}
            viewMode={viewMode}
            onSort={(key) =>
              setParams((p) => ({
                ...p,
                sortKey: key,
                sortDir: p.sortKey === key && p.sortDir === "asc" ? "desc" : "asc",
                page: 1,
              }))
            }
            sortKey={params.sortKey}
            sortDir={params.sortDir}
            showSelection={false}
            idKey="id"
            emptyIcon={Activity}
            onLoadMore={handleLoadMore}
            hasMore={items.length < filteredItems.length}
            totalItems={filteredItems.length}
            cardConfig={{
              titleKey: "user_name",
              badgeIndices: [1],
              detailIndices: crossApp ? [2, 3, 4, 5] : [2, 3, 4],
              footerKey: "created_at",
              className: "rounded-none border border-slate-200 shadow-none",
            }}
          />
        </div>

        <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
            Showing {items.length} of {filteredItems.length} Activity Logs
          </span>
        </div>
      </div>
    </div>
  );
}
