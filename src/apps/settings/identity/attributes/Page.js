"use client";
import { useState, useEffect, useCallback, useMemo } from "react";
import { Plus, Tags, RefreshCcw, Edit3, Trash2, Eye } from "lucide-react";
import AppListFooter, { appListFooterFromClientFilter, consoleListSelectionLabel } from "@/ui/common/list/listPageFooter";
import { toast } from "react-toastify";

import { formatDateTime } from "@/platform/utils/core/utilHelper";
import { attributeService } from "@/apps/settings/lib/services/attributeService";

import ActionButton from "@/ui/primitives/ActionButton";
import ViewToggle from "@/ui/primitives/ViewToggle";
import DeleteModal from "@/ui/common/modals/DeleteModal";
import DataTable from "@/ui/primitives/DataTable";
import AttributeModal from "./AttributeModal";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import { useListDrawerHotkeys } from "@/platform/hooks/list/useListDrawerHotkeys";
import { applyClientSearch, sortRowsByKey, fetchAllListPages } from "@/platform/utils/list/listSearch";
import { IMS_LIST_PAGE_SHELL } from "@/ui/common/list/listPageShellClasses";

function formatPermissionsSummary(row) {
  const perms = Array.isArray(row?.permissions) ? row.permissions : [];
  if (!perms.length) return "No permissions";
  const actions = perms.reduce(
    (n, p) =>
      n +
      [p.can_view, p.can_add, p.can_edit, p.can_delete, p.can_authorize].filter(Boolean).length,
    0
  );
  return `${perms.length} module(s) · ${actions} action(s)`;
}

