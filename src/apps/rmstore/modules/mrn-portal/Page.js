"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useSelector } from "react-redux";
import { ClipboardCheck, Trash2, Loader2, Plus, Eye, FileText, ShieldCheck, ShieldX, Undo2 } from "lucide-react";
import { toast } from "react-toastify";

import { formatDateTime, formatDocDate } from "@/platform/utils/core/utilHelper";
import { formatDateTimeLocalLabel } from "@/apps/task/lib/helpers/utilHelper";
import { auditNameHeader, auditTimeHeader, formatAuditPersonName, auditNameCell, auditTimeCell } from "@/platform/utils/list/auditListUi";
import { mrnService } from "@/apps/rmstore/lib/services/mrn";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import { useListDrawerHotkeys } from "@/platform/hooks/list/useListDrawerHotkeys";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { useViewDateFilterDefaults } from "@/ui/common/list/dateFilterDefaults";
import { IMS_LIST_PAGE_SHELL } from "@/ui/common/list/listPageShellClasses";
import ActionButton from "@/ui/primitives/ActionButton";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import { useListPageExport } from "@/platform/hooks/list/useListPageExport";
import { ListPageToolbar, ListPageToolbarLayout } from "@/ui/common/list/ListPageToolbar";
import GlobalDetailModal from "@/ui/common/modals/GlobalDetailModal";
import DataTable from "@/ui/primitives/DataTable";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import { applyClientSearch, sortRowsByKey } from "@/ui/common/list/clientListSearch";
import { MasterRefreshButton } from "@/apps/ims/lib/helpers/masterListUi";
import { rmStoreMrnPortalSelectionLabel } from "@/apps/rmstore/lib/rmStoreSelectionLabel";
import AppListFooter, { appListFooterFromClientFilter } from "@/ui/common/list/listPageFooter";
import { MasterDetailBody, MasterDetailHero, MasterDetailSection, MasterDetailGrid, MasterDetailKV, MasterDetailProse } from "@/apps/ims/modules/master/MasterDetailLayout";
import FilePreviewLink from "@/ui/common/system/FilePreviewLink";
import { uploadUrl } from "@/lib/documents";
import MrnStickerModal from "./MrnStickerModal";
import MrnRejectDrawer from "./MrnRejectDrawer";
import MrnStickerRemoveConfirmModal from "./MrnStickerRemoveConfirmModal";
import MrnRejectionCancelConfirmModal from "./MrnRejectionCancelConfirmModal";
import { selectRole, selectUser } from "@/platform/store/slices/authSlice";
import { isRmstoreSuperAdmin } from "@/apps/rmstore/lib/utils/rmstoreSpecialPermissions";

const MODULE = "rm_mrn_portal";

function formatDay(v) {
  return formatDocDate(v) || "—";
}

function fileNameFromPath(p) {
  if (!p) return null;
  const s = String(p).replace(/\\/g, "/");
  return s.split("/").pop() || null;
}

function mrnQty(row) {
  return row?.qty ?? row?.it_recp_qty;
}

function mrnCoilNo(row) {
  return row?.coil_no ?? row?.it_lot_no ?? row?.itLotNo;
}

function resolveMrnPortalStatus(row) {
  const s = String(row?.sticker_status || row?.status || "").toLowerCase();
  if (s === "reject" || row?.sticker_rejected) return "reject";
  if (s === "generate" || (row?.sticker_generated && row?.sticker_approved === false)) return "generate";
  if (s === "approved" || s === "generated" || row?.sticker_generated) return "approved";
  return "pending";
}

function isMrnStickerDraft(row) {
  if (isMrnStickerRejected(row) || isMrnStickerApproved(row) || isMrnAwaitingApproval(row)) return false;
  const s = String(row?.sticker_status || row?.status || "").toLowerCase();
  return s === "draft" || row?.has_sticker_draft === true;
}

function isMrnStickerGenerated(row) {
  return row?.sticker_generated === true || ["generate", "approved", "generated"].includes(String(row?.sticker_status || row?.status || "").toLowerCase());
}

function isMrnAwaitingApproval(row) {
  return resolveMrnPortalStatus(row) === "generate";
}

function isMrnStickerApproved(row) {
  return resolveMrnPortalStatus(row) === "approved";
}

function isMrnStickerRejected(row) {
  return resolveMrnPortalStatus(row) === "reject";
}

function isMrnStickerAudit(row) {
  return isMrnStickerApproved(row) || isMrnStickerRejected(row) || isMrnStickerDraft(row);
}

/**
 * Last action AFTER create/generate only:
 * Draft saved | Approved | Rejected (not create, not generate).
 */
function resolveMrnLastAction(row) {
  if (isMrnStickerRejected(row)) return "Rejected";
  if (isMrnStickerApproved(row)) return "Approved";
  if (isMrnStickerDraft(row)) return "Draft saved";
  return null;
}

function mrnLastActionBy(row) {
  if (!resolveMrnLastAction(row)) return null;
  return row?.sticker_by || null;
}

function mrnLastActionAt(row) {
  if (!resolveMrnLastAction(row)) return null;
  return row?.sticker_at || null;
}

