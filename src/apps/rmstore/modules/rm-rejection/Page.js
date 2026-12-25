"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useSelector } from "react-redux";
import { RefreshCw, X, ShieldX, Database, ClipboardList, LogOut, Trash2, Eye, CheckCircle2 } from "lucide-react";
import { toast } from "react-toastify";

import { rmRejectionService } from "@/apps/rmstore/lib/services/rmRejection";
import DeleteModal from "@/ui/common/modals/DeleteModal";
import { uniqueBillNos, parseSavedBillNos, formatBillNosForSave, fetchBillOptions, getBillByNo, rejectionBillFilters } from "@/apps/rmstore/lib/utils/rejectionBillOptions";
import { isRmstoreSuperAdmin } from "@/apps/rmstore/lib/utils/rmstoreSpecialPermissions";
import { useViewDateFilterDefaults } from "@/ui/common/list/dateFilterDefaults";
import { IMS_LIST_PAGE_SHELL } from "@/ui/common/list/listPageShellClasses";
import GenerateStoreOutDrawer from "@/apps/rmstore/modules/rm-rejection/GenerateStoreOutDrawer";
import ViewRejectionDrawer from "@/apps/rmstore/modules/rm-rejection/ViewRejectionDrawer";
import CompleteRejectionDrawer from "@/apps/rmstore/modules/rm-rejection/CompleteRejectionDrawer";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import ImsSegmentedTabs from "@/ui/common/list/ImsSegmentedTabs";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import { useListDrawerHotkeys } from "@/platform/hooks/list/useListDrawerHotkeys";
import DataTable from "@/ui/primitives/DataTable";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import { useListPageExport } from "@/platform/hooks/list/useListPageExport";
import { ListPageToolbar, ListPageToolbarLayout } from "@/ui/common/list/ListPageToolbar";
import ActionButton from "@/ui/primitives/ActionButton";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { applyClientSearch, fetchAllListPages, sortRowsByKey } from "@/ui/common/list/clientListSearch";
import { useAppliedListSearch } from "@/ui/common/list/useAppliedListSearch";
import { formatDateTime } from "@/platform/utils/core/utilHelper";
import { auditHeaders, auditPair } from "@/platform/utils/list/auditListUi";
import { selectRole, selectUser } from "@/platform/store/slices/authSlice";
import { LIST_PAGE_SEARCH_LABEL_CLASS } from "@/ui/common/list/ListPageSearchField";
import AppListFooter, { appListFooterFromClientFilter } from "@/ui/common/list/listPageFooter";
import { rmRejectionSelectionLabel } from "@/apps/rmstore/lib/rmRejectionSelectionLabel";
import { isMrnPortalRejection } from "@/apps/rmstore/lib/helpers/mrnPortalRejection";
import { billSavedTextClass, billDropdownOptionClasses, formatExternalBillStatus } from "@/apps/rmstore/lib/utils/rejectionBillColors";

const MODULE = "rm_rejection";
const PAGE_TABS = { REGISTER: "register", PENDING: "pending" };

const PENDING_SOURCE = {
  QC_CHECK: "qc_check",
  IN_PROCESS: "in_process",
  AWAITING_AUTHORIZATION: "awaiting_authorization",
  AWAITING_STORE_OUT: "awaiting_store_out",
  AWAITING_BILL: "awaiting_bill",
};

const PENDING_TYPE_FILTER = {
  ALL: "all",
  QC_CHECK: "qc_check",
  IN_PROCESS: "in_process",
  AWAITING_STORE_OUT: "awaiting_store_out",
  AWAITING_BILL: "awaiting_bill",
};

function pendingTypeDisplay(row) {
  if (row?.pending_source === PENDING_SOURCE.AWAITING_BILL) {
    return { label: "Awaiting Bill", className: "bg-indigo-50 text-indigo-700 border-indigo-100" };
  }
  if (
    row?.pending_source === PENDING_SOURCE.AWAITING_STORE_OUT ||
    row?.pending_source === PENDING_SOURCE.AWAITING_AUTHORIZATION
  ) {
    return { label: "Store Out Pending", className: "bg-orange-50 text-orange-700 border-orange-100" };
  }
  if (row?.pending_source === PENDING_SOURCE.QC_CHECK) {
    return { label: "QC Fail", className: "bg-sky-50 text-sky-700 border-sky-100" };
  }
  if (row?.pending_source === PENDING_SOURCE.IN_PROCESS) {
    const isLot = row?.rejection_type === "lot" || row?.pending_type === "lot";
    return {
      label: isLot ? "In-Process Lot" : "In-Process Coil",
      className: "bg-violet-50 text-violet-700 border-violet-100",
    };
  }
  return { label: "—", className: "bg-slate-50 text-slate-400 border-slate-100" };
}