export default function AttributesPage() {
  const [allRows, setAllRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [totalItems, setTotalItems] = useState(0);
  const [viewMode, handleViewMode] = useViewMode();

  const [params, setParams] = useState({
    pageSize: 500,
    sortKey: "id",
    sortDir: "desc",
    fromDate: null,
    toDate: null,
  });

  const [tempSearch, setTempSearch] = useState("");
  const [selected, setSelected] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [viewOnly, setViewOnly] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [deleteItem, setDeleteItem] = useState(null);

  const displayRows = useMemo(() => {
    const q = String(tempSearch || "").trim();
    let data = allRows;
    if (q) {
      data = applyClientSearch(allRows, tempSearch, {
        tieBreaker: (a, b) => b.id - a.id,
        skipSort: !!params.sortKey,
      });
    }
    return sortRowsByKey(data, params.sortKey, params.sortDir);
  }, [allRows, tempSearch, params.sortKey, params.sortDir]);

  const fetchAttributes = useCallback(async () => {
    setLoading(true);
    try {
      const { data, total } = await fetchAllListPages(
        async (page, limit) => {
          const body = await attributeService.getAll({
            page,
            limit,
            filters: {
              ...(params.fromDate && { from_date: params.fromDate }),
              ...(params.toDate && { to_date: params.toDate }),
            },
            sortBy: params.sortKey,
            order: params.sortDir.toUpperCase(),
          });
          return { data: body.data || [], total: body.total || 0 };
        },
        params.pageSize
      );
      setAllRows(data);
      setTotalItems(total);
    } catch (err) {
      toast.error(err?.message || "Failed to load attributes");
    } finally {
      setLoading(false);
    }
  }, [params.pageSize, params.sortKey, params.sortDir, params.fromDate, params.toDate]);

  useEffect(() => {
    fetchAttributes();
  }, [fetchAttributes]);

  const handleFilterApply = (data) => {
    setParams((prev) => ({
      ...prev,
      fromDate: data.fromDate,
      toDate: data.toDate,
    }));
  };

  const handleReset = () => {
    setTempSearch("");
    setParams({
      pageSize: 500,
      sortKey: "id",
      sortDir: "desc",
      fromDate: null,
      toDate: null,
    });
  };

  const selectedRow = useMemo(() => allRows.find((u) => u.id === selected), [allRows, selected]);

  const getSelectedRow = useCallback(
    () => allRows.find((u) => u.id === selected),
    [allRows, selected]
  );

  const handleLoadMore = useCallback(() => {}, []);

  const { openNewModal, openEditModal, tableHotkeyProps } = useListDrawerHotkeys({
    module: "users",
    modalOpen,
    selectedId: selected,
    getSelectedRow,
    openAdd: useCallback(() => {
      setEditItem(null);
      setViewOnly(false);
      setModalOpen(true);
    }, []),
    openEdit: useCallback((row) => {
      setEditItem(row);
      setViewOnly(false);
      setModalOpen(true);
    }, []),
  });

  const openViewModal = useCallback(() => {
    if (!selectedRow) return;
    setEditItem(selectedRow);
    setViewOnly(true);
    setModalOpen(true);
  }, [selectedRow]);

  const headers = [
    ["ID", "id", (v) => <span className="text-xs font-mono text-slate-500">{v}</span>, { width: "80px" }],
    ["Name", "name", (v) => <span className="font-bold text-slate-800 uppercase text-xs">{v}</span>],
    [
      "Permissions",
      "permissions",
      (_v, row) => <span className="text-xs text-slate-600">{formatPermissionsSummary(row)}</span>,
      { width: "220px" },
    ],
    ["Created At", "created_at", (v) => <span className="text-xs text-slate-500">{formatDateTime(v)}</span>, { width: "180px" }],
    ["Updated At", "updated_at", (v) => <span className="text-xs text-slate-500">{v ? formatDateTime(v) : "—"}</span>, { width: "180px" }],
  ];

  return (
    <div className={IMS_LIST_PAGE_SHELL}>
      <div className="bg-white border border-slate-300 flex flex-col flex-1 min-h-0 rounded-none shadow-sm overflow-hidden">
        <div className="px-3 py-2 bg-white border-b border-slate-200 flex flex-col gap-2 shrink-0">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <ActionButton module="users" action="add" label="New" icon={Plus} onClick={openNewModal}
                className="rounded-none h-9 text-[11px] font-bold uppercase tracking-wider px-4 shrink-0 shadow-none border-slate-300"
              />
              <ActionButton module="users" action="view" variant="outline" label="View" icon={Eye} disabled={selected === null} record={selectedRow} onClick={openViewModal}
                className="rounded-none h-9 bg-white text-[11px] font-bold uppercase tracking-wider px-4 border-slate-300 shrink-0 shadow-none"
              />
              <ActionButton module="users" action="edit" variant="outline" label="Edit" icon={Edit3} disabled={selected === null} record={selectedRow} onClick={openEditModal}
                className="rounded-none h-9 bg-white text-[11px] font-bold uppercase tracking-wider px-4 border-slate-300 shrink-0 shadow-none"
              />
              <ActionButton module="users" action="delete" variant="danger" label="Delete" icon={Trash2} disabled={selected === null} record={selectedRow} onClick={() => setDeleteItem(selectedRow)}
                className="rounded-none h-9 text-[11px] font-bold uppercase tracking-wider px-4 shrink-0 shadow-none"
              />

              <div className="hidden sm:block w-px h-6 bg-slate-300 mx-1" />

              <button
                type="button"
                onClick={() => fetchAttributes()}
                className="h-9 px-3 border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 rounded-none flex items-center justify-center gap-2 text-[11px] font-bold uppercase tracking-wider transition-all shadow-none"
              >
                <RefreshCcw size={14} className={loading ? "animate-spin" : ""} />
              </button>
            </div>

            <div className="flex items-center">
              <ViewToggle mode={viewMode} setMode={handleViewMode} className="h-9" />
            </div>
          </div>
        </div>

        <ListPageFilterStrip>
          <DateRangeFilter
            fromDate={params.fromDate}
            toDate={params.toDate}
            onApply={handleFilterApply}
            onReset={handleReset}
            searchValue={tempSearch}
            onSearchChange={setTempSearch}
            searchPlaceholder="Search attribute name..."
            searchLabel="Quick filter"
          />
        </ListPageFilterStrip>

        <div className="flex-1 min-h-0 h-0 relative bg-white flex flex-col overflow-hidden isolate z-0">
          <DataTable
            headers={headers}
            getRowId={(row) => row.id}
            data={displayRows}
            loading={loading}
            viewMode={viewMode}
            allowCopy={true}
            {...tableHotkeyProps}
            showSelection={true}
            emptyIcon={Tags}
            emptyMessage="No attributes found"
            sortKey={params.sortKey}
            sortDir={params.sortDir}
            onSort={(key) =>
              setParams((p) => ({
                ...p,
                sortKey: key,
                sortDir: p.sortKey === key && p.sortDir === "asc" ? "desc" : "asc",
              }))
            }
            selectedId={selected}
            onSelect={setSelected}
            onLoadMore={handleLoadMore}
            hasMore={false}
            totalItems={displayRows.length}
            cardConfig={{
              titleKey: "name",
              footerKey: "created_at",
              className: "rounded-none shadow-sm border border-slate-200 overflow-hidden",
            }}
          />
        </div>

        <AppListFooter
          shown={displayRows.length}
          total={totalItems}
          noun="Attributes"
          {...appListFooterFromClientFilter({
            tempSearch,
            sourceRows: allRows,
            filteredRows: displayRows,
          })}
          selected={selected}
          selectedRecord={selectedRow}
          selectionLabel={consoleListSelectionLabel.name}
          onClearSelection={() => setSelected(null)}
        />
      </div>

      {modalOpen && (
        <AttributeModal
          open={modalOpen}
          onClose={() => {
            setModalOpen(false);
            setEditItem(null);
            setViewOnly(false);
          }}
          onSuccess={() => fetchAttributes()}
          editData={editItem}
          viewOnly={viewOnly}
        />
      )}
      {deleteItem && (
        <DeleteModal
          item={deleteItem}
          onClose={() => setDeleteItem(null)}
          onSuccess={() => fetchAttributes()}
          service={attributeService}
          entityLabel="Attribute"
          moduleSlug="users"
          warningMessage="If this attribute is assigned to users, it will be removed from them. Their access will update automatically."
        />
      )}
    </div>
  );
}
