"use client";

import { useState, useCallback, useMemo } from "react";
import { useSelector } from "react-redux";
import { UserCheck } from "lucide-react";
import { masterService } from "@/apps/ims/lib/services/master";
import { selectUser, selectRole } from "@/platform/store/slices/authSlice";
import { isSalesDepartmentUser, scheduleCrmMatchesUser } from "@/apps/ims/modules/schedule-planning/schedulePlanStatus";
import { canViewAllSalesContacts } from "@/apps/crm/lib/utils/crmSpecialPermissions";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import DataTable from "@/ui/primitives/DataTable";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import { useListPageExport } from "@/platform/hooks/list/useListPageExport";
import { ListPageToolbar, ListPageToolbarLayout } from "@/ui/common/list/ListPageToolbar";
import GlobalDetailModal from "@/ui/common/modals/GlobalDetailModal";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import ListPageSearchField from "@/ui/common/list/ListPageSearchField";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import { MasterDetailBody, MasterDetailHero, MasterDetailSection } from "./MasterDetailLayout";
import { IMS_LIST_PAGE_SHELL } from "@/ui/common/list/listPageShellClasses";
import { useMasterClientList } from "@/apps/ims/lib/helpers/useMasterClientList";
import AppListFooter from "@/ui/common/list/listPageFooter";
import { MasterRefreshButton } from "@/apps/ims/lib/helpers/masterListUi";
import { imsSelectionLabel } from "@/apps/ims/lib/imsSelectionLabel";
import { CUSTOMER_MASTER_HEADERS, CUSTOMER_CARD_CONFIG, customerRowKey, customerSearchParts } from "./masterColumns";

function isAdminRole(role) {
  const value = String(role || "").toLowerCase().trim();
  return value === "admin";
}

function isSuperAdminRole(role) {
  const value = String(role || "").toLowerCase().trim();
  return value === "super_admin" || value === "super admin";
}

function userSalesMatchKeys(user) {
  return [user?.name, user?.username, user?.display_name]
    .map((value) => String(value ?? "").trim())
    .filter(Boolean);
}

const CRM_FILTER_WIDTH = "md:min-w-[11rem] md:max-w-[13rem]";