function renderMrnLastAction(_v, row) {
  const action = resolveMrnLastAction(row);
  if (!action) return <span className="text-[10px] text-slate-400">—</span>;
  const tone =
    action === "Rejected"
      ? "text-rose-700"
      : action === "Approved"
        ? "text-emerald-700"
        : "text-sky-700";
  return <span className={`text-[10px] font-bold uppercase tracking-tight ${tone}`}>{action}</span>;
}

function MrnDocPreviewRow({ label, path, remark }) {
  const url = uploadUrl(path);
  const display = fileNameFromPath(path) || "—";
  if (!url && display === "—") {
    return <MasterDetailKV label={label} value="—" />;
  }
  return (
    <MasterDetailSection label={label} tone="white">
      <div className="flex items-center gap-2 min-w-0">
        <FileText size={14} className="text-emerald-600 shrink-0" />
        {url ? (
          <FilePreviewLink
            href={url}
            fileName={display}
            className="text-sm font-medium text-indigo-700 truncate min-w-0 hover:underline cursor-pointer"
            title={`Open ${display}`}
          >
            {display}
          </FilePreviewLink>
        ) : (
          <span className="text-sm font-medium text-slate-800 truncate min-w-0">{display}</span>
        )}
      </div>
      {/* Per-file attachment remark: Invoice Receiving only */}
    </MasterDetailSection>
  );
}

function formatComparePlain(v, { date = false, qty = false } = {}) {
  if (v == null || v === "") return "—";
  if (date) return formatDocDate(v) || "—";
  if (qty) return parseFloat(v || 0).toLocaleString();
  return String(v);
}

function CompareImsDbLines({ imsText, dbText, mismatch = false }) {
  const rowClass = mismatch ? "rounded border border-rose-200 bg-rose-50 px-1 py-0.5" : "";
  const labelClass = mismatch ? "text-rose-500" : "text-slate-400";
  const textClass = mismatch ? "font-bold text-rose-700" : "font-semibold text-slate-700";
  return (
    <div className="space-y-1 text-[10px] leading-snug min-w-[120px]">
      <div className={`flex flex-wrap gap-x-1 ${rowClass}`}>
        <span className={`shrink-0 font-black uppercase text-[8px] ${labelClass}`}>ERP</span>
        <span className={`${textClass} break-words`}>{imsText}</span>
      </div>
      <div className={`flex flex-wrap gap-x-1 ${rowClass}`}>
        <span className={`shrink-0 font-black uppercase text-[8px] ${labelClass}`}>DB</span>
        <span className={`${textClass} break-words`}>{dbText}</span>
      </div>
    </div>
  );
}

function renderMrnCompareCell(row, field, { date = false, qty = false } = {}) {
  if (row?.comparison?.missing_ims || row?.ims_missing) {
    const dbVal = row?.local_source?.[field] ?? row?.[field];
    return (
      <CompareImsDbLines
        imsText="—"
        dbText={formatComparePlain(dbVal, { date, qty })}
        mismatch
      />
    );
  }
  if (row?.comparison?.missing_local) {
    return (
      <CompareImsDbLines
        imsText={formatComparePlain(row?.ims_source?.[field] ?? row?.[field], { date, qty })}
        dbText="—"
        mismatch
      />
    );
  }
  const cmp = row?.comparison?.fields?.[field];
  if (!cmp) {
    return <span className="text-[10px] text-slate-400">—</span>;
  }
  return (
    <CompareImsDbLines
      imsText={formatComparePlain(cmp.ims, { date, qty })}
      dbText={formatComparePlain(cmp.local, { date, qty })}
      mismatch={Boolean(cmp.mismatch)}
    />
  );
}

const MRN_COMPARE_FIELD_LABELS = {
  mrn_dt: "Date",
  bill_no: "Bill",
  bill_dt: "Bill date",
  item_code: "Item",
  qty: "Qty",
  it_recp_qty: "Qty",
  coil_no: "Coil",
  it_lot_no: "Coil",
};

function renderMrnMismatchSummary(_v, row) {
  if (row?.comparison?.missing_ims || row?.ims_missing) {
    return <span className="text-[9px] font-bold uppercase text-rose-700">Not found in ERP</span>;
  }
  if (row?.comparison?.missing_local) {
    return <span className="text-[9px] font-bold uppercase text-rose-700">No local record</span>;
  }
  const fields = row?.comparison?.fields || {};
  const keys = Object.keys(fields).filter((k) => k !== "acc_code" && fields[k]?.mismatch);
  if (!keys.length) return <span className="text-[10px] text-slate-400">—</span>;
  return (
    <span className="text-[9px] font-bold uppercase text-rose-700 leading-snug">
      {keys.map((k) => MRN_COMPARE_FIELD_LABELS[k] || k).join(", ")}
    </span>
  );
}

function renderMrnQtyCell(v) {
  return (
    <span className="font-black text-emerald-600 bg-emerald-50 px-2 py-0.5 border border-emerald-100 text-[11px]">
      {parseFloat(v || 0).toLocaleString()}
    </span>
  );
}

