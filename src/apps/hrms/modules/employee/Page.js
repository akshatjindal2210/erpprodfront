"use client";

import { useState, useCallback } from "react";
import { Loader2, RefreshCw, Users } from "lucide-react";
import { toast } from "react-toastify";

import { employeeService } from "@/apps/hrms/lib/services/hrms";
import { EMPLOYEE_HEADERS } from "@/apps/hrms/lib/columns/employeeColumns";
import { ListFooterColorLegend } from "@/ui/common/list/listPageFooter";
import { useListDrawerHotkeys } from "@/platform/hooks/list/useListDrawerHotkeys";
import { hrmsSelectionLabel } from "@/apps/hrms/lib/hrmsSelectionLabel";
import ClientListPage from "@/ui/common/list/ClientListPage";
import { LIST_PAGE_OUTLINE_ACTION, LIST_PAGE_PRIMARY_ACTION, ListPageAddButton, ListPageViewButton } from "@/ui/common/list/listPageCrud";
import ActionButton from "@/ui/primitives/ActionButton";
import EmployeeDetailModal from "@/apps/hrms/modules/employee/EmployeeDetailModal";

const MODULE = "hrms_employee";

/** Under the table: what the Photo cell colors mean. */
const PHOTO_LEGEND = [
  { label: "Synced", barColor: "" },
  { label: "No pic", barColor: "#fbbf24" },
  { label: "No data", barColor: "#fca5a5" },
];

function rowKey(row) {
  return row.emp_dcode ?? row.emp_code;
}