function crmKey(name) {
  return String(name || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function crmIncludesChecked(includes, id) {
  if (!includes || typeof includes !== "object" || Object.keys(includes).length === 0) return true;
  if (includes[id] !== undefined) return includes[id] !== false;
  return false;
}

function filterRowsByCrmIncludes(rows, includes) {
  const list = rows || [];
  const keys = [...new Set(list.map((row) => crmKey(row?.spname)).filter(Boolean))];
  if (!keys.length) return list;
  const allowed = keys.filter((id) => crmIncludesChecked(includes, id));
  if (allowed.length === keys.length) return list;
  if (!allowed.length) return [];
  const allowedSet = new Set(allowed);
  return list.filter((row) => allowedSet.has(crmKey(row?.spname)));
}

export default function CustomerLedgerPage({
  loadLedgers,
  getHeaders,
  getCardConfig,
  getSearchParts,
  searchAllFields = true,
  searchPlaceholder = "Customer Name",
  onRowDoubleClick,
  showCrmFilter = false,
  ownCrmOnly,
} = {}) {
  const currentUser = useSelector(selectUser);
  const role = useSelector(selectRole);
  const [viewMode, handleViewMode] = useViewMode();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [crmFilter, setCrmFilter] = useState({});
  const loadData = useCallback(async () => {
    const body = await (loadLedgers || masterService.getLedgers)();
    return body.data ?? [];
  }, [loadLedgers]);

  const preFilter = useCallback((rows) => {
    let data = rows || [];
    const salesScoped = showCrmFilter
      ? !canViewAllSalesContacts(currentUser, role, data.map((row) => row?.spname))
      : typeof ownCrmOnly === "boolean"
        ? ownCrmOnly
        : isSalesDepartmentUser(currentUser) && !isSuperAdminRole(role) && !isAdminRole(role);
    if (salesScoped) {
      const keys = userSalesMatchKeys(currentUser);
      if (!keys.length) return [];
      data = data.filter((row) => keys.some((key) => scheduleCrmMatchesUser(row?.spname, key)));
    }
    if (showCrmFilter && !salesScoped) data = filterRowsByCrmIncludes(data, crmFilter);
    return data;
  }, [showCrmFilter, ownCrmOnly, currentUser, role, crmFilter]);

  const {
    allData,
    loading,
    reload,
    tempSearch,
    setTempSearch,
    params,
    selected,
    setSelected,
    selectedRecord,
    filteredData,
    items,
    totalItems,
    handleLoadMore,
    toggleSort,
    resetDisplayLimit,
  } = useMasterClientList({
    loadData,
    errorMessage: "Failed to load customers",
    getSearchParts: getSearchParts || customerSearchParts,
    searchAllFields,
    getRowKey: customerRowKey,
    preFilter,
  });

  const tableHeaders = typeof getHeaders === "function" ? getHeaders(allData) : CUSTOMER_MASTER_HEADERS;
  const cardConfig = typeof getCardConfig === "function" ? getCardConfig(allData) : CUSTOMER_CARD_CONFIG;
  const crmOptions = useMemo(() => {
    const byKey = new Map();
    for (const row of allData || []) {
      const name = String(row?.spname || "").trim();
      const key = crmKey(name);
      if (!key || byKey.has(key)) continue;
      byKey.set(key, name);
    }
    return [...byKey.entries()]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ label, value }));
  }, [allData]);
  const salesScoped = showCrmFilter
    ? !canViewAllSalesContacts(currentUser, role, (allData || []).map((row) => row?.spname))
    : typeof ownCrmOnly === "boolean"
      ? ownCrmOnly
      : isSalesDepartmentUser(currentUser) && !isSuperAdminRole(role) && !isAdminRole(role);
  const crmFilterOn = showCrmFilter && !salesScoped && !loading;

  const { exporting, handleExport, exportDisabled } = useListPageExport({
    moduleName: "Customer Master",
    rows: filteredData,
    headers: tableHeaders,
  });

  return (
    <div className={`${IMS_LIST_PAGE_SHELL} font-sans`}>
      <div className="bg-white border border-slate-300 flex flex-col flex-1 min-h-0 rounded-none shadow-sm overflow-hidden">
        <ListPageToolbar>
          <ListPageToolbarLayout
            actions={<MasterRefreshButton loading={loading} onClick={() => reload(true)} />}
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

        <ListPageFilterStrip className="space-y-2">
          {crmFilterOn ? (
            <DateRangeFilter
              showDate={false}
              extraFilters={[{
                type: "checkboxGroup",
                label: "CRM",
                key: "crm",
                value: crmFilter,
                options: crmOptions,
                variant: "quick",
                allLabel: "All CRM",
                searchable: false,
                className: CRM_FILTER_WIDTH,
              }]}
              onApply={(data) => {
                if (data.crm && typeof data.crm === "object") setCrmFilter(data.crm);
                resetDisplayLimit();
              }}
              onReset={() => {
                setTempSearch("");
                setCrmFilter({});
                resetDisplayLimit();
              }}
              searchValue={tempSearch}
              onSearchChange={(v) => {
                setTempSearch(v);
                resetDisplayLimit();
              }}
              searchPlaceholder={searchPlaceholder}
              searchLabel="Customer search"
              showSearchButton={false}
            />
          ) : (
            <ListPageSearchField
              label="Customer search"
              placeholder={searchPlaceholder}
              value={tempSearch}
              onChange={(v) => {
                setTempSearch(v);
                resetDisplayLimit();
              }}
            />
          )}
        </ListPageFilterStrip>

        <div className="flex-1 min-h-0 h-0 relative bg-white flex flex-col overflow-hidden isolate z-0">
          <DataTable
            headers={tableHeaders}
            data={items}
            loading={loading}
            viewMode={viewMode}
            onSort={toggleSort}
            sortKey={params.sortKey}
            sortDir={params.sortDir}
            allowCopy={true}
            showSelection={false}
            selectedId={selected}
            onSelect={setSelected}
            getRowId={customerRowKey}
            emptyIcon={UserCheck}
            onLoadMore={handleLoadMore}
            hasMore={items.length < totalItems}
            totalItems={totalItems}
            cardConfig={cardConfig}
            onRowDoubleClick={onRowDoubleClick}
          />
        </div>

        <AppListFooter
          shown={items.length}
          total={totalItems}
          noun="customers"
          selected={selected}
          selectedRecord={selectedRecord}
          selectionLabel={imsSelectionLabel.customer}
          onClearSelection={() => setSelected(null)}
        />
      </div>

      <GlobalDetailModal open={isModalOpen} onClose={() => setIsModalOpen(false)} title="Customer Profile" icon={UserCheck}>
        {selectedRecord ? (
          <MasterDetailBody>
            <MasterDetailHero eyebrow="Customer ledger" icon={UserCheck} title={selectedRecord.acc_name} />
            <MasterDetailSection label="Account type" tone="white"><span>Customer</span></MasterDetailSection>
          </MasterDetailBody>
        ) : null}
      </GlobalDetailModal>
    </div>
  );
}