function pendingCoilUids(row) {
  const coils = Array.isArray(row?.coils) ? row.coils : [];
  const fromCoils = coils.map((c) => String(c?.coil_no_uid || "").trim()).filter(Boolean);
  if (fromCoils.length) return fromCoils;

  const raw = String(row?.coil_no_uid || "").trim();
  if (!raw) return [];
  if (raw.includes(",")) {
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [raw];
}

function pendingCoilCount(row) {
  const uids = pendingCoilUids(row);
  return Math.max(Number(row?.coil_count) || 0, uids.length);
}

const SOURCE_SEP = " · ";

function rejectionSourceDisplay(row) {
  if (isMrnPortalRejection(row)) {
    return "MRN Portal";
  }
  if (row?.pending_source === PENDING_SOURCE.IN_PROCESS && row?.ipr_uid != null) {
    return `In-Process${SOURCE_SEP}IPR-${row.ipr_uid}`;
  }
  if (row?.pending_source === PENDING_SOURCE.QC_CHECK && row?.qc_check_uid != null) {
    return `QC Fail${SOURCE_SEP}QC-${row.qc_check_uid}`;
  }
  if (row?.ipr_uid != null) return `In-Process${SOURCE_SEP}IPR-${row.ipr_uid}`;
  if (row?.qc_check_uid != null) return `QC Fail${SOURCE_SEP}QC-${row.qc_check_uid}`;
  if (row?.qc_reject_uid != null) return `Register${SOURCE_SEP}REJECT-${row.qc_reject_uid}`;
  if (row?.rejection_origin_label) return row.rejection_origin_label;
  return "-";
}

function rejectionSourceBadgeClass(row) {
  if (isMrnPortalRejection(row) || row?.rejection_origin === "mrn_portal") {
    return "bg-amber-50 text-amber-800 border-amber-200";
  }
  const origin = row?.rejection_origin || row?.pending_source;
  if (origin === PENDING_SOURCE.IN_PROCESS || origin === "in_process" || row?.ipr_uid != null) {
    return "bg-violet-50 text-violet-700 border-violet-100";
  }
  if (origin === PENDING_SOURCE.QC_CHECK || origin === "qc_check" || row?.qc_check_uid != null) {
    return "bg-sky-50 text-sky-700 border-sky-100";
  }
  if (origin === "register" || row?.qc_reject_uid != null) {
    return "bg-rose-50 text-rose-700 border-rose-100";
  }
  return "bg-slate-50 text-slate-500 border-slate-100";
}

function rowKey(row) {
  if (row?.pending_source === PENDING_SOURCE.AWAITING_STORE_OUT && row?.qc_reject_uid != null) {
    return `out-${row.qc_reject_uid}`;
  }
  if (row?.pending_source === PENDING_SOURCE.AWAITING_AUTHORIZATION && row?.qc_reject_uid != null) {
    return `auth-${row.qc_reject_uid}`;
  }
  if (row?.pending_source === PENDING_SOURCE.AWAITING_BILL && row?.qc_reject_uid != null) {
    return `bill-${row.qc_reject_uid}`;
  }
  if (row?.pending_source === PENDING_SOURCE.IN_PROCESS && row?.ipr_uid != null) {
    return `ipr-${row.ipr_uid}`;
  }
  if (row?.pending_source === PENDING_SOURCE.QC_CHECK && row?.qc_check_uid != null) {
    return `qc-${row.qc_check_uid}`;
  }
  if (row?.is_virtual_pending || row?.qc_reject_uid == null) {
    return `pending-${row?.qc_check_uid ?? row?.ipr_uid ?? "x"}`;
  }
  return String(row.qc_reject_uid);
}

function isStoreOutApproved(row) {
  return row?.store_out_approved === true || row?.store_out_approved === "t" || row?.store_out_approved === 1;
}

function isStoreOutStartedRow(row) {
  return row?.store_out_started === true || row?.store_out_started === "t";
}

function registerStage(row) {
  if (String(row?.bill_no || "").trim()) {
    return { label: "Complete", className: "bg-emerald-50 text-emerald-700 border-emerald-100" };
  }
  if (isMrnPortalRejection(row)) {
    return { label: "Awaiting Bill", className: "bg-indigo-50 text-indigo-700 border-indigo-100" };
  }
  if (isStoreOutApproved(row)) {
    return { label: "Awaiting Bill", className: "bg-indigo-50 text-indigo-700 border-indigo-100" };
  }
  if (isStoreOutStartedRow(row)) {
    return { label: "Store Out In Progress", className: "bg-orange-50 text-orange-700 border-orange-100" };
  }
  return { label: "Store Out Pending", className: "bg-orange-50 text-orange-700 border-orange-100" };
}

/** Display bill: saved → matched invfnote → supplier MRN bill. */
function displayBillNo(row) {
  return String(row?.bill_no || row?.matched_bill_no || row?.mrn_bill_no || "").trim() || null;
}

function displayBillDt(row) {
  return row?.bill_no ? row?.bill_dt : row?.matched_bill_dt || row?.mrn_bill_dt || row?.bill_dt || null;
}

function billColumnTextClass(row) {
  const saved = Boolean(String(row?.bill_no || "").trim());
  if (saved) return billSavedTextClass(true);
  if (row?.matched_bill_no || row?.bill_matched) {
    return formatExternalBillStatus(row?.matched_bill_status).textClass;
  }
  return billSavedTextClass(false);
}

function formatBillDtCell(v) {
  if (v == null || v === "") return "—";
  const s = String(v).trim();
  // TIMESTAMP columns arrive as UTC ISO (`2026-12-21T18:30:00Z` = 22 Dec IST) — read the local day, not the first 10 chars.
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      return `${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${d.getFullYear()}`;
    }
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const [y, m, d] = s.slice(0, 10).split("-");
    return `${d}-${m}-${y}`;
  }
  return formatDateTime(v)?.split(",")?.[0] || s.slice(0, 10);
}