export default function EmployeePage() {
  const [viewOpen, setViewOpen] = useState(false);
  const [viewRecord, setViewRecord] = useState(null);
  const [pushing, setPushing] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedRecord, setSelectedRecord] = useState(null);

  // Backend sends each row ready: Machine status + photo version come from its machine snapshot.
  const loadData = useCallback(async () => {
    const body = await employeeService.list({ page: 1, limit: 50000, sortBy: "emp_code", order: "ASC" });
    return body?.data ?? [];
  }, []);

  const handleUpdateMachine = useCallback(async (record, reload, successMessage) => {
    if (!record) return;
    setPushing(true);
    try {
      const res = await employeeService.updateMachine({ employee: record });
      toast.success(successMessage || res?.message || "Machine updated.");
      await reload?.();
    } catch (err) {
      toast.error(err?.message || "Machine update failed.");
    } finally {
      setPushing(false);
    }
  }, []);

  const handleDeactivateMachine = useCallback(async (record, reload) => {
    if (!record) return;
    setDeactivating(true);
    try {
      const res = await employeeService.deactivateMachine({ employee: record });
      toast.success(res?.message || "Machine user deactivated.");
      await reload?.();
    } catch (err) {
      toast.error(err?.message || "Machine deactivation failed.");
    } finally {
      setDeactivating(false);
    }
  }, []);

  const openView = useCallback((record) => {
    if (!record) return;
    setViewRecord(record);
    setViewOpen(true);
  }, []);

  const handleSyncFromMachine = useCallback(async (reload) => {
    setSyncing(true);
    const toastId = toast.loading("Syncing from device…");
    try {
      const res = await employeeService.sync({ page: 1, limit: 50000, sortBy: "emp_code", order: "ASC" });
      await reload?.();
      const n = Number(res?.total);
      const message = Number.isFinite(n) ? `Machine synced. ${n} employee(s) loaded.` : "Machine data synced.";
      toast.update(toastId, { render: message, type: "success", isLoading: false, autoClose: 3500 });
    } catch (err) {
      toast.update(toastId, {
        render: err?.message || "Machine sync failed.",
        type: "error",
        isLoading: false,
        autoClose: 5000,
      });
    } finally {
      setSyncing(false);
    }
  }, []);

  const onSelectionChange = useCallback((id, record) => {
    setSelectedId(id ?? null);
    setSelectedRecord(record ?? null);
  }, []);

  const getSelectedRow = useCallback(() => selectedRecord, [selectedRecord]);

  // F2 / Edit → View Details (no standard New/Delete on this list)
  const { openEditModal, tableHotkeyProps } = useListDrawerHotkeys({
    module: MODULE,
    editAction: "view",
    modalOpen: viewOpen,
    selectedId,
    getSelectedRow,
    openEdit: (row) => openView(row),
    canEditSelection: () => Boolean(selectedRecord),
  });

  return (
    <>
      <ClientListPage
        emptyIcon={Users}
        headers={EMPLOYEE_HEADERS}
        loadData={loadData}
        getRowId={rowKey}
        getSearchParts={(row) => [row.emp_code, row.emp_name, row.deptname, row.deptcode, row.brcode].filter((v) => v != null && String(v).trim())}
        initialSort={{ sortKey: "emp_code", sortDir: "asc" }}
        moduleName="Employee Master"
        noun="Employees"
        searchPlaceholder="Code, name, dept..."
        cardConfig={{
          titleKey: "photo",
          badgeIndices: [7],
          detailKeys: ["deptname", "brcode", "emp_intime_display", "emp_outtime_display"],
        }}
        tableHotkeyProps={tableHotkeyProps}
        onSelectionChange={onSelectionChange}
        toolbarActions={({ selected, selectedRecord: row, reload }) => {
          const deactivated = String(row?.machine_status ?? "").toLowerCase() === "deactivated";
          const busy = syncing || pushing || deactivating;
          return (
          <>
            <ActionButton
              module={MODULE}
              action="view"
              label={syncing ? "Syncing…" : "Sync"}
              icon={syncing ? Loader2 : RefreshCw}
              disabled={syncing || pushing || deactivating}
              onClick={() => handleSyncFromMachine(reload)}
              className={`${LIST_PAGE_PRIMARY_ACTION} rounded-none h-9 text-[11px] font-bold uppercase tracking-wider px-4 shadow-none${syncing ? " [&>svg]:animate-spin" : ""}`}
            />
            <ListPageAddButton
              module={MODULE}
              label={pushing && !deactivated ? "Updating..." : "Update Machine"}
              disabled={!selected || busy}
              record={row}
              onClick={() => handleUpdateMachine(row, reload)}
              className="rounded-none h-9 text-[11px] font-bold uppercase tracking-wider px-4 shadow-none"
            />
            {deactivated ? (
              <ActionButton
                module={MODULE}
                action="add"
                label={pushing ? "Activating..." : "Activate Machine"}
                variant="outline"
                disabled={!selected || busy}
                record={row}
                onClick={() => handleUpdateMachine(row, reload, "Machine user activated.")}
                className={`${LIST_PAGE_OUTLINE_ACTION} rounded-none h-9 text-[11px] font-bold uppercase tracking-wider px-4`}
              />
            ) : (
              <ActionButton
                module={MODULE}
                action="add"
                label={deactivating ? "Deactivating..." : "Deactivate Machine"}
                variant="outline"
                disabled={!selected || busy || !row?.machine_status}
                record={row}
                onClick={() => handleDeactivateMachine(row, reload)}
                className={`${LIST_PAGE_OUTLINE_ACTION} rounded-none h-9 text-[11px] font-bold uppercase tracking-wider px-4`}
              />
            )}
            <ListPageViewButton
              module={MODULE}
              label="View Details"
              disabled={!selected || busy}
              record={row}
              onClick={openEditModal}
              className="rounded-none h-9 text-[11px] font-bold uppercase tracking-wider px-4 border-slate-300 shadow-none"
            />
          </>
          );
        }}
        selectionLabel={hrmsSelectionLabel.employee}
        footerCenter={<ListFooterColorLegend items={PHOTO_LEGEND} compact scrollStrip />}
      />
      <EmployeeDetailModal
        open={viewOpen}
        record={viewRecord}
        onClose={() => {
          setViewOpen(false);
          setViewRecord(null);
        }}
      />
    </>
  );
}
