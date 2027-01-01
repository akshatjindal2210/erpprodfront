"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { Plus, RefreshCcw, Edit3, Trash2, Eye, History, Users, X, AlertTriangle } from "lucide-react";
import { toast } from "react-toastify";
import { selectUser, selectRole } from "@/platform/store/slices/authSlice";
import { canViewAllSalesContacts, canUpdateContactCompany, crmNameMatchesUser, salesKey } from "@/apps/crm/lib/utils/crmSpecialPermissions";
import AppListFooter from "@/ui/common/list/listPageFooter";
import { contactMasterService } from "@/apps/crm/lib/services/contactMaster";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import { IMS_LIST_PAGE_SHELL } from "@/ui/common/list/listPageShellClasses";
import ActionButton from "@/ui/primitives/ActionButton";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import { useListPageExport } from "@/platform/hooks/list/useListPageExport";
import { ListPageToolbar, ListPageToolbarLayout } from "@/ui/common/list/ListPageToolbar";
import DeleteModal from "@/ui/common/modals/DeleteModal";
import OverlayModal from "@/ui/primitives/OverlayModal";
import DataTable from "@/ui/primitives/DataTable";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import { useListDrawerHotkeys } from "@/platform/hooks/list/useListDrawerHotkeys";
import { applyClientSearch, sortRowsByKey } from "@/ui/common/list/clientListSearch";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { formatDateTime } from "@/platform/utils/core/utilHelper";
import ContactMasterDrawer from "./ContactMasterDrawer";
import ContactMasterDetailDrawer from "./ContactMasterDetailDrawer";

const MODULE = "crm_contact_master";

function hideEmployeeRows(rows) {
  return (rows || []).filter((row) => Number(row?.type) !== 2);
}

function hideSalesRows(rows, user, role) {
  const list = rows || [];
  if (canViewAllSalesContacts(user, role, list.map((row) => row?.spname))) return list;
  return list.filter((row) => {
    if (crmNameMatchesUser(user, row?.spname)) return true;
    if (String(row?.code || "").trim()) return false;
    return crmNameMatchesUser(user, row?.userc);
  });
}

const FILTER_WIDTH = "md:min-w-[11rem] md:max-w-[13rem]";

function crmKeysFromRows(rows) {
  return [...new Set((rows || []).map((row) => salesKey(row?.spname)).filter(Boolean))];
}

function crmIncludesChecked(includes, id) {
  if (!includes || typeof includes !== "object" || Object.keys(includes).length === 0) return true;
  if (includes[id] !== undefined) return includes[id] !== false;
  return false;
}

function filterRowsByCrmIncludes(rows, includes) {
  const list = rows || [];
  const keys = crmKeysFromRows(list);
  if (!keys.length) return list;
  const allowed = keys.filter((id) => crmIncludesChecked(includes, id));
  if (allowed.length === keys.length) return list;
  if (!allowed.length) return [];
  const allowedSet = new Set(allowed);
  return list.filter((row) => allowedSet.has(salesKey(row?.spname)));
}

function applyContactFilters(rows, params, search) {
  let data = rows || [];
  if (params.active === "active") data = data.filter((row) => row.active === undefined || row.active === null || isActive(row));
  if (params.active === "inactive") data = data.filter((row) => row.active !== undefined && row.active !== null && !isActive(row));
  if (params.company !== "all") data = data.filter((row) => String(row.company || "") === String(params.company));
  data = filterRowsByCrmIncludes(data, params.crm);
  if (String(search || "").trim()) data = applyClientSearch(data, search, { skipSort: true });
  return data;
}

function crmFilterOptions(rows) {
  const byKey = new Map();
  for (const row of rows || []) {
    const name = String(row?.spname || "").trim();
    const key = salesKey(name);
    if (!key || byKey.has(key)) continue;
    byKey.set(key, name);
  }
  return [...byKey.entries()]
    .sort((a, b) => a[1].localeCompare(b[1]))
    .map(([value, label]) => ({ label, value }));
}

