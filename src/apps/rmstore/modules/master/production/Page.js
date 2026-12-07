"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { Factory, RefreshCcw, Plus, Eye, Edit3, Trash2, CheckCircle } from "lucide-react";
import { isRowApproved } from "@/apps/rmstore/lib/helpers/RmStoreDrawerFooter";
import { rmStoreSelectionLabel } from "@/apps/rmstore/lib/rmStoreSelectionLabel";
import { toast } from "react-toastify";

import { productionService } from "@/apps/rmstore/lib/services/production";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import { LIST_PAGE_SHELL } from "@/ui/common/list/listPageShellClasses";
import ActionButton from "@/ui/primitives/ActionButton";
import DeleteModal from "@/ui/common/modals/DeleteModal";
import { useListDrawerHotkeys } from "@/platform/hooks/list/useListDrawerHotkeys";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import ProductionModal from "./ProductionModal";

import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import { useListPageExport } from "@/platform/hooks/list/useListPageExport";
import AppListFooter, { appListFooterFromClientFilter } from "@/ui/common/list/listPageFooter";
import { auditHeaders } from "@/platform/utils/list/auditListUi";
import { ListPageToolbar, ListPageToolbarLayout } from "@/ui/common/list/ListPageToolbar";
import DataTable from "@/ui/primitives/DataTable";
import { enrichProductionRow, productionRmCopyValue, productionSearchParts } from "./productionRmHelpers";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";

import { applyClientSearch, fetchAllListPages, sortRowsByKey } from "@/ui/common/list/clientListSearch";

const MODULE = "rm_production_master";