function renderMrnStickerStatus(_v, row) {
  const status = resolveMrnPortalStatus(row);
  if (status === "reject") {
    return (
      <span className="px-2 py-0.5 text-[9px] font-black uppercase border bg-rose-50 text-rose-700 border-rose-200">
        ● REJECTED
      </span>
    );
  }
  if (status === "approved") {
    return (
      <span className="px-2 py-0.5 text-[9px] font-black uppercase border bg-emerald-50 text-emerald-600 border-emerald-100">
        ● APPROVED
      </span>
    );
  }
  if (status === "generate") {
    return (
      <span className="px-2 py-0.5 text-[9px] font-black uppercase border bg-indigo-50 text-indigo-700 border-indigo-200">
        ● GENERATE
      </span>
    );
  }
  if (isMrnStickerDraft(row)) {
    return (
      <span className="px-2 py-0.5 text-[9px] font-black uppercase border bg-sky-50 text-sky-700 border-sky-200">
        ● DRAFT
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 text-[9px] font-black uppercase border bg-amber-50 text-amber-600 border-amber-100">
      ○ PENDING
    </span>
  );
}

export default function MrnPortalPage() {
  const canAccess = useCanAccess();
  const role = useSelector(selectRole);
  const currentUser = useSelector(selectUser);
  const isSuperAdmin = useMemo(
    () => isRmstoreSuperAdmin(currentUser) || String(role || "").toLowerCase() === "super_admin",
    [currentUser, role]
  );
  const canAddMrn = useMemo(() => isSuperAdmin || canAccess(MODULE, "add").allowed, [canAccess, isSuperAdmin]);
  const canAuthorizeMrn = useMemo(() => isSuperAdmin || canAccess(MODULE, "authorize").allowed, [canAccess, isSuperAdmin]);
  const canRemoveGeneratedStickers = useMemo(
    () => isSuperAdmin || canAccess(MODULE, "delete").allowed,
    [canAccess, isSuperAdmin]
  );
  const viewAccess = useMemo(() => canAccess(MODULE, "view"), [canAccess]);
  const dateFilterDefaults = useViewDateFilterDefaults(viewAccess);

  const [loading, setLoading] = useState(true);
  const [viewMode, handleViewMode] = useViewMode();
  const [params, setParams] = useState({
    status: "pending",
    fromDate: dateFilterDefaults.from,
    toDate: dateFilterDefaults.to,
    sortKey: "mrn_dt",
    sortDir: "desc",
  });
  const [tempSearch, setTempSearch] = useState("");
  const [allRows, setAllRows] = useState([]);
  const [displayLimit, setDisplayLimit] = useState(100);
  const [selected, setSelected] = useState(null);
  const [removeStickersLoading, setRemoveStickersLoading] = useState(false);
  const [removeStickersConfirmOpen, setRemoveStickersConfirmOpen] = useState(false);
  const [cancelRejectionLoading, setCancelRejectionLoading] = useState(false);
  const [cancelRejectionConfirmOpen, setCancelRejectionConfirmOpen] = useState(false);
  const [stickerModalOpen, setStickerModalOpen] = useState(false);
  const [stickerMrnId, setStickerMrnId] = useState(null);
  const [stickerSourceRow, setStickerSourceRow] = useState(null);
  const [stickerOpenMode, setStickerOpenMode] = useState(null);
  const [rejectDrawerOpen, setRejectDrawerOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);

  useEffect(() => {
    if (!dateFilterDefaults.from && !dateFilterDefaults.to) return;
    setParams((prev) => {
      if (prev.fromDate === dateFilterDefaults.from && prev.toDate === dateFilterDefaults.to) return prev;
      return { ...prev, fromDate: dateFilterDefaults.from, toDate: dateFilterDefaults.to };
    });
  }, [dateFilterDefaults.from, dateFilterDefaults.to]);

  const fetchMrns = useCallback(async () => {
    setLoading(true);
    try {
      const body = await mrnService.getAll({
        page: 1,
        limit: 5000,
        search: "",
        filters: {
          status: params.status,
          ...(params.fromDate && { from_date: `${params.fromDate} 00:00:00` }),
          ...(params.toDate && { to_date: `${params.toDate} 23:59:59` }),
        },
      });
      setAllRows(body.data ?? []);
      setDisplayLimit(100);
      setSelected(null);
    } catch (err) {
      toast.error(err?.message || "Could not load the MRN list. Please try again.");
      setAllRows([]);
    } finally {
      setLoading(false);
    }
  }, [params.status, params.fromDate, params.toDate]);

  useEffect(() => {
    fetchMrns();
  }, [fetchMrns]);

  const filteredRows = useMemo(() => {
    let data = allRows;
    if (String(tempSearch || "").trim()) {
      data = applyClientSearch(allRows, tempSearch, { skipSort: !!params.sortKey });
    }
    return sortRowsByKey(data, params.sortKey, params.sortDir);
  }, [allRows, tempSearch, params.sortKey, params.sortDir]);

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

  const selectedRecord = useMemo(() => {
    if (selected == null) return null;
    return filteredRows.find((r) => String(r.uid ?? r.id) === String(selected)) || null;
  }, [filteredRows, selected]);

  const openView = useCallback(() => {
    if (!selectedRecord) {
      toast.info("Select a row first to view details.");
      return;
    }
    if (!viewAccess.allowed) return;
    setDetailOpen(true);
  }, [selectedRecord, viewAccess]);

  const openStickerModal = useCallback((mode = "create") => {
    if (!selectedRecord) {
      toast.info("Select a row in the list first.");
      return;
    }
    const uid = selectedRecord.uid;
    if (!uid) {
      toast.error("Could not open the stickers because the MRN ID is missing.");
      return;
    }
    setStickerMrnId(uid);
    setStickerSourceRow(selectedRecord);
    setStickerOpenMode(mode);
    setStickerModalOpen(true);
  }, [selectedRecord]);

  const openNewSticker = useCallback(() => openStickerModal("create"), [openStickerModal]);
  const openApproveSticker = useCallback(() => openStickerModal("approve"), [openStickerModal]);
  const openRejectDrawer = useCallback(() => {
    if (!selectedRecord) {
      toast.info("Select a row in the list first.");
      return;
    }
    if (!selectedRecord.uid) {
      toast.error("Could not reject because the MRN ID is missing.");
      return;
    }
    setRejectDrawerOpen(true);
  }, [selectedRecord]);

  const selectedIsPending =
    selectedRecord && !isMrnStickerGenerated(selectedRecord) && !isMrnStickerRejected(selectedRecord);
  /** IMS New Sticker: any selected row except rejected. Pending shows Generate; generated shows the saved sticker screen. */
  const selectedCanNewSticker = Boolean(selectedRecord && !isMrnStickerRejected(selectedRecord));
  const selectedIsAwaitingApproval = selectedRecord && isMrnAwaitingApproval(selectedRecord);
  const selectedIsRejected =
    selectedRecord && isMrnStickerRejected(selectedRecord) && !isMrnStickerGenerated(selectedRecord);

  const openRemoveConfirm = useCallback(() => setRemoveStickersConfirmOpen(true), []);
  const openCancelRejectionConfirm = useCallback(() => setCancelRejectionConfirmOpen(true), []);
  const getSelectedRow = useCallback(() => selectedRecord, [selectedRecord]);

  const { openNewModal, openApproveModal, openDeleteModal, tableHotkeyProps } = useListDrawerHotkeys({
    module: MODULE,
    bypassModulePermission: isSuperAdmin,
    modalOpen:
      stickerModalOpen ||
      rejectDrawerOpen ||
      detailOpen ||
      removeStickersConfirmOpen ||
      cancelRejectionConfirmOpen,
    selectedId: selected,
    getSelectedRow,
    openAdd: openNewSticker,
    canOpenNew: () => Boolean(canAddMrn && selectedCanNewSticker),
    newBlockedMessage: "Select an MRN row first. Pending rows open Generate. Generated rows open the saved sticker screen.",
    openApprove: openApproveSticker,
    getAuthorizeAccess: () => ({ allowed: canAuthorizeMrn }),
    canApproveSelection: () => Boolean(selectedIsAwaitingApproval),
    approveBlockedMessage: "Select a Generate-status row to scan and approve stickers.",
    openDelete: openRemoveConfirm,
    canDeleteSelection: () =>
      Boolean(canRemoveGeneratedStickers && selected && (isMrnStickerGenerated(selectedRecord) || isMrnStickerDraft(selectedRecord))),
    deleteBlockedMessage: "Select an MRN with generated stickers or a draft to cancel them.",
  });

  const handleRejectSuccess = useCallback(() => {
    setParams((prev) => ({ ...prev, status: "rejected" }));
  }, []);

  const handleCancelRejectionSuccess = useCallback(() => {
    setParams((prev) => ({ ...prev, status: "pending" }));
  }, []);

  const handleCancelRejection = async () => {
    if (!canAuthorizeMrn) {
      toast.error("You do not have permission to cancel this rejection.");
      return;
    }
    if (!selectedRecord || !selectedIsRejected) return;
    const uid = selectedRecord.uid;
    if (!uid) {
      toast.error("Could not cancel the rejection because the MRN ID is missing.");
      return;
    }

    setCancelRejectionLoading(true);
    try {
      const res = await mrnService.cancelRejection(uid);
      if (res?.success === false) {
        throw new Error(res?.message || "Could not cancel the rejection. Please try again.");
      }
      toast.success(res?.message || "Rejection permanently deleted. MRN is back in ERP Pending.");
      setCancelRejectionConfirmOpen(false);
      setSelected(null);
      handleCancelRejectionSuccess();
    } catch (err) {
      toast.error(
        err?.message || err?.payload?.message || "Could not cancel the rejection. Please try again."
      );
    } finally {
      setCancelRejectionLoading(false);
    }
  };

  const handleRemoveGeneratedStickers = async () => {
    if (!canRemoveGeneratedStickers) {
      toast.error("You do not have permission to remove stickers. Delete permission is required.");
      return;
    }
    if (!selectedRecord || !(isMrnStickerGenerated(selectedRecord) || isMrnStickerDraft(selectedRecord))) {
      return;
    }
    const uid = selectedRecord.uid;
    if (!uid) {
      toast.error("Could not cancel the stickers because the MRN ID is missing.");
      return;
    }

    setRemoveStickersLoading(true);
    try {
      const res = await mrnService.delete(uid);
      if (res?.success === false)
        throw new Error(res?.message || "Could not remove the stickers. Please try again.");
      toast.success(res?.message || "Deleted.");
      setRemoveStickersConfirmOpen(false);
      setSelected(null);
      await fetchMrns();
    } catch (err) {
      toast.error(
        err?.message || err?.payload?.message || "Could not remove the stickers. Please try again."
      );
    } finally {
      setRemoveStickersLoading(false);
    }
  };

  const isComparisonView = params.status === "comparison";

  const HEADERS = useMemo(
    () => {
      if (isComparisonView) {
        return [
          ["MRN UID", "uid", (v) => <span className="font-mono font-bold text-slate-700 text-[10px] uppercase">{v ?? "—"}</span>, { width: "100px", fixed: true }],
          // ["MRN No", "mrn_no", (v) => <span className="font-mono font-bold text-slate-700 text-[10px] uppercase">{v ?? "—"}</span>, { width: "100px", fixed: true }],
          ["Date", "mrn_dt", (_v, row) => renderMrnCompareCell(row, "mrn_dt", { date: true }), { width: "140px", wrap: true }],
          ["Coil No", "coil_no", (_v, row) => renderMrnCompareCell(row, row?.comparison?.fields?.coil_no ? "coil_no" : "it_lot_no"), { width: "140px", wrap: true }],
          ["Quantity", "qty", (_v, row) => renderMrnCompareCell(row, row?.comparison?.fields?.qty ? "qty" : "it_recp_qty", { qty: true }), { width: "140px", wrap: true }],
          ["Item Code", "item_code", (_v, row) => renderMrnCompareCell(row, "item_code"), { width: "140px", wrap: true }],
          ["Item Description", "item_desc", (_v, row) => renderMrnCompareCell(row, "item_desc"), { width: "140px", wrap: true }],
          ["Vendor", "acc_name", (_v, row) => {
            const name = row?.ims_source?.acc_name ?? row?.acc_name;
            return (
              <span className="text-slate-800 font-bold text-[10px] uppercase whitespace-normal break-words leading-snug" title={name || ""}>
                {name || (row?.ims_missing ? "—" : "Unknown")}
              </span>
            );
          }, { width: "200px", wrap: true }],
          ["Bill No", "bill_no", (_v, row) => renderMrnCompareCell(row, "bill_no"), { width: "150px", wrap: true }],
          ["Bill Date", "bill_dt", (_v, row) => renderMrnCompareCell(row, "bill_dt", { date: true }), { width: "140px", wrap: true }],
          ["Mismatch", "has_comparison_mismatch", renderMrnMismatchSummary, { width: "130px", wrap: true }],
        ];
      }
      return [
      ["MRN UID", "uid", (v) => <span className="font-mono font-bold text-slate-700 text-[10px] uppercase">{v ?? "—"}</span>, { width: "100px", fixed: true }],
      // ["MRN No", "mrn_no", (v) => <span className="font-mono font-bold text-slate-700 text-[10px] uppercase">{v ?? "—"}</span>, { width: "100px", fixed: true }],
      ["Date", "mrn_dt", (v) => <span className="text-slate-600 font-bold text-[10px] uppercase">{formatDay(v)}</span>, { width: "100px" }],
      ["Lot / Heat No", "heat_no", (v) => <span className="font-bold text-slate-700 text-[11px] uppercase tracking-tighter">{v || "—"}</span>, { width: "140px" }],
      ["Quantity", "qty", (_v, row) => renderMrnQtyCell(mrnQty(row)), { width: "100px", cardRender: (_v, row) => renderMrnQtyCell(mrnQty(row)) }],
      ["Coil No", "coil_no", (_v, row) => <span className="font-bold text-slate-700 text-[11px] uppercase tracking-tighter">{mrnCoilNo(row) || "—"}</span>, { width: "140px" }],
      // ["Unit", "it_unit", (v) => <span className="text-[10px] font-bold text-slate-600 tabular-nums">{v ?? "—"}</span>, { width: "70px" }],
      ["Vendor", "acc_name", (v) => (
        <span className="text-slate-800 font-bold text-[10px] uppercase whitespace-normal break-words leading-snug" title={v || ""}>
          {v || "Unknown"}
        </span>
      ), { width: "220px", wrap: true }],
      ["Item Code", "item_code", (v) => (
        <span className="text-slate-700 font-bold text-[10px] uppercase truncate" title={v || ""}>{v || "—"}</span>
      ), { width: "180px" }],
      ["Item Description", "item_desc", (v) => (
        <span className="text-slate-700 font-medium text-[10px] uppercase truncate" title={v || ""}>{v || "—"}</span>
      ), { width: "180px" }],
      ["Sticker Status", "status", renderMrnStickerStatus, { width: "150px" }],
      ["Bill No", "bill_no", (v) => <span className="font-bold text-slate-700 text-[11px] uppercase tracking-tighter">{v || "—"}</span>, { width: "140px" }],
      ["Bill Date", "bill_dt", (v) => <span className="text-slate-600 font-bold text-[10px] uppercase">{formatDay(v)}</span>, { width: "100px" }],
      auditNameHeader("Created By", "userc"),
      ["Created At", "datec", (v) => <span className="text-[10px] text-slate-400 font-medium tabular-nums">{formatDateTimeLocalLabel(v) || "—"}</span>, { width: "150px", copyValue: (r) => formatDateTimeLocalLabel(r?.datec) || "—" }],
      auditNameHeader("Generated By", "created_by_name", { width: "120px", when: isMrnStickerGenerated }),
      auditTimeHeader("Generated At", "created_at", { width: "150px", when: isMrnStickerGenerated }),
      ["Last Action", "last_action", renderMrnLastAction, {
        width: "110px",
        copyValue: (r) => resolveMrnLastAction(r) || "—",
      }],
      ["Last Action By", "last_action_by", (_v, row) => auditNameCell(mrnLastActionBy(row)), {
        width: "120px",
        copyValue: (r) => formatAuditPersonName(mrnLastActionBy(r)) || "—",
      }],
      ["Last Action At", "last_action_at", (_v, row) => auditTimeCell(mrnLastActionAt(row)), {
        width: "150px",
        copyValue: (r) => {
          const at = mrnLastActionAt(r);
          return at ? formatDateTime(at) : "—";
        },
      }],
    ];
    },
    [isComparisonView]
  );

  const { exporting, handleExport, exportDisabled } = useListPageExport({
    moduleName: "MRN Entry",
    rows: filteredRows,
    headers: HEADERS,
  });

  const extraFilters = useMemo(
    () => [{
      label: "Sticker Status",
      key: "mrnStatus",
      value: params.status,
      options: [
        { label: "Pending + Generated", value: "pending" },
        { label: "Approved", value: "approved" },
        { label: "Rejected", value: "rejected" },
        { label: "Comparison", value: "comparison" },
        { label: "All", value: "all" },
      ],
    }],
    [params.status]
  );

  const handleFilterApply = (data) => {
    setParams((p) => ({
      ...p,
      status: data.mrnStatus || p.status,
      fromDate: data.fromDate ?? p.fromDate,
      toDate: data.toDate ?? p.toDate,
    }));
  };

  const handleFilterReset = () => {
    setTempSearch("");
    setParams({
      status: "pending",
      fromDate: dateFilterDefaults.from,
      toDate: dateFilterDefaults.to,
      sortKey: "mrn_dt",
      sortDir: "desc",
    });
  };

  return (
    <div className={`${IMS_LIST_PAGE_SHELL} font-sans`}>
      <div className="bg-white border border-slate-300 flex flex-col flex-1 min-h-0 rounded-none shadow-sm overflow-hidden">
        <ListPageToolbar>
          <ListPageToolbarLayout
            actions={
              <div className="flex flex-wrap items-center gap-2 w-full min-w-0">
                {canAddMrn ? (
                  <button
                    type="button"
                    disabled={!selectedCanNewSticker}
                    onClick={openNewModal}
                    title="Select a row, then New Sticker. Pending opens Generate. Already generated opens the saved sticker screen, like IMS."
                    className="rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white border border-indigo-600 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Plus size={16} strokeWidth={2} />
                    <span>New Sticker</span>
                  </button>
                ) : null}

                {canAuthorizeMrn ? (
                  <button
                    type="button"
                    disabled={!selectedIsAwaitingApproval}
                    onClick={openApproveModal}
                    title="Select a Generate-status row to scan and approve stickers. Shortcut: Ctrl+A."
                    className="rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-600 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <ShieldCheck size={16} strokeWidth={2} />
                    <span>Approve</span>
                  </button>
                ) : null}

                {canAuthorizeMrn ? (
                  <button
                    type="button"
                    disabled={!selectedIsPending}
                    onClick={openRejectDrawer}
                    title="Select a pending MRN row to reject before sticker generation."
                    className="rounded-none h-9 text-[11px] font-bold uppercase px-4 shadow-none flex items-center justify-center gap-2 bg-white text-rose-700 border border-rose-300 hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <ShieldX size={16} strokeWidth={2} />
                    <span>Reject</span>
                  </button>
                ) : null}

                <ActionButton
                  variant="outline"
                  label="View Profile"
                  icon={Eye}
                  disabled={!selected}
                  onClick={openView}
                  className="rounded-none h-9 bg-white text-[11px] font-bold uppercase px-4 border-slate-300 shadow-none"
                />

                {canAuthorizeMrn && selected && selectedIsRejected ? (
                  <button
                    type="button"
                    onClick={openCancelRejectionConfirm}
                    disabled={cancelRejectionLoading || loading}
                    className="rounded-none h-9 text-[11px] font-bold uppercase px-4 border border-amber-300 bg-white text-amber-800 hover:bg-amber-50 flex items-center justify-center gap-2 shadow-none disabled:opacity-40 disabled:cursor-not-allowed"
                    title="Permanently delete the rejection register and local MRN row (before bill or Store Out)."
                  >
                    {cancelRejectionLoading ? (
                      <Loader2 size={14} className="animate-spin shrink-0" aria-hidden />
                    ) : (
                      <Undo2 size={14} className="shrink-0" aria-hidden />
                    )}
                    Cancel rejection
                  </button>
                ) : null}

                {canRemoveGeneratedStickers && selected && (isMrnStickerGenerated(selectedRecord) || isMrnStickerDraft(selectedRecord)) ? (
                  <button
                    type="button"
                    onClick={openDeleteModal}
                    disabled={removeStickersLoading || loading}
                    className="rounded-none h-9 text-[11px] font-bold uppercase px-4 border border-rose-300 bg-white text-rose-700 hover:bg-rose-50 flex items-center justify-center gap-2 shadow-none disabled:opacity-40 disabled:cursor-not-allowed"
                    title="Delete the coil stickers for this MRN. Shortcut: Delete. Coils that are already stored in prevent cancellation."
                  >
                    {removeStickersLoading ? (
                      <Loader2 size={14} className="animate-spin shrink-0" aria-hidden />
                    ) : (
                      <Trash2 size={14} className="shrink-0" aria-hidden />
                    )}
                    Cancel stickers
                  </button>
                ) : null}

                <div className="hidden sm:block w-px h-6 bg-slate-300 mx-1" />
                <MasterRefreshButton loading={loading} onClick={() => fetchMrns()} />
              </div>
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
            key={`${params.fromDate}-${params.toDate}-${params.status}`}
            showDate
            fromDate={params.fromDate}
            toDate={params.toDate}
            minDate={dateFilterDefaults.minDate}
            maxDate={dateFilterDefaults.maxDate}
            extraFilters={extraFilters}
            onApply={handleFilterApply}
            onReset={handleFilterReset}
            searchValue={tempSearch}
            onSearchChange={setTempSearch}
            searchPlaceholder="Search by document, lot, or MRN"
            searchLabel="MRN Search"
            searchVariant="quick"
            showSearchButton
            applyOnSearchEnter
            applyExtrasOnChange={false}
          />
        </ListPageFilterStrip>

        <div className="flex-1 min-h-0 h-0 relative bg-white flex flex-col overflow-hidden isolate z-0">
          <DataTable
            headers={HEADERS}
            data={items}
            loading={loading}
            viewMode={viewMode}
            allowCopy
            showSelection
            {...tableHotkeyProps}
            emptyIcon={ClipboardCheck}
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
            onRowDoubleClick={() => {
              if (!selectedRecord) return;
              if (canAddMrn && selectedCanNewSticker) openNewSticker();
              else if (isMrnAwaitingApproval(selectedRecord) && canAuthorizeMrn) openApproveSticker();
              else openView();
            }}
            getRowId={(row) => String(row.uid ?? row.id ?? "")}
            onLoadMore={() => {
              if (!loading && items.length < totalItems) setDisplayLimit((n) => n + 100);
            }}
            hasMore={items.length < totalItems}
            totalItems={totalItems}
            emptyMessage={
              params.status === "pending" || params.status === "generate"
                ? "No pending or awaiting-approval MRNs for this date range"
                : params.status === "approved"
                    ? "No approved MRNs for this date range"
                    : params.status === "rejected"
                      ? "No rejected MRNs for this date range"
                      : params.status === "comparison"
                        ? "No ERP and database mismatches for this date range"
                        : "No MRN records for this date range"
            }
            emptySubMessage={
              params.status === "comparison"
                ? "This view shows differences between live ERP MRN data and the record saved in RM Store when stickers were generated."
                : "Set the from and to dates and search, then select a row to view its profile or create a sticker."
            }
            cardConfig={{ titleKey: "uid", badgeIndices: [7], detailIndices: [2, 3, 6], footerKey: "mrn_dt" }}
            getRowClassName={
              isComparisonView
                ? () => "bg-rose-50 group-hover:bg-rose-50 [&_td]:!bg-rose-50"
                : undefined
            }
          />
        </div>

        <AppListFooter
          shown={items.length}
          total={totalItems}
          noun="Entries"
          selected={selected}
          selectedRecord={selectedRecord}
          selectionLabel={rmStoreMrnPortalSelectionLabel(isComparisonView)}
          onClearSelection={() => setSelected(null)}
          {...footerFilter}
        />
      </div>

      <GlobalDetailModal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title="MRN Details"
        icon={ClipboardCheck}
      >
        {selectedRecord ? (
          <MasterDetailBody>
            <MasterDetailHero
              eyebrow={isMrnStickerGenerated(selectedRecord) ? "Saved in RM Store" : "Pending from ERP"}
              icon={ClipboardCheck}
              title={selectedRecord.acc_name}
              badge={`MRN ${selectedRecord.mrn_no ?? "—"} · ${formatDay(selectedRecord.mrn_dt)}`}
            />

            {isMrnStickerGenerated(selectedRecord) ? (
              <MasterDetailProse label="About this record" tone="indigo">
                The values below were saved in RM Store when the coil stickers were generated. They are not live ERP MRN data.
              </MasterDetailProse>
            ) : null}

            <MasterDetailGrid columns={2}>
              <MasterDetailSection label="MRN no." tone="indigo">
                <span>{selectedRecord.mrn_no ?? "—"}</span>
              </MasterDetailSection>
              <MasterDetailSection label="MRN date" tone="white">
                <span>{formatDay(selectedRecord.mrn_dt)}</span>
              </MasterDetailSection>
            </MasterDetailGrid>

            <MasterDetailSection label="UID" tone="white">
              <span>{selectedRecord.uid || "—"}</span>
            </MasterDetailSection>

            <MasterDetailGrid columns={2}>
              <MasterDetailKV label="Bill no." value={selectedRecord.bill_no || "—"} />
              <MasterDetailKV label="Bill date" value={formatDay(selectedRecord.bill_dt)} />
            </MasterDetailGrid>

            <MasterDetailGrid columns={2}>
              <MasterDetailKV label="Acc. code" value={selectedRecord.acc_code ?? "—"} />
              <MasterDetailKV label="FY" value={selectedRecord.fyid ?? "—"} />
            </MasterDetailGrid>

            <MasterDetailSection label="Item code" tone="white">
              <span>{selectedRecord.item_code || "—"}</span>
            </MasterDetailSection>

            <MasterDetailKV label="ERP item code" value={selectedRecord.item_dcode ?? "—"} />

            {selectedRecord.item_desc ? (
              <MasterDetailProse label="Item description" tone="slate">
                {selectedRecord.item_desc}
              </MasterDetailProse>
            ) : null}

            <MasterDetailKV
              label="Total quantity"
              value={`${parseFloat(mrnQty(selectedRecord) || 0).toLocaleString()} ${selectedRecord.it_unit || ""}`.trim()}
              valueClassName="text-emerald-700 text-base tabular-nums"
            />

            <MasterDetailKV label="Coil no." value={mrnCoilNo(selectedRecord) || "—"} />

            <MasterDetailKV
              label="Sticker status"
              value={
                isMrnStickerRejected(selectedRecord)
                  ? "Rejected"
                  : isMrnStickerApproved(selectedRecord)
                    ? "Approved"
                    : isMrnAwaitingApproval(selectedRecord)
                      ? "Generate"
                      : isMrnStickerDraft(selectedRecord)
                        ? "Draft"
                        : "Pending"
              }
              valueClassName={
                isMrnStickerRejected(selectedRecord)
                  ? "text-rose-700"
                  : isMrnStickerApproved(selectedRecord)
                    ? "text-emerald-700"
                    : isMrnAwaitingApproval(selectedRecord)
                      ? "text-indigo-700"
                      : isMrnStickerDraft(selectedRecord)
                        ? "text-sky-700"
                        : "text-amber-700"
              }
            />

            {resolveMrnLastAction(selectedRecord) ? (
              <MasterDetailGrid columns={3}>
                <MasterDetailKV label="Last action" value={resolveMrnLastAction(selectedRecord)} />
                <MasterDetailKV
                  label="Last action by"
                  value={formatAuditPersonName(mrnLastActionBy(selectedRecord)) || "—"}
                />
                <MasterDetailKV
                  label="Last action at"
                  value={
                    mrnLastActionAt(selectedRecord)
                      ? formatDateTime(mrnLastActionAt(selectedRecord))
                      : "—"
                  }
                />
              </MasterDetailGrid>
            ) : null}

            {isMrnStickerGenerated(selectedRecord) ? (
              <MasterDetailGrid columns={2}>
                <MasterDetailKV
                  label="Generated by"
                  value={formatAuditPersonName(selectedRecord.created_by_name) || "—"}
                  valueClassName="text-indigo-700 font-bold"
                />
                <MasterDetailKV
                  label="Generated at"
                  value={formatDateTime(selectedRecord.created_at) || "—"}
                  valueClassName="text-indigo-700 font-bold"
                />
              </MasterDetailGrid>
            ) : null}

            {isMrnStickerGenerated(selectedRecord) ? (
              <MasterDetailGrid columns={1}>
                <MrnDocPreviewRow
                  label="TC Document"
                  path={selectedRecord.tc_file_path}
                  remark={selectedRecord.tc_remark}
                />
                <MrnDocPreviewRow
                  label="RMTC Document"
                  path={selectedRecord.rmtc_file_path}
                  remark={selectedRecord.rmtc_remark}
                />
              </MasterDetailGrid>
            ) : null}
          </MasterDetailBody>
        ) : null}
      </GlobalDetailModal>

      <MrnStickerRemoveConfirmModal
        open={removeStickersConfirmOpen}
        mrnNo={selectedRecord?.mrn_no}
        loading={removeStickersLoading}
        moduleSlug={MODULE}
        onClose={() => {
          if (!removeStickersLoading) setRemoveStickersConfirmOpen(false);
        }}
        onConfirm={handleRemoveGeneratedStickers}
      />

      <MrnStickerModal
        open={stickerModalOpen}
        openMode={stickerOpenMode}
        mrnId={stickerMrnId}
        sourceRow={stickerSourceRow}
        onClose={() => {
          setStickerModalOpen(false);
          setStickerMrnId(null);
          setStickerSourceRow(null);
          setStickerOpenMode(null);
        }}
        onSuccess={() => fetchMrns()}
      />

      <MrnRejectionCancelConfirmModal
        open={cancelRejectionConfirmOpen}
        mrnNo={selectedRecord?.mrn_no}
        mrnUid={selectedRecord?.uid}
        loading={cancelRejectionLoading}
        onClose={() => {
          if (!cancelRejectionLoading) setCancelRejectionConfirmOpen(false);
        }}
        onConfirm={handleCancelRejection}
      />

      <MrnRejectDrawer
        open={rejectDrawerOpen}
        row={selectedRecord}
        onClose={() => setRejectDrawerOpen(false)}
        onSuccess={handleRejectSuccess}
      />
    </div>
  );
}