const DEFAULT_PARAMS = { company: "all", crm: {}, active: "active", sortKey: "docno", sortDir: "desc" };
const CARD_CONFIG = {
  titleKey: "name",
  tagsKeys: ["active"],
  detailKeys: ["phone", "email", "designation", "department", "company", "address", "city", "gstin", "remark", "spname"],
  detailLabels: {
    phone: "Phone",
    email: "Email",
    designation: "Designation",
    department: "Department",
    company: "Company",
    address: "Address",
    city: "City",
    gstin: "GSTIN",
    remark: "Remark",
    spname: "Salesperson",
  },
  hideEmptyDetails: true,
  footerKey: "datec",
  className: "rounded-none border border-slate-200 shadow-none",
  titleClassName: "normal-case",
};

function isActive(row) {
  return row?.active !== false;
}

function companyAddressText(row) {
  const address = [row?.address, row?.city].map((value) => String(value || "").trim()).filter(Boolean).join(", ");
  const gstin = String(row?.gstin || "").trim();
  return [address, gstin].filter(Boolean).join(" · ");
}

function withAddressInfo(rows) {
  return (rows || []).map((row) => ({ ...row, addressInfo: companyAddressText(row) }));
}

export default function ContactMasterPage() {
  const canAccess = useCanAccess();
  const canEdit = canAccess(MODULE, "edit").allowed;
  const currentUser = useSelector(selectUser);
  const role = useSelector(selectRole);
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [clearingCompany, setClearingCompany] = useState(false);
  const [clearCompanyOpen, setClearCompanyOpen] = useState(false);
  const [viewMode, handleViewMode] = useViewMode();
  const [params, setParams] = useState(DEFAULT_PARAMS);
  const [tempSearch, setTempSearch] = useState("");
  const [allRows, setAllRows] = useState([]);
  const visibleSalesNames = useMemo(
    () => hideEmployeeRows(allRows).map((row) => row?.spname),
    [allRows],
  );
  const showCrmFilter = canViewAllSalesContacts(currentUser, role, visibleSalesNames);
  const [historyRows, setHistoryRows] = useState([]);
  const [displayLimit, setDisplayLimit] = useState(100);
  const [selected, setSelected] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState("add");
  const [editItem, setEditItem] = useState(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState(null);

  const fetchRows = useCallback(async ({ showLoading } = {}) => {
    if (showLoading) setLoading(true);
    try {
      const body = await contactMasterService.list();
      setAllRows(Array.isArray(body?.data) ? body.data : []);
    } catch (err) {
      toast.error(err?.message || "Failed to load contacts");
      setAllRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchHistory = useCallback(({ showLoading } = {}) => {
    if (showLoading) setHistoryLoading(true);
    return contactMasterService.history()
      .then((body) => {
        setHistoryRows(Array.isArray(body?.data) ? body.data : []);
      })
      .catch((err) => {
        setHistoryRows([]);
        toast.error(err?.message || "Failed to load history");
      })
      .finally(() => setHistoryLoading(false));
  }, []);

  useEffect(() => {
    let alive = true;
    contactMasterService.list()
      .then((body) => {
        if (!alive) return;
        setAllRows(Array.isArray(body?.data) ? body.data : []);
      })
      .catch((err) => {
        if (!alive) return;
        toast.error(err?.message || "Failed to load contacts");
        setAllRows([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, []);

  const visibleRows = useMemo(
    () => withAddressInfo(hideSalesRows(hideEmployeeRows(allRows), currentUser, role)),
    [allRows, currentUser, role],
  );
  const visibleHistoryRows = useMemo(
    () => withAddressInfo(hideEmployeeRows(historyRows)),
    [historyRows],
  );

  const companyOptions = useMemo(() => {
    const names = [...new Set(visibleRows.map((row) => String(row.company || "").trim()).filter(Boolean))].sort();
    return [{ label: "All companies", value: "all" }, ...names.map((name) => ({ label: name, value: name }))];
  }, [visibleRows]);

  const crmOptions = useMemo(() => crmFilterOptions(visibleRows), [visibleRows]);

  const filterKey = `${tempSearch}|${params.company}|${JSON.stringify(params.crm)}|${params.active}`;
  const [limitKey, setLimitKey] = useState(filterKey);
  if (limitKey !== filterKey) {
    setLimitKey(filterKey);
    setDisplayLimit(100);
  }

  const filteredRows = useMemo(() => {
    const data = applyContactFilters(visibleRows, params, tempSearch);
    return sortRowsByKey(data, params.sortKey, params.sortDir);
  }, [visibleRows, params, tempSearch]);

  const items = useMemo(() => filteredRows.slice(0, displayLimit), [filteredRows, displayLimit]);
  const selectedRecord = useMemo(() => filteredRows.find((row) => row.docno === selected) || visibleRows.find((row) => row.docno === selected), [filteredRows, visibleRows, selected]);
  const canUpdateCompany = canEdit && canUpdateContactCompany(currentUser, role, selectedRecord);
  const getSelectedRow = useCallback(() => visibleRows.find((row) => row.docno === selected), [visibleRows, selected]);

  const pastRows = useMemo(() => {
    if (!selectedRecord) return [];
    return visibleHistoryRows
      .filter((row) => Number(row.contactdocno) === Number(selectedRecord.docno))
      .sort((a, b) => new Date(b.datec || 0) - new Date(a.datec || 0));
  }, [selectedRecord, visibleHistoryRows]);

  const openDrawer = useCallback((mode, row = null) => {
    if (mode === "company" && !canUpdateCompany) return;
    setDrawerMode(mode);
    setEditItem(row);
    setDrawerOpen(true);
  }, [canUpdateCompany]);

  const openDetail = useCallback((row) => {
    if (!row) return;
    setSelected(row.docno);
    setDetailOpen(true);
    fetchHistory({ showLoading: true });
  }, [fetchHistory]);

  const { openNewModal, openEditModal, tableHotkeyProps } = useListDrawerHotkeys({
    module: MODULE,
    modalOpen: drawerOpen || detailOpen || !!deleteItem,
    selectedId: selected,
    getSelectedRow,
    openAdd: useCallback(() => openDrawer("add"), [openDrawer]),
    openEdit: useCallback((row) => openDrawer("edit", row), [openDrawer]),
    openDelete: useCallback((row) => {
      if (!canAccess(MODULE, "delete").allowed) return;
      setDeleteItem(row);
    }, [canAccess]),
    canDeleteSelection: useCallback(() => canAccess(MODULE, "delete").allowed && !!selected, [canAccess, selected]),
  });

  const HEADERS = [
    ["Name", "name", (v) => <span className="font-bold text-slate-800 text-[11px] tracking-tight">{v || "—"}</span>, { width: "160px", copyValue: (row) => row.name || "—" }],
    ["Phone", "phone", (v) => <span className="font-mono text-[11px] text-slate-700">{v || "—"}</span>, { width: "110px" }],
    ["Email", "email", (v) => <span className="text-[10px] text-slate-600">{v || "—"}</span>, { width: "160px" }],
    ["Designation", "designation", (v) => <span className="text-[10px] text-slate-600">{v || "—"}</span>, { width: "120px" }],
    ["Department", "department", (v) => <span className="text-[10px] text-slate-600 uppercase">{v || "—"}</span>, { width: "120px" }],
    ["Company", "company", (v) => <span className="text-[10px] font-bold text-slate-700 uppercase whitespace-normal break-words leading-snug" title={v}>{v || "—"}</span>, { width: "180px", wrap: true }],
    ["Remark", "remark", (v) => <span className="text-[10px] text-slate-600 whitespace-normal break-words leading-snug" title={v}>{v || "—"}</span>, { width: "160px", wrap: true }],
    ["Salesperson", "spname", (v) => <span className="text-[10px] text-slate-600">{v || "—"}</span>, { width: "130px" }],
    ["Created By", "userc", (v) => <span className="text-[10px] text-slate-500">{v || "—"}</span>, { width: "110px" }],
    ["Created At", "datec", (v) => <span className="text-[10px] text-slate-400 font-medium">{formatDateTime(v)}</span>, { width: "150px" }],
    ["Updated By", "usere", (v) => <span className="text-[10px] text-slate-500">{v || "—"}</span>, { width: "110px" }],
    ["Updated At", "datee", (v) => <span className="text-[10px] text-slate-400 font-medium">{formatDateTime(v)}</span>, { width: "150px" }],
  ];

  const { exporting, handleExport, exportDisabled } = useListPageExport({
    moduleName: "Contact Master",
    rows: filteredRows,
    headers: HEADERS,
  });

  const extraFilters = useMemo(() => {
    const filters = [
      { label: "Company", key: "company", value: params.company, options: companyOptions, searchable: true, searchPlaceholder: "Search company...", className: FILTER_WIDTH },
    ];
    if (showCrmFilter) {
      filters.push({
        type: "checkboxGroup",
        label: "CRM",
        key: "crm",
        value: params.crm,
        options: crmOptions,
        variant: "quick",
        allLabel: "All CRM",
        searchable: false,
        className: FILTER_WIDTH,
      });
    }
    filters.push({
      label: "Active", key: "active", value: params.active, variant: "quick", preserveOrder: true, className: FILTER_WIDTH,
      options: [
        { label: "All", value: "all" },
        { label: "Active", value: "active" },
        { label: "Inactive", value: "inactive" },
      ],
    });
    return filters;
  }, [params, companyOptions, crmOptions, showCrmFilter]);

  const refreshAfterSave = useCallback(async () => {
    await fetchRows({ showLoading: true });
    if (detailOpen) await fetchHistory({ showLoading: true });
  }, [detailOpen, fetchHistory, fetchRows]);

  const clearCompany = async () => {
    if (!selectedRecord || !canUpdateCompany) return;
    setClearingCompany(true);
    try {
      const res = await contactMasterService.updateCompany(selectedRecord.docno, "");
      if (res?.success === false) {
        toast.error(res?.message || "Could not clear company.");
        return;
      }
      toast.success("Company cleared.");
      setClearCompanyOpen(false);
      await refreshAfterSave();
    } catch (err) {
      toast.error(err?.payload?.message || err?.message || "Could not clear company.");
    } finally {
      setClearingCompany(false);
    }
  };

  return (
    <div className={IMS_LIST_PAGE_SHELL}>
      <div className="bg-white border border-slate-300 flex flex-col flex-1 min-h-0 rounded-none shadow-sm overflow-hidden">
        <ListPageToolbar>
          <ListPageToolbarLayout
            actions={
              <>
                <ActionButton module={MODULE} action="add" label="New" icon={Plus} onClick={openNewModal} title="Ctrl+Alt+N" className="rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none" />
                <ActionButton
                  module={MODULE}
                  action="view"
                  variant="outline"
                  label="View"
                  icon={Eye}
                  disabled={!selected}
                  record={selectedRecord}
                  onClick={() => selectedRecord && openDetail(selectedRecord)}
                  className="rounded-none h-9 bg-white text-[11px] font-bold uppercase px-4 border-slate-300 shadow-none"
                />
                <ActionButton module={MODULE} action="edit" variant="outline" label="Edit" icon={Edit3} disabled={!selected} record={selectedRecord} onClick={openEditModal} title="Ctrl+Alt+E" className="rounded-none h-9 bg-white text-[11px] font-bold uppercase px-4 border-slate-300 shadow-none" />
                <ActionButton module={MODULE} action="delete" variant="danger" label="Delete" icon={Trash2} disabled={!selected} onClick={() => selectedRecord && setDeleteItem(selectedRecord)} className="rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none" />
                <div className="hidden sm:block w-px h-6 bg-slate-300 mx-1" />
                <ActionButton
                  module={MODULE}
                  action="view"
                  variant="outline"
                  label="History"
                  icon={History}
                  disabled={!selected}
                  onClick={() => selectedRecord && openDetail(selectedRecord)}
                  className="rounded-none h-9 bg-white text-[11px] font-bold uppercase px-4 border-slate-300 shadow-none"
                />
                <button
                  onClick={() => fetchRows({ showLoading: true })}
                  className="h-9 px-3 border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 rounded-none flex items-center justify-center gap-2 text-[11px] font-bold uppercase transition-all shadow-none"
                >
                  <RefreshCcw size={14} className={loading ? "animate-spin" : ""} />
                  <span className="hidden xs:inline">Refresh</span>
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
            extraFilters={extraFilters}
            onApply={(data) => {
              setParams((p) => ({
                ...p,
                ...(data.company != null && data.company !== "" ? { company: data.company } : {}),
                ...(data.crm && typeof data.crm === "object" ? { crm: data.crm } : {}),
                ...(data.active != null && data.active !== "" ? { active: data.active } : {}),
              }));
            }}
            onReset={() => {
              setTempSearch("");
              setParams({ ...DEFAULT_PARAMS, crm: {} });
            }}
            searchValue={tempSearch}
            onSearchChange={setTempSearch}
            searchPlaceholder="Search name, phone, company, remark, department..."
            searchLabel="Search Database"
          />
        </ListPageFilterStrip>

        <div className="flex-1 min-h-0 h-0 relative bg-white flex flex-col overflow-hidden isolate z-0">
          <DataTable
            headers={HEADERS}
            data={items}
            loading={loading}
            viewMode={viewMode}
            allowCopy={true}
            {...tableHotkeyProps}
            showSelection={true}
            emptyIcon={Users}
            sortKey={params.sortKey ?? ""}
            sortDir={params.sortDir}
            onSort={(key) => {
              setDisplayLimit(100);
              setParams((p) => ({ ...p, sortKey: key, sortDir: p.sortKey === key && p.sortDir === "asc" ? "desc" : "asc" }));
            }}
            selectedId={selected}
            onSelect={setSelected}
            getRowId={(item) => item.docno}
            cardConfig={CARD_CONFIG}
            onRowDoubleClick={(row) => {
              if (!row) return;
              openDetail(row);
            }}
            onLoadMore={() => { if (!loading && items.length < filteredRows.length) setDisplayLimit((n) => n + 100); }}
            hasMore={items.length < filteredRows.length}
            totalItems={filteredRows.length}
          />
        </div>

        <AppListFooter
          shown={items.length}
          total={filteredRows.length}
          noun="Contacts"
          selected={selected}
          selectedRecord={selectedRecord}
          selectionLabel={(row) => row?.name || row?.phone || "—"}
          onClearSelection={() => setSelected(null)}
        />
      </div>

      {detailOpen && selectedRecord && (
        <ContactMasterDetailDrawer
          key={selectedRecord.docno}
          open={detailOpen}
          contact={selectedRecord}
          pastRows={pastRows}
          loading={historyLoading}
          canEdit={canEdit}
          canUpdateCompany={canUpdateCompany}
          clearing={clearingCompany}
          onClose={() => {
            setDetailOpen(false);
            setClearCompanyOpen(false);
          }}
          onEdit={() => openDrawer("edit", selectedRecord)}
          onUpdateCompany={() => openDrawer("company", selectedRecord)}
          onClearCompany={() => setClearCompanyOpen(true)}
        />
      )}

      {drawerOpen && (
        <ContactMasterDrawer
          key={`${drawerMode}-${editItem?.docno || "new"}`}
          open={drawerOpen}
          mode={drawerMode}
          editData={editItem}
          stackLevel={detailOpen ? 1 : 0}
          onClose={() => setDrawerOpen(false)}
          onSuccess={async () => {
            setDrawerOpen(false);
            await refreshAfterSave();
          }}
        />
      )}

      {deleteItem && (
        <DeleteModal
          item={deleteItem}
          onClose={() => setDeleteItem(null)}
          onSuccess={() => {
            fetchRows({ showLoading: true });
            setSelected(null);
            setDetailOpen(false);
          }}
          service={contactMasterService}
          entityLabel="Contact"
          idKey="docno"
          titleKey="name"
          moduleSlug={MODULE}
        />
      )}

      {clearCompanyOpen ? (
        <OverlayModal open zIndex={1200} onBackdropClick={() => !clearingCompany && setClearCompanyOpen(false)}>
          <div className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center">
                  <Trash2 size={14} className="text-rose-600" />
                </div>
                <h3 className="text-sm font-semibold text-slate-800">Clear company</h3>
              </div>
              <button
                type="button"
                onClick={() => setClearCompanyOpen(false)}
                disabled={clearingCompany}
                aria-label="Close"
                className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition-colors disabled:opacity-50"
              >
                <X size={16} />
              </button>
            </div>
            <div className="px-5 py-5 space-y-3">
              <div className="flex gap-3 p-3 border rounded-xl bg-rose-50 border-rose-100">
                <AlertTriangle size={15} className="text-rose-500 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-rose-700">
                  Company will be removed from this contact. The old company stays in history.
                </p>
              </div>
              <p className="text-sm text-slate-600">Are you sure you want to clear company?</p>
            </div>
            <div className="px-5 py-4 border-t border-slate-100 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setClearCompanyOpen(false)}
                disabled={clearingCompany}
                className="px-4 py-2 text-sm font-medium text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50 transition-all disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={clearCompany}
                disabled={clearingCompany}
                className="px-4 py-2 text-sm font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-all flex items-center gap-2 disabled:opacity-60"
              >
                <Trash2 size={14} />
                {clearingCompany ? "Clearing…" : "Yes"}
              </button>
            </div>
          </div>
        </OverlayModal>
      ) : null}
    </div>
  );
}