export default function RmRejectionPage() {
  const canAccess = useCanAccess();
  const viewAccess = useMemo(() => canAccess(MODULE, "view"), [canAccess]);
  const canAddBill = useMemo(() => canAccess(MODULE, "add").allowed, [canAccess]);
  const role = useSelector(selectRole);
  const currentUser = useSelector(selectUser);
  const isSuperAdmin = useMemo(
    () => isRmstoreSuperAdmin(currentUser, role) || String(role || "").toLowerCase() === "super_admin",
    [currentUser, role]
  );

  const [pageTab, setPageTab] = useState(PAGE_TABS.PENDING);
  const isPendingTab = pageTab === PAGE_TABS.PENDING;

  const [loading, setLoading] = useState(true);
  const [viewMode, handleViewMode] = useViewMode();
  const dateFilterDefaults = useViewDateFilterDefaults(viewAccess);

  const [params, setParams] = useState({
    pageSize: 5000,
    pendingType: PENDING_TYPE_FILTER.ALL,
    registerStage: "all",
    fromDate: dateFilterDefaults.from,
    toDate: dateFilterDefaults.to,
    sortKey: "inspected_at",
    sortDir: "desc",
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

  const { tempSearch, setTempSearch, appliedSearch, applySearchFromInput, resetSearch } = useAppliedListSearch();
  const [allRows, setAllRows] = useState([]);
  const [displayLimit, setDisplayLimit] = useState(100);
  const [selected, setSelected] = useState(null);
  const [storeOutDrawerOpen, setStoreOutDrawerOpen] = useState(false);
  const [completeDrawerOpen, setCompleteDrawerOpen] = useState(false);
  const [viewDrawerOpen, setViewDrawerOpen] = useState(false);
  const [viewRow, setViewRow] = useState(null);
  const [deleteItem, setDeleteItem] = useState(null);
  const [billDraftNos, setBillDraftNos] = useState([]);
  const [billSaving, setBillSaving] = useState(false);

  const handleTabChange = (tab) => {
    setPageTab(tab);
    setSelected(null);
    setDisplayLimit(100);
    resetSearch();
    setParams((prev) => ({
      ...prev,
      pendingType: PENDING_TYPE_FILTER.ALL,
      registerStage: "all",
      sortKey: tab === PAGE_TABS.PENDING ? "inspected_at" : "qc_reject_uid",
      sortDir: "desc",
    }));
  };

  const fetchRows = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await fetchAllListPages(async (page, limit) => {
        const body = isPendingTab
          ? await rmRejectionService.getPendingList({
              page,
              limit,
              ...(appliedSearch && { search: appliedSearch }),
              filters: {
                ...(params.pendingType !== PENDING_TYPE_FILTER.ALL && {
                  pending_type: params.pendingType,
                }),
              },
            })
          : await rmRejectionService.getAll({
              page,
              limit,
              ...(appliedSearch && { search: appliedSearch }),
              filters: {
                ...(params.fromDate && { from_date: `${params.fromDate} 00:00:00` }),
                ...(params.toDate && { to_date: `${params.toDate} 23:59:59` }),
                ...(params.registerStage === "complete" && { register_complete: true }),
                ...(params.registerStage === "incomplete" && { register_complete: false }),
              },
            });
        return { data: body.data ?? [], total: body.total ?? 0 };
      }, params.pageSize);
      setAllRows(data);
      setDisplayLimit(100);
    } catch (err) {
      toast.error(err?.message || "Could not load the rejections. Please try again.");
      setAllRows([]);
    } finally {
      setLoading(false);
    }
  }, [
    params.pageSize,
    isPendingTab,
    params.fromDate,
    params.toDate,
    params.registerStage,
    params.pendingType,
    appliedSearch,
  ]);

  useEffect(() => {
    fetchRows();
  }, [fetchRows]);

  const filteredRows = useMemo(() => {
    let data = allRows;
    if (!isPendingTab) {
      const stage = String(params.registerStage || "all").toLowerCase();
      if (stage === "incomplete") {
        data = data.filter((row) => !String(row?.bill_no || "").trim());
      }
    }
    if (String(tempSearch || "").trim()) {
      data = applyClientSearch(data, tempSearch, { skipSort: !!params.sortKey });
    }
    return sortRowsByKey(data, params.sortKey, params.sortDir);
  }, [
    allRows,
    isPendingTab,
    params.registerStage,
    tempSearch,
    params.sortKey,
    params.sortDir,
  ]);

  const items = useMemo(() => filteredRows.slice(0, displayLimit), [filteredRows, displayLimit]);
  const totalItems = filteredRows.length;
  const footerFilter = useMemo(
    () =>
      appListFooterFromClientFilter({
        tempSearch,
        sourceRows: allRows,
        filteredRows,
        serverFiltered:
          (isPendingTab &&
            (params.pendingType !== PENDING_TYPE_FILTER.ALL || Boolean(appliedSearch))) ||
          (!isPendingTab &&
            (params.registerStage !== "all" || Boolean(appliedSearch))),
      }),
    [
      tempSearch,
      allRows,
      filteredRows,
      isPendingTab,
      params.registerStage,
      params.pendingType,
      appliedSearch,
    ]
  );
  const selectedRecord = useMemo(
    () => filteredRows.find((r) => rowKey(r) === selected) || null,
    [filteredRows, selected]
  );

  const rejectionFooterSelectionLabel = useCallback(
    (r) =>
      rmRejectionSelectionLabel(r, {
        isPendingTab,
        registerStageLabel: registerStage(r).label,
      }),
    [isPendingTab]
  );

  const canGenerateStoreOut =
    isPendingTab &&
    selectedRecord?.is_virtual_pending &&
    (selectedRecord?.pending_source === PENDING_SOURCE.QC_CHECK ||
      selectedRecord?.pending_source === PENDING_SOURCE.IN_PROCESS);

  const canCompleteBill =
    isPendingTab &&
    canAddBill &&
    selectedRecord?.qc_reject_uid != null &&
    selectedRecord?.pending_source === PENDING_SOURCE.AWAITING_BILL &&
    !String(selectedRecord?.bill_no || "").trim();

  const getSelectedRow = useCallback(() => selectedRecord, [selectedRecord]);

  const handleOpenViewDrawer = (row = selectedRecord) => {
    if (!row) return;
    if (!viewAccess.allowed) return;
    setViewRow(row);
    setViewDrawerOpen(true);
  };

  const canViewRow = selectedRecord != null;

  const canDeleteRegister = useMemo(() => {
    if (isPendingTab) return false;
    if (!selectedRecord?.qc_reject_uid) return false;
    if (String(selectedRecord?.bill_no || "").trim()) return false;
    if (isStoreOutApproved(selectedRecord)) return false;
    return true;
  }, [isPendingTab, selectedRecord]);

  const deleteDisabledReason = useMemo(() => {
    if (isPendingTab) return "";
    if (!selectedRecord?.qc_reject_uid) return "Select a register entry to delete";
    if (String(selectedRecord?.bill_no || "").trim()) return "Complete register entries cannot be deleted";
    if (isStoreOutApproved(selectedRecord)) {
      return selectedRecord?.out_uid
        ? `Store Out #${selectedRecord.out_uid} is authorized. Register cannot be deleted.`
        : "Store Out is authorized. Register cannot be deleted.";
    }
    return "";
  }, [isPendingTab, selectedRecord]);

  const modalOpen = storeOutDrawerOpen || completeDrawerOpen || viewDrawerOpen || Boolean(deleteItem);

  const { openNewModal, openDeleteModal, tableHotkeyProps } = useListDrawerHotkeys({
    module: MODULE,
    modalOpen,
    selectedId: selected,
    getSelectedRow,
    openAdd: useCallback(() => {
      setStoreOutDrawerOpen(true);
    }, []),
    canOpenNew: useCallback(
      () => isPendingTab && Boolean(canGenerateStoreOut),
      [isPendingTab, canGenerateStoreOut]
    ),
    newBlockedMessage: "Select a QC Fail or In-Process row to generate Store Out.",
    openDelete: useCallback(
      (row) => {
        setDeleteItem(row || selectedRecord);
      },
      [selectedRecord]
    ),
    canDeleteSelection: useCallback(() => Boolean(canDeleteRegister), [canDeleteRegister]),
    onDeleteBlocked: useCallback(() => {
      toast.info(deleteDisabledReason || "Select a register entry to delete.");
    }, [deleteDisabledReason]),
  });

  const canEditBill = useMemo(() => {
    if (!canAddBill || !selectedRecord?.qc_reject_uid) return false;
    if (isPendingTab) return false;
    const hasBill = Boolean(String(selectedRecord?.bill_no || "").trim());
    // IMS style: after bill attached, only Super Admin can change it.
    if (hasBill) return isSuperAdmin;
    if (isMrnPortalRejection(selectedRecord)) return true;
    if (!isStoreOutApproved(selectedRecord)) return false;
    return true;
  }, [canAddBill, selectedRecord, isPendingTab, isSuperAdmin]);

  const billFilters = useMemo(() => rejectionBillFilters(selectedRecord), [selectedRecord]);
  const loadRegisterBills = useCallback((params) => fetchBillOptions({ ...params, ...billFilters }), [billFilters]);
  const loadRegisterBillByNo = useCallback((id) => getBillByNo(id, billFilters), [billFilters]);

  useEffect(() => {
    if (selectedRecord?.qc_reject_uid != null && canEditBill) {
      setBillDraftNos(parseSavedBillNos(selectedRecord.bill_no));
    } else {
      setBillDraftNos([]);
    }
  }, [selectedRecord?.qc_reject_uid, selectedRecord?.bill_no, canEditBill]);

  const savedBillNo = useMemo(
    () => formatBillNosForSave(parseSavedBillNos(selectedRecord?.bill_no)) ?? "",
    [selectedRecord?.bill_no]
  );
  const billDraftFormatted = useMemo(
    () => formatBillNosForSave(billDraftNos) ?? "",
    [billDraftNos]
  );
  const billDirty = billDraftFormatted !== savedBillNo;

  const billLastUpdatedLabel = useMemo(() => {
    if (!selectedRecord?.updated_at) return null;
    const who = selectedRecord.updated_by_name || selectedRecord.updated_by || "—";
    return `${who} · ${formatDateTime(selectedRecord.updated_at)}`;
  }, [selectedRecord?.updated_at, selectedRecord?.updated_by_name, selectedRecord?.updated_by]);

  const handleSaveBillNo = async () => {
    const id = selectedRecord?.qc_reject_uid;
    if (!id || !canEditBill) return;
    const payload = formatBillNosForSave(billDraftNos);
    setBillSaving(true);
    try {
      const res = await rmRejectionService.updateBill(id, payload);
      const saved = res?.data;
      const savedBill = saved?.bill_no ?? payload;
      setBillDraftNos(parseSavedBillNos(savedBill));
      toast.success(
        res?.message ||
          (savedBill ? "Bill number(s) saved successfully." : "Bill number cleared successfully.")
      );
      setAllRows((prev) =>
        prev.map((row) =>
          row.qc_reject_uid === id
            ? {
                ...row,
                bill_no: savedBill,
                bill_dt: saved ? saved.bill_dt ?? null : row.bill_dt,
                updated_at: saved?.updated_at ?? row.updated_at,
                updated_by: saved?.updated_by ?? row.updated_by,
                updated_by_name: saved?.updated_by_name ?? saved?.updated_by ?? row.updated_by_name,
              }
            : row
        )
      );
      if (isPendingTab) await fetchRows();
    } catch (err) {
      toast.error(err?.message || "Could not save the bill number. Please try again.");
    } finally {
      setBillSaving(false);
    }
  };

  const pendingHeaders = useMemo(
    () => [
      ["Ref #", "qc_check_uid", (v, row) => (
          <span className="font-bold text-sky-700 text-[10px]">
            {row?.qc_reject_uid != null &&
            (row?.pending_source === PENDING_SOURCE.AWAITING_BILL ||
              row?.pending_source === PENDING_SOURCE.AWAITING_STORE_OUT ||
              row?.pending_source === PENDING_SOURCE.AWAITING_AUTHORIZATION)
              ? `REJECT-${row.qc_reject_uid}`
              : row?.ipr_uid != null
                ? `IPR-${row.ipr_uid}`
                : v != null
                  ? `QC-${v}`
                  : "—"}
          </span>
        ),
        { width: "90px" },
      ],
      ["Type", "pending_type", (_v, row) => {
          const t = pendingTypeDisplay(row);
          return (
            <span
              className={`inline-flex px-2 py-0.5 text-[9px] font-black uppercase border ${t.className}`}
            >
              {t.prefix ? `${t.label}` : t.label}
            </span>
          );
        },
        { fixed: true, width: "160px", align: "center" },
      ],
      [
        "Source",
        "rejection_origin_label",
        (_v, row) => (
          <span
            className={`inline-flex px-2 py-0.5 text-[9px] font-black uppercase border ${rejectionSourceBadgeClass(row)}`}
          >
            {rejectionSourceDisplay(row)}
          </span>
        ),
        { width: "140px", align: "center" },
      ],
      
      ["Coils", "coil_count", (_v, row) => (
          <span className="font-bold tabular-nums text-[11px] text-slate-800">
            {pendingCoilCount(row) || "—"}
          </span>
        ),
        { width: "60px" },
      ],
      ["Coil UID", "coil_no_uid", (_v, row) => {
          const uids = pendingCoilUids(row);
          const label = uids.join(", ");
          const coilSources = (row?.coils || [])
            .map((c) => {
              if (c?.ipr_uid != null) return `${c.coil_no_uid}: IPR-${c.ipr_uid}`;
              if (c?.qc_uid != null) return `${c.coil_no_uid}: QC-${c.qc_uid}`;
              return c?.coil_no_uid;
            })
            .filter(Boolean)
            .join("\n");
          return (
            <span
              className="font-mono text-[10px] font-bold text-slate-800 truncate block"
              title={coilSources || label || ""}
            >
              {label || "—"}
            </span>
          );
        },
        { width: "180px" },
      ],
      ["MRN UID", "mrn_uid", (v, row) => (
          <span className="font-bold text-slate-800 text-[10px]">{v || row?.mrn_uids || "—"}</span>
        ), { width: "110px" }],
      ["Heat No.", "heat_no", (v, row) => (
          <span className="font-mono text-[10px] font-bold text-amber-700">{v || row?.heat_nos || "—"}</span>
        ),
        { width: "120px" },
      ],
      ["Item", "item_code", (v, row) => (
          <span className="text-slate-700 text-[10px] uppercase">{v || row?.item_codes || "—"}</span>
        ),
        { width: "140px" },
      ],
      ["Item Description", "item_descs", (v, row) => (
          <span className="text-[11px] text-slate-600 truncate block" title={v || row?.item_desc || ""}>
            {v || row?.item_desc || "—"}
          </span>
        ), { width: "180px" }],
      ["Supplier", "vendor_acc_name", (v, row) => (
          <span className="text-[11px] text-slate-700 truncate block" title={v || row?.acc_name || ""}>
            {v || row?.acc_name || "—"}
          </span>
        ), { width: "180px" }],
      ["Qty", "qty", (v, row) => (
          <span className="font-black text-emerald-600 bg-emerald-50 px-2 py-0.5 border border-emerald-100 text-[11px] tabular-nums">
            {Number(v ?? row?.total_qty ?? 0).toLocaleString()}
          </span>
        ),
        { width: "80px", align: "center" },
      ],
      [
        "Store Out",
        "out_uid",
        (v) => (
          <span className={`text-[10px] font-bold ${v ? "text-indigo-600" : "text-slate-400"}`}>
            {v != null ? `OUT-${v}` : "—"}
          </span>
        ),
        { width: "120px" },
      ],
      ["Bill Number", "matched_bill_no", (_v, row) => {
        const bill = displayBillNo(row);
        return (
          <span className={`text-[10px] font-bold uppercase ${billColumnTextClass(row)}`}>
            {bill || "—"}
          </span>
        );
      }, { width: "140px" }],
      ["Bill Date", "matched_bill_dt", (_v, row) => {
        const dt = displayBillDt(row);
        return (
          <span className={`text-[10px] font-bold tabular-nums ${billColumnTextClass(row)}`}>
            {dt ? formatBillDtCell(dt) : "—"}
          </span>
        );
      }, { width: "110px" }],
      ["Failure Reason", "failure_reason", (v, row) => (
          <span className="text-rose-700 text-[10px] truncate block">{v || row?.reason || "—"}</span>
        ),
        { width: "220px" },
      ],
      ...auditPair("Inspected", "inspected_by_name", "inspected_at"),
    ],
    []
  );

  const registerHeaders = useMemo(
    () => [
      ["Reject UID", "qc_reject_uid", (v) => <span className="font-bold text-rose-600 text-[10px]">{v}</span>, { fixed: true, width: "100px" }],
      [
        "Source",
        "rejection_origin_label",
        (_v, row) => (
          <span
            className={`inline-flex px-2 py-0.5 text-[9px] font-black uppercase border ${rejectionSourceBadgeClass(row)}`}
          >
            {rejectionSourceDisplay(row)}
          </span>
        ),
        { width: "140px", align: "center" },
      ],
      ["MRN UID", "mrn_uids", (v) => <span className="font-bold text-slate-800 text-[10px]">{v || "—"}</span>, { width: "120px" }],
      ["Heat Nos.", "heat_nos", (v) => <span className="font-mono text-[10px] font-bold text-amber-700">{v || "—"}</span>, { width: "140px" }],
      ["Item Codes", "item_codes", (v) => <span className="text-slate-700 text-[10px] uppercase">{v || "—"}</span>, { width: "160px" }],
      ["Item Description", "item_descs", (v, row) => (
          <span className="text-[11px] text-slate-600 truncate block" title={v || row?.item_desc || ""}>
            {v || row?.item_desc || "—"}
          </span>
        ), { width: "200px" }],
      ["Supplier", "vendor_acc_name", (v, row) => (
          <span className="text-[11px] text-slate-700 truncate block" title={v || row?.acc_name || ""}>
            {v || row?.acc_name || "—"}
          </span>
        ), { width: "180px" }],
      ["Reason", "reason", (v) => <span className="text-rose-700 text-[10px] font-bold truncate block">{v || "—"}</span>, { width: "180px" }],
      ["Store Out", "out_uid", (v, row) => (
        <span className={`text-[10px] font-bold ${isMrnPortalRejection(row) ? "text-slate-400" : v ? "text-indigo-600" : "text-slate-400"}`}>
          {isMrnPortalRejection(row) ? "—" : v != null ? `OUT-${v}` : "—"}
        </span>
      ), { width: "120px" }],
      ["Bill Number", "bill_no", (_v, row) => {
        const bill = displayBillNo(row);
        return (
          <span className={`text-[10px] font-bold uppercase ${billColumnTextClass(row)}`}>
            {bill || "—"}
          </span>
        );
      }, { width: "140px" }],
      ["Bill Date", "bill_dt", (_v, row) => {
        const dt = displayBillDt(row);
        return (
          <span className={`text-[10px] font-bold tabular-nums ${billColumnTextClass(row)}`}>
            {dt ? formatBillDtCell(dt) : "—"}
          </span>
        );
      }, { width: "110px" }],
      ["Total Qty", "total_qty", (v) => (
        <span className="font-black text-emerald-600 bg-emerald-50 px-2 py-0.5 border border-emerald-100 text-[11px] tabular-nums">
          {v != null ? Number(v).toLocaleString() : "0"}
        </span>
      ), { width: "100px" }],
      ["Coils", "coil_count", (v) => <span className="font-bold tabular-nums text-[11px]">{v ?? 0}</span>, { width: "70px" }],
      [
        "Stage",
        "stage",
        (_v, row) => {
          const s = registerStage(row);
          return (
            <span className={`px-2 py-0.5 text-[9px] font-black uppercase border ${s.className}`}>
              {s.prefix ? `${s.label}` : s.label}
            </span>
          );
        },
        { width: "160px", align: "center" },
      ],
      ...auditHeaders(["created", "updated"]),
    ],
    []
  );

  const headers = isPendingTab ? pendingHeaders : registerHeaders;

  const { exporting, handleExport, exportDisabled } = useListPageExport({
    moduleName: isPendingTab ? "RM Rejection Pending" : "RM Rejection Register",
    rows: filteredRows,
    headers,
  });

  const extraFilters = useMemo(() => {
    if (isPendingTab) {
      return [
        {
          label: "Type",
          key: "pendingType",
          value: params.pendingType,
          variant: "server",
          preserveOrder: true,
          options: [
            { label: "All", value: PENDING_TYPE_FILTER.ALL },
            { label: "QC Fail", value: PENDING_TYPE_FILTER.QC_CHECK },
            { label: "In-Process Rejection", value: PENDING_TYPE_FILTER.IN_PROCESS },
            { label: "Store Out Pending", value: PENDING_TYPE_FILTER.AWAITING_STORE_OUT },
            { label: "Awaiting Bill", value: PENDING_TYPE_FILTER.AWAITING_BILL },
          ],
        },
      ];
    }
    return [
      {
        label: "Stage",
        key: "registerStage",
        value: params.registerStage || "all",
        preserveOrder: true,
        options: [
          { label: "All", value: "all" },
          { label: "Complete", value: "complete" },
          { label: "Incomplete", value: "incomplete" },
        ],
      },
    ];
  }, [isPendingTab, params.pendingType, params.registerStage]);

  return (
    <div className={IMS_LIST_PAGE_SHELL}>
      <div className="bg-white border border-slate-300 flex flex-col flex-1 min-h-0 rounded-none shadow-sm overflow-hidden">
        <ListPageToolbar>
          <ListPageToolbarLayout
            tabs={
              <ImsSegmentedTabs
                className="mr-2"
                active={pageTab}
                onChange={handleTabChange}
                tabs={[
                  { id: PAGE_TABS.REGISTER, label: "Register", icon: Database },
                  { id: PAGE_TABS.PENDING, label: "Pending", icon: ClipboardList },
                ]}
              />
            }
            actions={
              <>
                {isPendingTab && (
                  <>
                    <ActionButton
                      module={MODULE}
                      action="add"
                      label="Generate Store Out"
                      icon={LogOut}
                      disabled={!canGenerateStoreOut}
                      onClick={openNewModal}
                      className="rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none shrink-0"
                    />
                    <ActionButton
                      module={MODULE}
                      action="add"
                      label="Complete"
                      icon={CheckCircle2}
                      disabled={!canCompleteBill}
                      onClick={() => setCompleteDrawerOpen(true)}
                      className="rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none shrink-0"
                    />
                  </>
                )}
                <ActionButton
                  module={MODULE}
                  action="view"
                  variant="outline"
                  label="View"
                  icon={Eye}
                  disabled={!canViewRow}
                  onClick={() => handleOpenViewDrawer()}
                  className="rounded-none h-9 bg-white text-[11px] font-bold uppercase px-4 border-slate-300 shadow-none shrink-0"
                />
                {!isPendingTab && (
                  <>
                    <ActionButton
                      module={MODULE}
                      action="delete"
                      variant="danger"
                      label="Delete"
                      icon={Trash2}
                      disabled={!canDeleteRegister}
                      title={deleteDisabledReason || undefined}
                      onClick={openDeleteModal}
                      className="rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none shrink-0"
                    />
                  </>
                )}
                <div className="hidden sm:block w-px h-6 bg-slate-200 mx-1 shrink-0" />
                <button
                  type="button"
                  onClick={fetchRows}
                  className="h-9 px-3 border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 rounded-none flex items-center justify-center transition-all shrink-0"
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
          {selectedRecord && canEditBill ? (
            <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 space-y-1.5" data-compact-form-bar>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-2">
                <span className={`${LIST_PAGE_SEARCH_LABEL_CLASS} shrink-0 pt-1.5 sm:pt-2`}>Bill</span>
                <div
                  className="w-full min-w-0 flex-1"
                  title={
                    String(selectedRecord?.bill_no || "").trim() && isSuperAdmin
                      ? "Super Admin: update or clear attached bill"
                      : isMrnPortalRejection(selectedRecord)
                        ? "Attach bill number to complete this MRN Portal rejection"
                        : "Search and select bill numbers (after Store Out authorize)"
                  }
                >
                  <SearchableSelect
                    multiple
                    showTags
                    variant="toolbar"
                    heightClass="h-8"
                    value={billDraftNos}
                    onChange={(nos) => setBillDraftNos(uniqueBillNos(nos))}
                    fetchService={loadRegisterBills}
                    getByIdService={loadRegisterBillByNo}
                    dataKey="bill_no"
                    labelKey="bill_no"
                    subLabelKey="option_sub_label"
                    labelOnlyDisplay
                    placeholder="Bill number..."
                    emptyMessage={isSuperAdmin ? "No bills found" : "No matching bills for this supplier/item"}
                    isOptionDisabled={(item) => item?.is_green !== true}
                    getOptionClassName={billDropdownOptionClasses}
                    usePortal
                    maxVisibleTags={3}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleSaveBillNo()}
                  disabled={billSaving || !billDirty}
                  className="h-9 w-full sm:w-auto sm:shrink-0 px-3 border border-indigo-300 bg-indigo-600 text-white hover:bg-indigo-700 text-xs font-bold uppercase disabled:opacity-50"
                >
                  {billSaving ? "…" : "Save Bill"}
                </button>
              </div>
              {billLastUpdatedLabel ? (
                <p className="text-[10px] text-slate-500 sm:pl-8 break-words" title={billLastUpdatedLabel}>
                  {billLastUpdatedLabel}
                </p>
              ) : null}
            </div>
          ) : null}
        </ListPageToolbar>

        <ListPageFilterStrip>
          <DateRangeFilter
            showDate={!isPendingTab}
            fromDate={params.fromDate}
            toDate={params.toDate}
            minDate={dateFilterDefaults.minDate}
            maxDate={dateFilterDefaults.maxDate}
            extraFilters={extraFilters}
            showSearchButton
            applyOnSearchEnter
            applyExtrasOnChange={false}
            searchVariant="quick"
            onApply={(data) => {
              applySearchFromInput();
              setSelected(null);
              setDisplayLimit(100);
              setParams((prev) => ({
                ...prev,
                fromDate: data.fromDate,
                toDate: data.toDate,
                ...(isPendingTab
                  ? { pendingType: data.pendingType || PENDING_TYPE_FILTER.ALL }
                  : { registerStage: data.registerStage || "all" }),
              }));
            }}
            onReset={() => {
              resetSearch();
              setSelected(null);
              setDisplayLimit(100);
              setParams({
                pageSize: 5000,
                registerStage: "all",
                pendingType: PENDING_TYPE_FILTER.ALL,
                fromDate: dateFilterDefaults.from,
                toDate: dateFilterDefaults.to,
                sortKey: isPendingTab ? "inspected_at" : "qc_reject_uid",
                sortDir: "desc",
              });
            }}
            searchValue={tempSearch}
            onSearchChange={setTempSearch}
            searchPlaceholder={
              isPendingTab
                ? "Search by coil, MRN, heat, or reason"
                : "Search by MRN, heat, or reason"
            }
            searchLabel={isPendingTab ? "Search Pending" : "Search Register"}
          />
        </ListPageFilterStrip>

        <div className="flex-1 min-h-0 h-0 relative bg-white flex flex-col overflow-hidden isolate z-0">
          <DataTable
            headers={headers}
            data={items}
            loading={loading}
            viewMode={viewMode}
            allowCopy
            showSelection
            {...tableHotkeyProps}
            emptyIcon={ShieldX}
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
            getRowId={(row) => rowKey(row)}
            onRowDoubleClick={(row) => {
              if (isPendingTab) {
                setSelected(rowKey(row));
                handleOpenViewDrawer(row);
              } else {
                if (row?.qc_reject_uid == null) return;
                setSelected(rowKey(row));
                handleOpenViewDrawer(row);
              }
            }}
            onLoadMore={() => {
              if (!loading && items.length < totalItems) setDisplayLimit((n) => n + 100);
            }}
            hasMore={items.length < totalItems}
            totalItems={totalItems}
            cardConfig={
              isPendingTab
                ? {
                    titleKey: "coil_no_uid",
                    badgeIndices: [1],
                    detailKeys: ["coil_count", "coil_no_uid", "mrn_no", "failure_reason"],
                    footerKey: "inspected_at",
                  }
                : { titleKey: "qc_reject_uid", badgeIndices: [9], detailIndices: [1, 2, 4], footerKey: "created_at" }
            }
          />
        </div>

        <AppListFooter
          shown={items.length}
          total={totalItems}
          noun={isPendingTab ? "Pending Rejections" : "Register Entries"}
          selected={selected}
          selectedRecord={selectedRecord}
          selectionLabel={rejectionFooterSelectionLabel}
          onClearSelection={() => setSelected(null)}
          {...footerFilter}
        />
      </div>

      <GenerateStoreOutDrawer
        open={storeOutDrawerOpen}
        onClose={() => setStoreOutDrawerOpen(false)}
        row={selectedRecord}
        onSuccess={() => {
          setSelected(null);
          setStoreOutDrawerOpen(false);
          toast.info("Queued in Store Out Pending. Go to Store Out → Pending to scan and authorize the exit.");
          void fetchRows();
        }}
      />

      <CompleteRejectionDrawer
        open={completeDrawerOpen}
        onClose={() => setCompleteDrawerOpen(false)}
        row={selectedRecord}
        onSuccess={() => {
          setSelected(null);
          setCompleteDrawerOpen(false);
          void fetchRows();
        }}
      />

      <ViewRejectionDrawer
        open={viewDrawerOpen}
        onClose={() => {
          setViewDrawerOpen(false);
          setViewRow(null);
        }}
        row={viewRow || selectedRecord}
      />

      <DeleteModal
        item={deleteItem}
        onClose={() => setDeleteItem(null)}
        onSuccess={() => {
          setSelected(null);
          if (!isPendingTab) {
            handleTabChange(PAGE_TABS.PENDING);
            toast.info("Register entry deleted. The item has returned to the Pending tab.");
          } else {
            void fetchRows();
          }
        }}
        service={rmRejectionService}
        entityLabel="RM Rejection"
        idKey="qc_reject_uid"
        titleKey="qc_reject_uid"
        moduleSlug={MODULE}
        warningMessage="This removes the register entry and unlinks coils. Unapproved Store Out drafts for this rejection are removed automatically. Not allowed after Store Out authorize or bill attach."
      />
    </div>
  );
}