/** Item RM list. New / Edit / Approve / Delete change `rm_items` and approval on the Engineering item row; the process is untouched. */
export default function ProductionMasterPage({
  service = productionService,
  title = "Item RM Master",
  listFilters = null,
} = {}) {
  const canAccess = useCanAccess();
  const hasAddPermission = canAccess(MODULE, "add").allowed;
  const hasEditPermission = canAccess(MODULE, "edit").allowed;
  const hasDeletePermission = canAccess(MODULE, "delete").allowed;
  const hasAuthorizePermission = canAccess(MODULE, "authorize").allowed;

  const [loading, setLoading] = useState(true);
  const [viewMode, handleViewMode] = useViewMode();

  const [params, setParams] = useState({
    pageSize: 1000,
    status: "all",
    sortKey: "item_code",
    sortDir: "desc",
  });

  const [tempSearch, setTempSearch] = useState("");
  const [allRows, setAllRows] = useState([]);
  const [displayLimit, setDisplayLimit] = useState(100);
  const [selected, setSelected] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState("add");
  const [editItem, setEditItem] = useState(null);
  const [deleteItem, setDeleteItem] = useState(null);

  const fetchProductions = useCallback(async () => {
    setLoading(true);
    try {
      const base = {
        sortBy: params.sortKey || "item_code",
        order: params.sortDir.toUpperCase(),
        filters: { ...(listFilters || {}) },
      };
      const { data } = await fetchAllListPages(async (page, limit) => {
        const body = await service.getAll({ ...base, page, limit });
        return { data: body.data ?? [], total: body.total ?? 0 };
      }, params.pageSize);
      setAllRows((data ?? []).map((row) => enrichProductionRow(row)));
      setDisplayLimit(100);
    } catch (err) {
      toast.error(err?.message || "Could not load the Item RM mappings. Please try again.");
      setAllRows([]);
    } finally {
      setLoading(false);
    }
  }, [service, listFilters, params.pageSize, params.sortKey, params.sortDir]);

  useEffect(() => {
    // Initial + dependency-driven fetch for server-backed list data.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchProductions();
  }, [fetchProductions]);

  const filteredRows = useMemo(() => {
    const q = String(tempSearch || "").trim();
    let data = allRows;
    if (params.status === "approved") {
      data = data.filter((row) => row.approved === true);
    } else if (params.status === "pending") {
      data = data.filter((row) => row.approved !== true);
    }
    if (q) {
      data = applyClientSearch(data, tempSearch, {
        getParts: productionSearchParts,
        skipSort: !!params.sortKey,
      });
    }
    return sortRowsByKey(data, params.sortKey, params.sortDir);
  }, [allRows, tempSearch, params.sortKey, params.sortDir, params.status]);

  const items = useMemo(() => filteredRows.slice(0, displayLimit), [filteredRows, displayLimit]);
  const totalItems = filteredRows.length;
  const footerFilter = useMemo(
    () =>
      appListFooterFromClientFilter({
        tempSearch,
        sourceRows: allRows,
        filteredRows,
      }),
    [tempSearch, allRows, filteredRows]
  );

  const handleLoadMore = useCallback(() => {
    if (!loading && items.length < totalItems) {
      setDisplayLimit((n) => n + 100);
    }
  }, [loading, items.length, totalItems]);

  const handleFilterApply = (data) => {
    setParams((prev) => ({
      ...prev,
      status: data.approvedStatus || prev.status,
    }));
  };

  const handleReset = () => {
    setTempSearch("");
    setParams({
      pageSize: 1000,
      status: "all",
      sortKey: "item_code",
      sortDir: "desc",
    });
  };

  const extraFilters = useMemo(
    () => [
      {
        label: "Status",
        key: "approvedStatus",
        value: params.status,
        options: [
          { label: "All Status", value: "all" },
          { label: "Authorized", value: "approved" },
          { label: "Pending", value: "pending" },
        ],
      },
    ],
    [params.status]
  );

  const selectedRecord = useMemo(
    () => filteredRows.find((u) => u.item_dcode === selected),
    [filteredRows, selected]
  );

  const openModal = useCallback((mode, row = null) => {
    setEditItem(row);
    setModalMode(mode);
    setModalOpen(true);
  }, []);

  const { openNewModal, openEditModal, tableHotkeyProps } = useListDrawerHotkeys({
    module: MODULE,
    modalOpen: modalOpen || !!deleteItem,
    selectedId: selected,
    getSelectedRow: useCallback(
      () => filteredRows.find((u) => u.item_dcode === selected),
      [filteredRows, selected]
    ),
    openAdd: useCallback(() => openModal("add"), [openModal]),
    openEdit: useCallback((row) => openModal("edit", row), [openModal]),
    openApprove: useCallback((row) => {
      if (isRowApproved(row)) {
        toast.info("This record is already approved. Edit it before approving again.");
        return;
      }
      openModal("approve", row);
    }, [openModal]),
    canApproveSelection: useCallback(
      () => Boolean(selected && selectedRecord && !isRowApproved(selectedRecord)),
      [selected, selectedRecord]
    ),
    onApproveBlocked: useCallback(() => {
      if (isRowApproved(selectedRecord)) {
        toast.info("This record is already approved. Edit it before approving again.");
        return;
      }
      toast.info("Select a pending row to open approve (Ctrl+A).");
    }, [selectedRecord]),
    openDelete: useCallback((row) => setDeleteItem(row), []),
    canDeleteSelection: useCallback(() => !!selected, [selected]),
  });

  const HEADERS = useMemo(() => {
    const renderRmCodes = (v) => {
      const text = v != null && String(v).trim() !== "" ? String(v) : "—";
      return (
        <span
          className="font-semibold text-slate-800 uppercase text-[11px] tracking-tight block leading-tight"
          title={text}
        >
          {text}
        </span>
      );
    };

    const renderRmDescs = (v) => {
      const text = v != null && String(v).trim() !== "" ? String(v) : "—";
      return (
        <span className="text-[10px] text-slate-500 italic block leading-tight" title={text}>
          {text}
        </span>
      );
    };

    const base = [
      ["Item Code", "item_code",
        (v) => (
          <span className="font-bold text-slate-800 uppercase text-[11px] tracking-tight">
            {v || "—"}
          </span>
        ),
        { width: "140px" },
      ],
      ["Item Description", "item_desc", (v) => (
          <span className="text-[10px] text-slate-500 truncate block italic" title={v || ""}>
            {v || "—"}
          </span>
        ),
        { width: "220px" },
      ],
    ];
    const rmCode = ["RM Item Code", "rm_item_code", renderRmCodes, {
      width: "250px",
      copyValue: (row) => productionRmCopyValue(row, "rm_item_code"),
    }];

    return [
      ...base,
      rmCode,
      ["RM Item Description", "rm_item_desc", renderRmDescs, {
        width: "260px",
        copyValue: (row) => productionRmCopyValue(row, "rm_item_desc"),
      }],
      ["Approval Status", "approved", (v) => {
          const on = v === true || v === "true" || v === 1;
          return (
          <span
            className={`px-2 py-0.5 text-[9px] font-black uppercase border ${
              on
                ? "bg-emerald-50 text-emerald-600 border-emerald-100"
                : "bg-amber-50 text-amber-600 border-amber-100"
            }`}
          >
            {on ? "● AUTHORIZED" : "○ PENDING"}
          </span>
          );
        },
        { width: "140px" },
      ],
      ...auditHeaders(),
    ];
  }, []);

  const { exporting, handleExport, exportDisabled } = useListPageExport({
    moduleName: title,
    rows: filteredRows,
    headers: HEADERS,
  });

  return (
    <div className={LIST_PAGE_SHELL}>
      <div className="bg-white border border-slate-300 flex flex-col flex-1 min-h-0 rounded-none shadow-sm overflow-hidden">
        <ListPageToolbar>
          <ListPageToolbarLayout
            actions={
              <>
                <ActionButton module={MODULE} action="add" label="New" icon={Plus} disabled={!hasAddPermission} onClick={openNewModal} className="rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none shrink-0" />
                <ActionButton module={MODULE} action="view" variant="outline" label="View" icon={Eye} disabled={!selected} onClick={() => openModal("view", selectedRecord)} className="rounded-none h-9 bg-white text-[11px] font-bold uppercase px-4 border-slate-300 shadow-none shrink-0" />
                <ActionButton module={MODULE} action="edit" variant="outline" label="Edit" icon={Edit3} disabled={!selected || !hasEditPermission} record={selectedRecord} onClick={openEditModal} className="rounded-none h-9 bg-white text-[11px] font-bold uppercase px-4 border-slate-300 shadow-none shrink-0" />
                <ActionButton module={MODULE} action="authorize" variant="outline" label="Approve" icon={CheckCircle} disabled={!selected || !hasAuthorizePermission || isRowApproved(selectedRecord)} record={selectedRecord} onClick={() => { if (isRowApproved(selectedRecord)) { toast.info("This record is already approved. Edit it before approving again."); return; } openModal("approve", selectedRecord); }} className="rounded-none h-9 bg-white text-[11px] font-bold uppercase px-4 border-slate-300 text-emerald-600 shadow-none shrink-0" />
                <ActionButton module={MODULE} action="delete" variant="danger" label="Delete" icon={Trash2} disabled={!selected || !hasDeletePermission} record={selectedRecord} onClick={() => setDeleteItem(selectedRecord)} className="rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none shrink-0" />
                <div className="hidden sm:block w-px h-6 bg-slate-300 mx-1 shrink-0" />
                <button
                  onClick={() => fetchProductions()}
                  className="h-9 px-3 border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 rounded-none flex items-center justify-center gap-2 text-[11px] font-bold uppercase shadow-none shrink-0"
                >
                  <RefreshCcw size={14} className={loading ? "animate-spin" : ""} />
                </button>
              </>
            }
            viewToggle={
              <ListPageExportToggle viewMode={viewMode} setMode={handleViewMode} exporting={exporting} disabled={loading || exportDisabled} onExport={handleExport} />
            }
          />
        </ListPageToolbar>

        <ListPageFilterStrip>
          <DateRangeFilter
            showDate={false}
            instantClientExtras
            showSearchButton={false}
            applyOnSearchEnter={false}
            extraFilters={extraFilters}
            onApply={handleFilterApply}
            onReset={handleReset}
            searchValue={tempSearch}
            onSearchChange={setTempSearch}
            searchPlaceholder="Search by production item or any mapped RM"
            searchLabel="Search Production"
            searchVariant="quick"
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
            skeletonCount={params.pageSize}
            emptyIcon={Factory}
            sortKey={params.sortKey ?? ""}
            sortDir={params.sortDir}
            onSort={(key) => {
              setDisplayLimit(100);
              setParams((p) => ({
                ...p,
                sortKey: key,
                sortDir: p.sortKey === key && p.sortDir === "asc" ? "desc" : "asc",
              }));
            }}
            selectedId={selected}
            onSelect={setSelected}
            getRowId={(item) => item.item_dcode}
            onLoadMore={handleLoadMore}
            hasMore={items.length < totalItems}
            totalItems={totalItems}
            cardConfig={{
              titleKey: "item_code",
              tagsKeys: ["approved"],
              detailKeys: ["item_desc", "rm_item_code", "rm_item_desc"],
              footerKey: "created_at",
            }}
          />
        </div>

        <AppListFooter
          shown={items.length}
          total={totalItems}
          noun="Item RM Mappings"
          selected={selected}
          selectedRecord={selectedRecord}
          selectionLabel={rmStoreSelectionLabel.production}
          onClearSelection={() => setSelected(null)}
          {...footerFilter}
        />
      </div>

      {modalOpen && (
        <ProductionModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          onSuccess={() => { fetchProductions(); setSelected(null); }}
          editData={editItem}
          mode={modalMode}
        />
      )}
      {deleteItem && (
        <DeleteModal
          item={deleteItem}
          onClose={() => setDeleteItem(null)}
          onSuccess={() => { fetchProductions(); setSelected(null); }}
          service={service}
          entityLabel="Item RM"
          idKey="item_dcode"
          titleKey="item_code"
          moduleSlug={MODULE}
          warningMessage="This clears the raw materials mapped to this item. Its Engineering process (if any) is not deleted."
        />
      )}
    </div>
  );
}
