"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Check, Loader2, Layers, ScanLine, AlertCircle, Package, QrCode, X, ShieldAlert, Upload, FileText, Trash2 as TrashIcon } from "lucide-react";
import { useSelector } from "react-redux";
import { toast } from "react-toastify";

import "@/apps/ims/lib/config/inwardUi.theme.css";

import { uploadAccept, uploadUrl } from "@/lib/documents";
import FilePreviewLink from "@/ui/common/system/FilePreviewLink";
import { lookupCoilByUid, lookupCoils } from "@/apps/rmstore/lib/services/coil";
import { mrnService } from "@/apps/rmstore/lib/services/mrn";
import {
  inProcessRequestService,
  IPR_REQUEST_TYPE,
  IPR_DOWNSTREAM,
  IPR_REQUEST_TYPE_LABEL,
  IPR_REJECTION_SCOPE_LABEL,
  reassignJcNo,
} from "@/apps/rmstore/lib/services/inProcessRequest";
import RmStoreDrawerFooter from "@/apps/rmstore/lib/helpers/RmStoreDrawerFooter";
import { extractCoilUid, normalizeScanInput, coilUidDisplayLabel, stickerUidsMatch } from "@/apps/rmstore/lib/helpers/qrScan";
import { useHtml5QrScanner } from "@/platform/hooks/scan/useHtml5QrScanner";
import QrScannerOverlay from "@/ui/common/scan/QrScannerOverlay";
import Drawer from "@/ui/primitives/Drawer";
import Snackbar from "@/ui/primitives/Snackbar";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import TypeableSuggestField from "@/ui/common/forms/TypeableSuggestField";
import ModuleSopAcknowledgment from "@/ui/common/system/ModuleSopAcknowledgment";
import { OK_INPUT } from "@/ui/common/Constants";
import { useDeviceScanSettings } from "@/platform/hooks/scan/useDeviceScanSettings";
import LaserScanField from "@/ui/common/scan/LaserScanField";
import { getScanInputPlaceholder, isLaserScanEnabled } from "@/platform/utils/device/deviceScanSettings";
import { SCAN_SNACK_MSG, useScanSnackbarActions } from "@/platform/utils/global";
import { prepareQrScanSession, unlockScanAudio, playScanSuccessBeep } from "@/platform/utils/global/scanFeedback";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { fetchAllListPages } from "@/ui/common/list/clientListSearch";
import StoreInRequestForm from "@/apps/rmstore/modules/in-process-request/StoreInRequestForm";
import ConsumeRequestForm from "@/apps/rmstore/modules/in-process-request/ConsumeRequestForm";
import UpdateCoilStatusForm from "@/apps/rmstore/modules/in-process-request/UpdateCoilStatusForm";
import ApprovalStatusToggle from "@/apps/rmstore/modules/shared/ApprovalStatusToggle";
import { isCoilEligibleForIprRejection, iprRejectionIneligibleMessage, iprRejectionPendingStoreInMessage, iprStoreInScanError, findRejectionCoilsBlockedByPendingStoreIn, filterCoilsForRejectionLot } from "@/apps/rmstore/lib/utils/iprRejectionEligibility";
import { isIssuedToShopFloor } from "@/apps/rmstore/lib/utils/saMinusInventory";
import { canSubmitInProcessRejection, issueRmSelectionMode } from "@/apps/rmstore/lib/utils/rmstoreSpecialPermissions";
import { getSuperAdminRowRmColor } from "@/apps/rmstore/lib/utils/issueRmWireSelect";
import { productionErpHelpers } from "@/apps/rmstore/lib/services/production";
import { issueRequestService } from "@/apps/rmstore/lib/services/issueRequest";
import { ISSUE_REQUEST_MACHINE_JOB_CARD_LOCK } from "@/apps/rmstore/lib/config/app.config";

const MODULE = "rm_in_process_request";
const REASSIGN_JC_FETCH_LIMIT = 5000;
const SCANNER_ID = "rm-in-process-request-scanner";

function sourceJobCardKey(coil) {
  return String(coil?.source_pjobcardno || coil?.pjobcardno || "").trim().toUpperCase();
}

const SNACK_DUR = { short: 3200, med: 4000, long: 5200 };
const INITIAL_SNACK = { open: false, variant: "success", title: "", message: "", duration: SNACK_DUR.med };

/** Same accent tokens as IMS QC Pending  type picker. */
const TYPE_PICKER_ACCENT = {
  emerald: {
    card: "border-emerald-300 bg-emerald-50/60 hover:border-emerald-400 hover:bg-emerald-50",
    title: "text-emerald-900",
    banner: "border-emerald-200 bg-emerald-50 text-emerald-900",
  },
  amber: {
    card: "border-amber-300 bg-amber-50/60 hover:border-amber-400 hover:bg-amber-50",
    title: "text-amber-900",
    banner: "border-amber-200 bg-amber-50 text-amber-900",
  },
  yellow: {
    card: "border-yellow-300 bg-yellow-50/60 hover:border-yellow-400 hover:bg-yellow-50",
    title: "text-yellow-900",
    banner: "border-yellow-300 bg-yellow-50 text-yellow-900",
  },
  teal: {
    card: "border-teal-300 bg-teal-50/60 hover:border-teal-400 hover:bg-teal-50",
    title: "text-teal-900",
    banner: "border-teal-200 bg-teal-50 text-teal-900",
  },
  rose: {
    card: "border-rose-300 bg-rose-50/60 hover:border-rose-400 hover:bg-rose-50",
    title: "text-rose-900",
    banner: "border-rose-200 bg-rose-50 text-rose-900",
  },
  indigo: {
    card: "border-indigo-300 bg-indigo-50/60 hover:border-indigo-400 hover:bg-indigo-50",
    title: "text-indigo-900",
    banner: "border-indigo-200 bg-indigo-50 text-indigo-900",
  },
};

const IPR_FLOW = {
  GENERATE_ROOT_CARD: "generate_root_card",
  REJECTION: "rejection",
  UPDATE_STATUS: "update_status",
};

const FLOW_OPTIONS = [
  {
    id: IPR_FLOW.GENERATE_ROOT_CARD,
    title: "Generate Root Card",
    description: "Create a new root card for the coil",
    accent: "emerald", // Green shade ke liye ("emerald" ya "green")
    Icon: FileText,
  },
  {
    id: IPR_FLOW.REJECTION,
    title: "In-process Rejection",
    description: "Reject from the machine",
    accent: "rose",
    Icon: ShieldAlert,
  },
  {
    id: IPR_FLOW.UPDATE_STATUS,
    title: "Update Coil Status",
    description: "Full consume or leftover — updates immediately",
    accent: "indigo",
    Icon: Layers,
  },
];

const REJECTION_TYPE_OPTIONS = [
  {
    id: "coil",
    title: IPR_REJECTION_SCOPE_LABEL.coil,
    description: "Only the scanned coil",
    accent: "amber",
    Icon: Package,
  },
  {
    id: "lot",
    title: IPR_REJECTION_SCOPE_LABEL.lot,
    description: "Every rejectable coil in the lot (store or shop floor)",
    accent: "yellow",
    Icon: Layers,
  },
];

function fetchIprReasonSuggestions(search = "", requestType = IPR_REQUEST_TYPE.REJECTION) {
  return inProcessRequestService
    .getReasons({ search, request_type: requestType })
    .then((res) => (Array.isArray(res?.data) ? res.data : []));
}

/** Scan / QR snackbar copy — not the long API `message` used on register-style screens. */
function shouldUseIprScanSaveMessage({
  isUpdateStatusFlow,
  mode,
  requestFlowPicked,
  isConsume,
  isStoreIn,
  isRejectionFlow,
}) {
  if (isUpdateStatusFlow) return true;
  if (mode === "add" && requestFlowPicked && (isConsume || isStoreIn || isRejectionFlow)) return true;
  return false;
}

function buildIprScanSaveMessage({
  coils,
  requestType,
  reassignEnabled,
  reassignJobCardNo,
  res,
}) {
  const first = coils?.[0];
  const uid = String(first?.coil_no_uid || "").trim();
  const label = uid || "Coil";
  const data = res?.data ?? null;
  const balance =
    Number(data?.balance_qty ?? first?.remaining_qty ?? 0) || 0;
  const downstream = data?.downstream ?? null;

  if (requestType === IPR_REQUEST_TYPE.CONSUME) {
    const dataCoils = Array.isArray(data?.coils) ? data.coils : [];
    const wasReassign = reassignEnabled || dataCoils.some((c) => c?.reassign === true && Number(c?.remaining_qty ?? 0) > 0);
    if (wasReassign) {
      const used = Number(first?.consumed_qty ?? dataCoils[0]?.consumed_qty ?? 0) || 0;
      const target = String(reassignJobCardNo || dataCoils[0]?.pjobcardno || "").trim();
      if (target && used > 0) {
        return `${label} · ${used.toLocaleString()} consumed · balance on shop floor → ${target}`;
      }
      if (target) return `${label} · reassign → ${target} (shop floor)`;
      return `${label} · reassign saved`;
    }
    if (downstream === IPR_DOWNSTREAM.PENDING_STORE_IN && balance > 0) {
      return `${label} · balance ${balance.toLocaleString()} → Store In Pending`;
    }
    return `${label} · consume saved`;
  }

  if (requestType === IPR_REQUEST_TYPE.STORE_IN) {
    if (downstream === IPR_DOWNSTREAM.PENDING_STORE_IN) {
      return `${label} · store-in queued`;
    }
    return `${label} · store-in saved`;
  }

  if (requestType === IPR_REQUEST_TYPE.REJECTION) {
    return `${label} · rejection saved`;
  }

  return `${label} · saved`;
}

function mapCoilRow(c, extras = {}) {
  const qty = Number(c.qty) || 0;
  const original = c.original_qty != null ? Number(c.original_qty) : qty;

  if (extras.forStoreIn) {
    const shopQty = Number(c.qty) || 0;
    const remaining = c.remaining_qty != null ? Number(c.remaining_qty) : shopQty;
    return {
      coil_no_uid: c.coil_no_uid,
      qty: remaining,
      original_qty: shopQty,
      remaining_qty: remaining,
      consumed_qty: Math.max(0, shopQty - remaining),
      item_code: c.item_code,
      item_dcode: c.item_dcode ?? c.itemdcode ?? null,
      item_desc: c.item_desc,
      heat_no: c.heat_no,
      mrn_uid: c.mrn_uid,
      mrn_no: c.mrn_no,
      location_id: c.location_id ?? null,
      location_no: c.location_no || null,
      out_uid: c.out_uid ?? null,
      pjobcardno: c.pjobcardno || null,
      macname: c.macname || null,
      fg_item_code: c.fg_item_code || null,
      fg_item_desc: c.fg_item_desc || null,
      status: c.status,
      source: extras.source || c.source || "scan",
      is_seed_scan: Boolean(extras.is_seed_scan ?? c.is_seed_scan),
    };
  }

  if (extras.forConsume) {
    const consumed =
      extras.consumed_qty != null
        ? Number(extras.consumed_qty)
        : c.consumed_qty != null
          ? Number(c.consumed_qty)
          : original;
    const used = Number.isFinite(consumed) ? Math.max(0, Math.min(original, consumed)) : original;
    const remaining = Math.max(0, original - used);
    const partialDefault =
      extras.partial_qty != null
        ? Boolean(extras.partial_qty)
        : c.partial_qty != null
          ? Boolean(c.partial_qty)
          : used < original;
    return {
      coil_no_uid: c.coil_no_uid,
      qty: original,
      original_qty: original,
      consumed_qty: used,
      remaining_qty: remaining,
      partial_qty: partialDefault,
      item_code: c.item_code,
      item_dcode: c.item_dcode ?? c.itemdcode ?? null,
      item_desc: c.item_desc,
      heat_no: c.heat_no,
      mrn_uid: c.mrn_uid,
      mrn_no: c.mrn_no,
      location_id: c.location_id ?? null,
      location_no: c.location_no || null,
      out_uid: c.out_uid ?? null,
      pjobcardno: c.pjobcardno || null,
      macname: c.macname || null,
      source_pjobcardno: c.source_pjobcardno || c.reassign_target_pjobcardno || c.pjobcardno || null,
      source_macname: c.source_macname || c.reassign_target_macname || c.macname || null,
      fg_item_code: c.fg_item_code || null,
      fg_item_desc: c.fg_item_desc || null,
      status: c.status,
      source: extras.source || c.source || null,
      is_seed_scan: Boolean(extras.is_seed_scan ?? c.is_seed_scan),
    };
  }

  const remaining =
    extras.remaining_qty != null
      ? Number(extras.remaining_qty)
      : c.remaining_qty != null
        ? Number(c.remaining_qty)
        : original;
  return {
    coil_no_uid: c.coil_no_uid,
    qty,
    original_qty: original,
    remaining_qty: remaining,
    consumed_qty: Math.max(0, original - remaining),
    item_code: c.item_code,
    item_dcode: c.item_dcode ?? c.itemdcode ?? null,
    item_desc: c.item_desc,
    heat_no: c.heat_no,
    mrn_uid: c.mrn_uid,
    mrn_no: c.mrn_no,
    location_id: c.location_id ?? null,
    location_no: c.location_no || null,
    out_uid: c.out_uid ?? null,
    pjobcardno: c.pjobcardno || null,
    macname: c.macname || null,
    fg_item_code: c.fg_item_code || null,
    fg_item_desc: c.fg_item_desc || null,
    status: c.status,
    source: extras.source || c.source || null,
    is_seed_scan: Boolean(extras.is_seed_scan ?? c.is_seed_scan),
  };
}

function proposedFromCoil(c, remaining) {
  const qty = Number(remaining);
  return {
    temp_id: `ret-${String(c.coil_no_uid).toLowerCase()}`,
    coil_no_uid: c.coil_no_uid,
    from_coil_uid: c.coil_no_uid,
    qty: Number.isFinite(qty) ? qty : 0,
    item_code: c.item_code || null,
    item_desc: c.item_desc || null,
    heat_no: c.heat_no || null,
    mrn_uid: c.mrn_uid || null,
    mrn_no: c.mrn_no ?? null,
  };
}

/** Register view/edit — FG/JC from coil helper when IPR row has no FG fields. */
async function mergeCoilDisplayFromLookup(coils = []) {
  return Promise.all(
    coils.map(async (c) => {
      if (String(c?.fg_item_code || "").trim()) return c;
      const uid = String(c?.coil_no_uid || "").trim();
      if (!uid) return c;
      try {
        const live = await lookupCoilByUid(uid, MODULE);
        if (!live) return c;
        return {
          ...c,
          fg_item_code: live.fg_item_code ?? c.fg_item_code ?? null,
          fg_item_desc: live.fg_item_desc ?? c.fg_item_desc ?? null,
          pjobcardno: c.pjobcardno || live.pjobcardno || null,
          macname: c.macname || live.macname || null,
          mrn_uid: c.mrn_uid || live.mrn_uid || null,
        };
      } catch {
        return c;
      }
    })
  );
}

export default function InProcessRequestModal({
  open,
  onClose,
  onSuccess,
  editData = null,
  mode = "add",
  onGenerateRootCard,
}) {
  const canAccess = useCanAccess();
  const canApprove = canAccess(MODULE, "authorize").allowed;
  const currentUser = useSelector((s) => s.auth?.user);
  const authRole = useSelector((s) => s.auth?.role);
  const actorName =
    currentUser?.name || currentUser?.full_name || currentUser?.username || "You";

  const isEdit = mode === "edit";
  const isApprove = mode === "approve";
  const isView = mode === "view";
  const readOnly = isView;
  const sopPermissionType = isApprove ? "authorize" : isEdit ? "edit" : "add";
  const [saving, setSaving] = useState(false);
  const [requestFlow, setRequestFlow] = useState(IPR_FLOW.REJECTION);
  const [requestFlowPicked, setRequestFlowPicked] = useState(false);
  const [requestType, setRequestType] = useState(IPR_REQUEST_TYPE.REJECTION);
  const [requestTypePicked, setRequestTypePicked] = useState(false);
  const [rejectionType, setRejectionType] = useState("coil");
  const [typePicked, setTypePicked] = useState(false);
  const [reason, setReason] = useState("");
  const [remarks, setRemarks] = useState("");
  const [attachments, setAttachments] = useState([]);
  /** Per-file attachment remarks: Invoice Receiving only (not used on IPR). */
  const [attachmentRemarks, setAttachmentRemarks] = useState([]);
  const [approved, setApproved] = useState(false);
  const [coils, setCoils] = useState([]);
  const [proposedCoils, setProposedCoils] = useState([]);
  const [manualLotNo, setManualLotNo] = useState("");
  const [manualCoilId, setManualCoilId] = useState("");
  const [loadingLot, setLoadingLot] = useState(false);
  const [seedCoilUid, setSeedCoilUid] = useState(null);
  /** Scanned coil held between the scan step and the Coil/Lot choice. */
  const [pendingCoil, setPendingCoil] = useState(null);
  /** Update Coil Status — full consume (default) or leftover with consumed qty. */
  const [consumeMode, setConsumeMode] = useState("full");
  const [leftoverConsumedQty, setLeftoverConsumedQty] = useState("");
  const [reassignEnabled, setReassignEnabled] = useState(false);
  const [reassignJobCardNo, setReassignJobCardNo] = useState("");
  const [reassignMachine, setReassignMachine] = useState("");
  const reassignTargetSnapshotRef = useRef(null);
  const coilsRef = useRef([]);
  coilsRef.current = coils;
  const reassignJcFilteredListCacheRef = useRef(null);

  const clearReassignJcDropdownCaches = useCallback(() => {
    reassignJcFilteredListCacheRef.current = null;
  }, []);
  const requestTypeRef = useRef(requestType);
  requestTypeRef.current = requestType;
  const requestFlowRef = useRef(requestFlow);
  requestFlowRef.current = requestFlow;

  const isRejectionScanContext = () =>
    requestFlowRef.current === IPR_FLOW.REJECTION ||
    requestTypeRef.current === IPR_REQUEST_TYPE.REJECTION;

  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [validatingCoil, setValidatingCoil] = useState(false);
  const [snackbar, setSnackbar] = useState(INITIAL_SNACK);
  const [errors, setErrors] = useState({});

  const { laserScan, keyboardType, showPhoneQr } = useDeviceScanSettings();
  const showLaserUi = laserScan || isLaserScanEnabled();
  const scanBtnCount = (showPhoneQr ? 1 : 0) + (showLaserUi ? 1 : 0);
  const scanBtnFill = scanBtnCount > 1 ? "flex-1 basis-0 min-w-0 w-full" : "w-full";

  const scanToastRef = useRef({});
  const tryAddCoilRef = useRef(async () => {});
  const gateScanRef = useRef(async () => {});
  /** Camera decodes route to the scan step while it is open, else to the form. */
  const scanGateOpenRef = useRef(false);
  const sopAckRef = useRef(null);
  const rejectionTypeRef = useRef(rejectionType);
  rejectionTypeRef.current = rejectionType;
  /** Bumped on every reset so a slow scan cannot apply to a newer session. */
  const scanSessionRef = useRef(0);

  const isStoreIn = requestType === IPR_REQUEST_TYPE.STORE_IN;
  /** Consume is whole-coil only, so it never asks the Coil/Lot question. */
  const isConsume = requestType === IPR_REQUEST_TYPE.CONSUME;
  const isTransfer = requestType === IPR_REQUEST_TYPE.TRANSFER;
  const isRejection = requestType === IPR_REQUEST_TYPE.REJECTION;
  const helperPerms = useMemo(
    () => ({ permission_module: MODULE, permission_action: "view" }),
    []
  );
  const reassignRowRmColor = getSuperAdminRowRmColor(0);
  const rmSelectionMode = issueRmSelectionMode(currentUser, authRole);

  const isRejectionFlow = requestFlow === IPR_FLOW.REJECTION;
  const isUpdateStatusFlow = requestFlow === IPR_FLOW.UPDATE_STATUS;

  /** Step 0 — Flow picker (Rejection vs Update Status). */
  const showRequestFlowPicker = mode === "add" && !requestFlowPicked;

  /** Step 1 — scan seed coil. Both flows start with scan. */
  const showScanGate =
    mode === "add" &&
    requestFlowPicked &&
    !pendingCoil &&
    !typePicked;

  /** Step 2 — Coil or Lot (rejection flow only, AFTER scan). */
  const showRejectionTypePicker =
    mode === "add" &&
    requestFlowPicked &&
    isRejectionFlow &&
    !!pendingCoil &&
    !typePicked;

  const showTypePicker =
    showRequestFlowPicker ||
    showScanGate ||
    showRejectionTypePicker;

  const visibleFlowOptions = useMemo(
    () =>
      FLOW_OPTIONS.filter(
        (opt) =>
          opt.id !== IPR_FLOW.REJECTION || canSubmitInProcessRejection(currentUser)
      ),
    [currentUser]
  );

  const isLotMode = isRejectionFlow && rejectionType === "lot";
  const isCoilMode = !isLotMode;
  /** Lot empty state = IMS Full Hold packing entry panel. */
  const showLotEntryUi =
    isRejectionFlow && isLotMode && !readOnly && coils.length === 0 && mode !== "view";
  /** Rejection coil scan only — Store In / Consume use dedicated forms. */
  const showCoilScanUi = isRejectionFlow && isCoilMode && !readOnly && (coils.length === 0 || isEdit);
  const showApproval =
    canApprove &&
    !readOnly &&
    !showTypePicker &&
    isRejectionFlow &&
    (mode === "add" || mode === "approve");

  const closeSnackbar = useCallback(() => {
    setSnackbar((s) => ({ ...s, open: false }));
  }, []);
  const { showScanToast, showScanSuccess } = useScanSnackbarActions(setSnackbar, scanToastRef);

  const requestLabel =
    requestType === IPR_REQUEST_TYPE.REJECTION
      ? "In-process Rejection"
      : IPR_REQUEST_TYPE_LABEL[requestType] || "In-process Request";

  const title = isView
    ? `View ${requestLabel}`
    : isApprove
      ? `Approve ${requestLabel}`
      : isEdit
        ? `Edit ${requestLabel}`
        : showRequestFlowPicker
          ? "New In-process Request"
          : showScanGate
            ? `New ${isRejectionFlow ? "Rejection" : "Coil Status Update"}`
            : `New ${requestLabel}`;

  /** Back to step 0 — the flow picker. */
  const resetFlowSelection = useCallback(() => {
    scanSessionRef.current += 1;
    setRequestFlow(IPR_FLOW.REJECTION);
    setRequestFlowPicked(false);
    setRequestType(IPR_REQUEST_TYPE.REJECTION);
    setRequestTypePicked(false);
    setRejectionType("coil");
    setTypePicked(false);
    setPendingCoil(null);
    setConsumeMode("full");
    setLeftoverConsumedQty("");
    setReassignEnabled(false);
    setReassignJobCardNo("");
    setReassignMachine("");
    reassignTargetSnapshotRef.current = null;
  }, []);

  const resetForm = useCallback(() => {
    clearReassignJcDropdownCaches();
    resetFlowSelection();
    setReason("");
    setRemarks("");
    setAttachments([]);
    setAttachmentRemarks([]);
    setApproved(false);
    setCoils([]);
    setProposedCoils([]);
    setManualLotNo("");
    setManualCoilId("");
    setLoadingLot(false);
    setSeedCoilUid(null);
    setPendingCoil(null);
    setErrors({});
    setIsScannerOpen(false);
    setSaving(false);
    setValidatingCoil(false);
  }, [resetFlowSelection]);

  useEffect(() => {
    if (!open) {
      resetForm();
      return;
    }

    let cancelled = false;

    const hydrateFromRow = (row) => {
      if (!row || cancelled) return;
      const flow = row.request_type === IPR_REQUEST_TYPE.REJECTION ? IPR_FLOW.REJECTION : IPR_FLOW.UPDATE_STATUS;
      setRequestFlow(flow);
      setRequestFlowPicked(true);
      setRequestType(
        Object.values(IPR_REQUEST_TYPE).includes(row.request_type)
          ? row.request_type
          : IPR_REQUEST_TYPE.REJECTION
      );
      setRequestTypePicked(true);
      setRejectionType(row.rejection_type === "lot" ? "lot" : "coil");
      setTypePicked(true);
      setReason(row.reason || "");
      setRemarks(row.remarks || "");
      const docRows = Array.isArray(row.attachment_documents) ? row.attachment_documents : [];
      const docPath = (d) => d?.path || d?.doc_path;
      const paths = docRows.length
        ? docRows.map(docPath).filter(Boolean)
        : Array.isArray(row.attachments)
          ? row.attachments
          : [];
      setAttachments(paths);
      setAttachmentRemarks([]);
      setApproved(isApprove ? true : Boolean(row.approved));
      setCoils(
        Array.isArray(row.coils)
          ? row.coils.map((c) =>
              mapCoilRow(
                {
                  ...c,
                  pjobcardno: c.pjobcardno || row.pjobcardno,
                  macname: c.macname || row.macname,
                  fg_item_code: c.fg_item_code || row.fg_item_code,
                  fg_item_desc: c.fg_item_desc || row.fg_item_desc,
                },
                {
                  forConsume: row.request_type === IPR_REQUEST_TYPE.CONSUME,
                  forStoreIn: row.request_type === IPR_REQUEST_TYPE.STORE_IN,
                }
              )
            )
          : []
      );
      setProposedCoils(
        Array.isArray(row.proposed_coils)
          ? row.proposed_coils.map((p, i) => ({
              temp_id: p.temp_id || `proposed-${i + 1}`,
              coil_no_uid: p.coil_no_uid || null,
              from_coil_uid: p.from_coil_uid || p.coil_no_uid || null,
              qty: Number(p.qty) || 0,
              item_code: p.item_code || null,
              item_desc: p.item_desc || null,
              heat_no: p.heat_no || null,
              mrn_uid: p.mrn_uid || null,
              mrn_no: p.mrn_no ?? null,
            }))
          : []
      );
      setManualLotNo(
        row.lot_no != null
          ? String(row.lot_no)
          : row.mrn_no != null
            ? String(row.mrn_no)
            : ""
      );
      setSeedCoilUid(row.seed_coil_uid || null);
      setManualCoilId("");
      setPendingCoil(null);
      if (row.request_type === IPR_REQUEST_TYPE.CONSUME && Array.isArray(row.coils) && row.coils.length) {
        const first = row.coils[0];
        const original = Number(first.original_qty ?? first.qty) || 0;
        const used = Number(first.consumed_qty ?? original) || 0;
        const remaining =
          first.remaining_qty != null
            ? Number(first.remaining_qty) || 0
            : Math.max(0, original - used);
        const partial = Boolean(first.partial_qty) || remaining > 0;
        const wasReassign =
          String(row.type || "").toLowerCase() === "reassign" ||
          Boolean(row.reassign_jc) ||
          row.coils.some((c) => c?.reassign === true);
        setConsumeMode(partial ? "leftover" : "full");
        // Return field = return qty; Reassign field = consumed qty.
        setLeftoverConsumedQty(
          partial ? String(wasReassign ? used : remaining) : ""
        );
        setReassignEnabled(wasReassign && partial);
        setReassignJobCardNo(wasReassign ? reassignJcNo(row.reassign_jc) : "");
        setReassignMachine("");
      } else {
        setConsumeMode("full");
        setLeftoverConsumedQty("");
        setReassignEnabled(false);
        setReassignJobCardNo("");
        setReassignMachine("");
      }
      setErrors({});
      setIsScannerOpen(false);
      setSaving(false);
    };

    if (editData?.ipr_uid && mode !== "add") {
      // List payload is slim — load full detail for modal.
      (async () => {
        try {
          const res = await inProcessRequestService.getById(editData.ipr_uid);
          let row = res?.data || editData;
          if (Array.isArray(row?.coils) && row.coils.length) {
            row = { ...row, coils: await mergeCoilDisplayFromLookup(row.coils) };
          }
          if (!cancelled) hydrateFromRow(row);
        } catch {
          if (cancelled) return;
          let row = editData;
          if (Array.isArray(row?.coils) && row.coils.length) {
            row = { ...row, coils: await mergeCoilDisplayFromLookup(row.coils) };
          }
          hydrateFromRow(row);
        }
      })();
      return () => {
        cancelled = true;
      };
    }

    resetForm();
    if (mode === "approve") setApproved(true);

    // Pending shop-floor row click — jump straight to Update Coil Status (Full / Left Over).
    if (mode === "add" && editData?.coil_no_uid && !editData?.ipr_uid) {
      const mapped = mapCoilRow(editData, {
        forConsume: true,
        source: "shop_floor",
        is_seed_scan: true,
      });
      setRequestFlow(IPR_FLOW.UPDATE_STATUS);
      setRequestFlowPicked(true);
      setRequestType(IPR_REQUEST_TYPE.CONSUME);
      setRequestTypePicked(true);
      setTypePicked(true);
      setApproved(true);
      setConsumeMode("full");
      setLeftoverConsumedQty("");
      setCoils([mapped]);
      setSeedCoilUid(mapped.coil_no_uid);
      setPendingCoil(null);
      setReason("Coil status update");
      setReassignEnabled(false);
      setReassignJobCardNo("");
      setReassignMachine("");
      setErrors({});
      return;
    }

    if (mode === "add" && !canSubmitInProcessRejection(currentUser)) {
      setRequestFlow(IPR_FLOW.UPDATE_STATUS);
      setRequestFlowPicked(true);
    }
  }, [open, editData, mode, isApprove, resetForm, currentUser]);

  const fetchReasonsForType = useCallback(
    (search = "") => fetchIprReasonSuggestions(search, requestType),
    [requestType]
  );

  const fetchJobCards = useCallback(
    async (params = {}) =>
      productionErpHelpers.getPrdRunJcViews({
        ...helperPerms,
        page: params.page || 1,
        limit: params.limit || 50,
        search: params.search || "",
      }),
    [helperPerms]
  );

  /** Reassign job cards — single backend call (no client production-mapping loop). */
  const fetchReassignJobCards = useCallback(
    async (params = {}) => {
      const coil = coilsRef.current?.[0];
      const searchKey = String(params.search || "").trim();
      const sourceJc = String(coil?.source_pjobcardno || coil?.pjobcardno || "").trim();
      const rmCode = String(coil?.item_code || "").trim();
      const page = Math.max(1, Number(params.page) || 1);
      const limit = Math.max(1, Number(params.limit) || 50);

      // Avoid caching an empty list when coil wire is not ready yet.
      if (!rmCode) {
        return { success: true, data: [], total: 0, page, limit };
      }

      const listCacheKey = `${String(coil?.coil_no_uid || "").trim().toLowerCase()}|${rmCode.toUpperCase()}|${searchKey.toUpperCase()}|${rmSelectionMode}`;

      let rows;
      let apiMessage;
      const listCached = reassignJcFilteredListCacheRef.current;
      if (listCached?.key === listCacheKey) {
        rows = listCached.rows;
        apiMessage = listCached.message;
      } else {
        const res = await inProcessRequestService.reassignJobCards({
          ...helperPerms,
          rm_item_code: rmCode,
          rm_item_dcode: coil?.item_dcode ?? coil?.itemdcode ?? null,
          source_pjobcardno: sourceJc,
          exclude_pjobcardno: sourceJc,
          search: searchKey,
          page: 1,
          limit: REASSIGN_JC_FETCH_LIMIT,
        });
        rows = Array.isArray(res?.data) ? res.data : [];
        apiMessage = res?.message || undefined;
        reassignJcFilteredListCacheRef.current = { key: listCacheKey, rows, message: apiMessage };
      }

      const start = (page - 1) * limit;
      const pageRows = rows.slice(start, start + limit);

      return {
        success: true,
        data: pageRows,
        total: rows.length,
        page,
        limit,
        message: rows.length === 0 ? apiMessage : undefined,
      };
    },
    [helperPerms, rmSelectionMode]
  );

  const getJobCardById = useCallback(
    (id) => productionErpHelpers.getPrdRunJcViewById(id, helperPerms),
    [helperPerms]
  );

  const getReassignJobCardById = useCallback(
    async (id) => {
      const key = String(id || "").trim();
      if (!key) return { success: true, data: null };
      const coil = coilsRef.current?.[0];
      const sourceJc = String(coil?.source_pjobcardno || coil?.pjobcardno || "").trim();
      const res = await inProcessRequestService.reassignJobCards({
        ...helperPerms,
        rm_item_code: String(coil?.item_code || "").trim(),
        rm_item_dcode: coil?.item_dcode ?? coil?.itemdcode ?? null,
        source_pjobcardno: sourceJc,
        exclude_pjobcardno: sourceJc,
        search: key,
        page: 1,
        limit: 50,
      });
      const hit = (Array.isArray(res?.data) ? res.data : []).find(
        (r) => String(r?.pjobcardno || r?.id || "").trim().toUpperCase() === key.toUpperCase()
      );
      return { success: true, data: hit || null };
    },
    [helperPerms]
  );

  const applyReassignFromJobCard = useCallback(async (id, raw = null) => {
    const row = raw && typeof raw === "object" ? raw : {};
    const jobCardNo = String(row?.pjobcardno || id || "").trim();
    const machineName = String(row?.macname || "").trim();
    const coil = coilsRef.current?.[0];

    if (
      sourceJobCardKey(coil) &&
      jobCardNo.toUpperCase() === sourceJobCardKey(coil)
    ) {
      showScanToast("error", "reassign-same-jc", "Select a different job card — not the current assignment.");
      return;
    }

    if (ISSUE_REQUEST_MACHINE_JOB_CARD_LOCK && machineName && jobCardNo) {
      try {
        const lockRes = await issueRequestService.machineJobCardCheck({
          macname: machineName,
          pjobcardno: jobCardNo,
          reassign_wire: String(coil?.item_code || "").trim(),
          exclude_coil_uid: String(coil?.coil_no_uid || "").trim(),
        }, helperPerms);
        if (lockRes?.allowed === false) {
          toast.warning(
            lockRes.message ||
              "This machine already has another wire on the shop floor or a pending issue request.",
            { toastId: "reassign-machine-lock" }
          );
          setReassignJobCardNo("");
          setReassignMachine("");
          setErrors((prev) => ({
            ...prev,
            reassignJobCard: "Pick a job card whose machine has no other wire running.",
            reassignMachine: undefined,
          }));
          return;
        }
      } catch (err) {
        toast.warning(err?.message || "Could not verify machine / job card lock. Try again.", {
          toastId: "reassign-machine-lock",
        });
        setReassignJobCardNo("");
        setReassignMachine("");
        return;
      }
    }

    setReassignJobCardNo(jobCardNo);
    setReassignMachine(machineName);
    reassignTargetSnapshotRef.current = {
      pjobcardno: jobCardNo,
      macname: machineName || null,
      item_code: row?.item_code ? String(row.item_code).trim() : null,
      itemdcode: row?.itemdcode ?? row?.item_dcode ?? null,
    };
    setErrors((prev) => ({
      ...prev,
      reassignJobCard: undefined,
      reassignMachine: undefined,
    }));
  }, [showScanToast, helperPerms]);

  const applyLotCoils = (lotCoils, { seedUid = null, lotLabel = null } = {}) => {
    const mapped = lotCoils.map((c) =>
      mapCoilRow(c, {
        source: "lot",
        is_seed_scan: seedUid
          ? String(c.coil_no_uid).toLowerCase() === String(seedUid).toLowerCase()
          : false,
      })
    );
    setCoils(mapped);
    setSeedCoilUid(seedUid);
    if (lotLabel != null) setManualLotNo(String(lotLabel));
    setErrors((e) => ({ ...e, coils: undefined, scan: undefined }));
  };

  const finalizeLotCoilsForRejection = async (coils) => {
    const { kept, blocked } = await filterCoilsForRejectionLot(coils, lookupCoilByUid, MODULE);
    if (blocked.length) {
      showScanToast(
        "info",
        "lot-store-in-skip",
        `${blocked.length} coil(s) skipped — ${blocked[0].message}`,
        6000
      );
    }
    return kept;
  };

  const loadLotCoilsByMrnUid = async (mrnUid) => {
    const uid = String(mrnUid || "").trim();
    if (!uid) return [];
    const editIprUid = editData?.ipr_uid ?? null;
    const { data } = await fetchAllListPages(async (page, limit) => {
      const body = await lookupCoils(MODULE, { page, limit, filters: { mrn_uid: uid } });
      return { data: body.data ?? [], total: body.total ?? 0 };
    }, 500);
    const eligible = (data || []).filter(
      (c) => c.coil_no_uid && isCoilEligibleForIprRejection(c, { editIprUid })
    );
    return finalizeLotCoilsForRejection(eligible);
  };

  /**
   * Lot by MRN number = every MRN portal row with that mrn_no
   * (e.g. 3701 → 3701_1 + 3701_2 + 3701_3) and all of their coils.
   */
  const loadLotCoilsByMrnNo = async (mrnNo) => {
    const no = String(mrnNo ?? "").trim();
    if (!no) return { coils: [], mrnUids: [] };

    const byUid = new Map();
    let mrnUids = [];

    // 1) Coil filter by mrn_no
    try {
      const { data } = await fetchAllListPages(async (page, limit) => {
        const body = await lookupCoils(MODULE, { page, limit, filters: { mrn_no: no } });
        return { data: body.data ?? [], total: body.total ?? 0 };
      }, 500);
      const editIprUid = editData?.ipr_uid ?? null;
      for (const c of data || []) {
        if (!c?.coil_no_uid) continue;
        if (String(c.mrn_no ?? "").trim() !== no) continue;
        if (!isCoilEligibleForIprRejection(c, { editIprUid })) continue;
        byUid.set(String(c.coil_no_uid).toLowerCase(), c);
      }
    } catch {
      /* continue */
    }

    // 2) Same as MRN Portal: find all UIDs for this mrn_no, then load each
    try {
      const { data: mrnRows } = await fetchAllListPages(async (page, limit) => {
        const body = await mrnService.getAll({
          page,
          limit,
          search: no,
          ...helperPerms,
        });
        return { data: body.data ?? [], total: body.total ?? 0 };
      }, 200);
      mrnUids = (mrnRows || [])
        .filter((r) => String(r.mrn_no ?? r.mrnno ?? "").trim() === no && (r.uid || r.mrn_uid))
        .map((r) => String(r.uid || r.mrn_uid).trim());
    } catch {
      mrnUids = [];
    }

    for (const uid of mrnUids) {
      const coils = await loadLotCoilsByMrnUid(uid);
      for (const c of coils) {
        byUid.set(String(c.coil_no_uid).toLowerCase(), c);
      }
    }

    // 3) Search fallback — never collapse to a single mrn_uid
    if (!byUid.size) {
      const editIprUid = editData?.ipr_uid ?? null;
      const { data } = await fetchAllListPages(async (page, limit) => {
        const body = await lookupCoils(MODULE, { page, limit, search: no });
        return { data: body.data ?? [], total: body.total ?? 0 };
      }, 500);
      for (const c of data || []) {
        if (!c?.coil_no_uid) continue;
        if (String(c.mrn_no ?? "").trim() !== no) continue;
        if (!isCoilEligibleForIprRejection(c, { editIprUid })) continue;
        byUid.set(String(c.coil_no_uid).toLowerCase(), c);
      }
    }

    const rawCoils = [...byUid.values()];
    const coils = await finalizeLotCoilsForRejection(rawCoils);
    if (!mrnUids.length) {
      mrnUids = [
        ...new Set(coils.map((c) => String(c.mrn_uid || "").trim()).filter(Boolean)),
      ];
    }
    return { coils, mrnUids };
  };

  const loadLotByNumber = async (rawLotNo) => {
    if (readOnly) return;
    const lot = String(rawLotNo ?? manualLotNo ?? "").trim();
    if (!lot) {
      setErrors((e) => ({ ...e, scan: "Lot / MRN UID is required." }));
      return;
    }

    setLoadingLot(true);
    try {
      let full = [];
      let mrnUids = [];

      // Prioritize mrn_uid for the specific lot
      full = await loadLotCoilsByMrnUid(lot);
      if (full.length) {
        mrnUids = [lot];
      } else {
        // Fallback to mrn_no
        const byNo = await loadLotCoilsByMrnNo(lot);
        full = byNo.coils || [];
        mrnUids = byNo.mrnUids || [];
      }

      if (!full.length) {
        setErrors((e) => ({ ...e, scan: `No active coils were found for lot or MRN UID ${lot}.` }));
        showScanToast("error", "lot-empty", `No active coils were found for lot or MRN UID ${lot}.`);
        return;
      }

      const label = full[0]?.mrn_uid ?? full[0]?.mrn_no ?? lot;
      applyLotCoils(full, { seedUid: null, lotLabel: label });
      const uidHint = mrnUids.length > 1 ? ` across ${mrnUids.length} MRN lines` : "";
      showScanSuccess("lot-ok", `Loaded ${full.length} coil(s) for MRN UID ${label}${uidHint}`, 2400);
      void playScanSuccessBeep();
    } catch (err) {
      showScanToast("error", "lot-err", err?.message || "Could not load the lot. Please try again.");
    } finally {
      setLoadingLot(false);
    }
  };

  /** Load every active coil of the scanned coil's lot. */
  const loadLotFromCoil = async (coil) => {
    const mrnUid = String(coil.mrn_uid || "").trim();
    const mrnNo =
      coil.mrn_no != null && String(coil.mrn_no).trim() !== ""
        ? String(coil.mrn_no).trim()
        : null;

    if (!mrnUid && !mrnNo) {
      showScanToast("error", "lot-mrn", "This coil is not linked to an MRN UID or lot.");
      return false;
    }

    setLoadingLot(true);
    try {
      let lotCoils = [];
      let mrnUids = [];

      // Prioritize mrn_uid for the specific lot
      if (mrnUid) {
        lotCoils = await loadLotCoilsByMrnUid(mrnUid);
        mrnUids = [mrnUid];
      }

      // Fallback to mrn_no only when the coil has no mrn_uid — an empty mrn_uid lot must not
      // widen to every MRN line of that mrn_no (other items / heats).
      if (!lotCoils.length && !mrnUid && mrnNo) {
        const byNo = await loadLotCoilsByMrnNo(mrnNo);
        lotCoils = byNo.coils || [];
        mrnUids = byNo.mrnUids || [];
      }

      if (!lotCoils.length) {
        showScanToast(
          "error",
          "lot-empty",
          `No rejectable coils were found for MRN UID ${mrnUid || mrnNo}. They may already be on another rejection or queued in Store In Pending.`
        );
        return false;
      }

      applyLotCoils(lotCoils, {
        seedUid: coil.coil_no_uid,
        lotLabel: mrnUid || mrnNo,
      });
      const uidHint = mrnUids.length > 1 ? ` across ${mrnUids.length} MRN lines` : "";
      showScanSuccess(
        "lot-ok",
        `Loaded ${lotCoils.length} coil(s) from MRN UID ${mrnUid || mrnNo}${uidHint}`,
        2400
      );
      void playScanSuccessBeep();
      return true;
    } finally {
      setLoadingLot(false);
    }
  };

  /** Fetch scanned coil — Store In / Consume require coils out at the machine. */
  const resolveScannedCoil = async (val) => {
    const uid = extractCoilUid(normalizeScanInput(val));
    if (!uid) {
      showScanToast("error", "invalid-coil", SCAN_SNACK_MSG.REJECTED);
      return null;
    }
    const coil = await lookupCoilByUid(uid, MODULE);
    if (!coil) {
      showScanToast("error", "coil-missing", "Coil not found. Check the UID and try again.");
      return null;
    }
    const status = String(coil.status || "active").toLowerCase();
    const reqType = requestTypeRef.current;

    if (isRejectionScanContext()) {
      // Same guard as the lot-mode scan: coil already queued in Store In Pending (e.g. auto store-in of another rejection).
      if (coil.pending_store_in_ipr_uid) {
        showScanToast("error", "store-in-pending", iprRejectionPendingStoreInMessage(coil));
        return null;
      }
      if (!isCoilEligibleForIprRejection(coil, { editIprUid: editData?.ipr_uid ?? null })) {
        showScanToast("error", "coil-status", iprRejectionIneligibleMessage(coil));
        return null;
      }
      return coil;
    }

    const needsOut =
      reqType === IPR_REQUEST_TYPE.STORE_IN ||
      reqType === IPR_REQUEST_TYPE.CONSUME ||
      reqType === IPR_REQUEST_TYPE.TRANSFER ||
      requestFlowRef.current === IPR_FLOW.UPDATE_STATUS;

    if (needsOut) {
      if (!isIssuedToShopFloor(coil)) {
        showScanToast("error", "coil-status", iprStoreInScanError(coil, uid));
        return null;
      }
      return coil;
    }

    if (status !== "active") {
      showScanToast("error", "coil-status", `Coil ${uid} is not available. Its current status is ${status}.`);
      return null;
    }
    return coil;
  };

  /**
   * Step 2 — the scan that seeds the request.
   * Store In records the coil and opens the form; rejection asks Coil or Lot first.
   */
  const handleGateScan = async (val) => {
    if (readOnly) return;
    const session = scanSessionRef.current;
    setValidatingCoil(true);
    try {
      const coil = await resolveScannedCoil(val);
      if (!coil || session !== scanSessionRef.current) return;
      const reqType = requestTypeRef.current;

      const mapped = mapCoilRow(coil, {
        source: "scan",
        is_seed_scan: true,
        ...(isUpdateStatusFlow || reqType === IPR_REQUEST_TYPE.CONSUME
          ? { forConsume: true }
          : reqType === IPR_REQUEST_TYPE.STORE_IN
            ? { forStoreIn: true }
            : {}),
      });

      if (isUpdateStatusFlow) {
        setRequestType(IPR_REQUEST_TYPE.CONSUME);
        setRequestTypePicked(true);
        setTypePicked(true);
        setApproved(true);
        setConsumeMode("full");
        setLeftoverConsumedQty("");
        setCoils([mapped]);
        setSeedCoilUid(mapped.coil_no_uid);
        setPendingCoil(null);
        setReason("Coil status update");
        setReassignEnabled(false);
        setReassignJobCardNo("");
        setReassignMachine("");
        setErrors({});
        showScanSuccess("coil-ok", `Loaded ${mapped.coil_no_uid}`, 1600);
        void playScanSuccessBeep();
        return;
      }

      setPendingCoil(mapped);
      setErrors({});
      void playScanSuccessBeep();
    } catch (err) {
      showScanToast("error", "coil-err", err?.message || "Could not load the coil details. Please try again.");
    } finally {
      setValidatingCoil(false);
    }
  };

  /** Step 3 — apply the Coil or Lot choice to the scanned coil. */
  const selectRejectionScope = async (scope) => {
    if (readOnly || !pendingCoil || loadingLot) return;
    const coil = pendingCoil;

    // Load the lot first — on failure the user stays here and can retry or rescan.
    if (scope === "lot") {
      const session = scanSessionRef.current;
      let loaded = false;
      try {
        loaded = await loadLotFromCoil(coil);
      } catch (err) {
        showScanToast("error", "lot-err", err?.message || "Could not load the lot. Please try again.");
      }
      if (session !== scanSessionRef.current || !loaded) return;
      setRejectionType("lot");
      setTypePicked(true);
      setPendingCoil(null);
      return;
    }

    setRejectionType("coil");
    setTypePicked(true);
    setPendingCoil(null);
    setCoils([coil]);
    setSeedCoilUid(coil.coil_no_uid);
    showScanSuccess("coil-ok", `Added ${coil.coil_no_uid}`, 1600);
  };

  /** Back from the sub-type choice to the scan step. */
  const backToScanStep = () => {
    if (readOnly) return;
    scanSessionRef.current += 1;
    setPendingCoil(null);
    setErrors({});
  };

  const tryAddCoil = async (val) => {
    if (readOnly) return;
    const uid = extractCoilUid(normalizeScanInput(val));
    if (!uid) {
      showScanToast("error", "invalid-coil", SCAN_SNACK_MSG.REJECTED);
      return;
    }

    const session = scanSessionRef.current;
    setValidatingCoil(true);
    try {
      const coil = await lookupCoilByUid(uid, MODULE);
      if (!coil) {
        showScanToast("error", "coil-missing", "Coil not found. Check the UID and try again.");
        return;
      }
      if (session !== scanSessionRef.current) return;

      const status = String(coil.status || "active").toLowerCase();
      const reqType = requestTypeRef.current;

      if (isRejectionScanContext()) {
        if (coil.pending_store_in_ipr_uid) {
          showScanToast(
            "error",
            "store-in-pending",
            iprRejectionPendingStoreInMessage(coil)
          );
          return;
        }
        if (!isCoilEligibleForIprRejection(coil, { editIprUid: editData?.ipr_uid ?? null })) {
          showScanToast("error", "coil-status", iprRejectionIneligibleMessage(coil));
          return;
        }
      } else {
        const needsOut =
          reqType === IPR_REQUEST_TYPE.STORE_IN || reqType === IPR_REQUEST_TYPE.CONSUME;

        if (needsOut) {
          if (!isIssuedToShopFloor(coil)) {
            showScanToast("error", "coil-status", iprStoreInScanError(coil, uid));
            return;
          }
          if (reqType === IPR_REQUEST_TYPE.STORE_IN) {
            if (coil.pending_store_in_ipr_uid) {
              showScanToast(
                "error",
                "store-in-pending",
                `Coil ${uid} is already in Store In Pending (IPR #${coil.pending_store_in_ipr_uid}). Partial consume balance is queued automatically.`
              );
              return;
            }
            const shopQty = Number(coil.qty) || 0;
            if (shopQty <= 0) {
              showScanToast(
                "error",
                "coil-qty",
                `Coil ${uid} has no qty on the shop floor. Use Consume to record usage first.`
              );
              return;
            }
          }
        } else if (status !== "active") {
          showScanToast("error", "coil-status", `Coil ${uid} is not available. Its current status is ${status}.`);
          return;
        }
      }

      if (rejectionTypeRef.current === "lot" && requestTypeRef.current === IPR_REQUEST_TYPE.REJECTION) {
        await loadLotFromCoil(coil);
        return;
      }

      if (coilsRef.current.some((c) => stickerUidsMatch(c.coil_no_uid, uid))) {
        showScanToast("error", `dup-${uid}`, `Coil ${uid} has already been added.`, 1800);
        return;
      }

      const mapped = mapCoilRow(coil, {
        source: "scan",
        is_seed_scan: true,
        ...(reqType === IPR_REQUEST_TYPE.CONSUME
          ? { forConsume: true }
          : reqType === IPR_REQUEST_TYPE.STORE_IN
            ? { forStoreIn: true }
            : {}),
      });
      setCoils((prev) => [...prev, mapped]);
      setErrors((e) => ({ ...e, coils: undefined, scan: undefined }));
      showScanSuccess("coil-ok", `Added ${coil.coil_no_uid}`, 1600);
      void playScanSuccessBeep();
    } catch (err) {
      showScanToast("error", "coil-err", err?.message || "Could not load the coil details. Please try again.");
    } finally {
      setValidatingCoil(false);
    }
  };

  tryAddCoilRef.current = tryAddCoil;
  gateScanRef.current = handleGateScan;
  scanGateOpenRef.current = showScanGate;

  const removeCoil = (uid) => {
    if (readOnly) return;
    if (isLotMode) return;
    setCoils((prev) => prev.filter((c) => c.coil_no_uid !== uid));
  };

  const handleConsumeModeChange = (mode) => {
    if (readOnly || !isUpdateStatusFlow) return;
    const leavingReassign = reassignEnabled;
    if (reassignEnabled) {
      setReassignEnabled(false);
      setErrors((prev) => ({
        ...prev,
        reassignJobCard: undefined,
        reassignMachine: undefined,
      }));
    }
    setConsumeMode(mode);

    let fieldValue = leftoverConsumedQty;
    // Reassign field was consumed qty — convert to return qty for Return mode.
    if (mode === "leftover" && leavingReassign && leftoverConsumedQty !== "") {
      const coil0 = coils[0];
      const orig = Number(coil0?.original_qty ?? coil0?.qty) || 0;
      const used = Number(leftoverConsumedQty);
      if (Number.isFinite(used)) {
        fieldValue = String(Math.max(0, Math.min(orig, orig - used)));
        setLeftoverConsumedQty(fieldValue);
      }
    }

    setCoils((prev) =>
      prev.map((c) => {
        const original = Number(c.original_qty ?? c.qty) || 0;
        if (mode === "full") {
          return {
            ...c,
            partial_qty: false,
            consumed_qty: original,
            remaining_qty: 0,
          };
        }
        // Return mode: field = return qty → Store In.
        const raw = fieldValue === "" ? NaN : Number(fieldValue);
        const returnQty = Number.isFinite(raw) ? Math.max(0, Math.min(original, raw)) : 0;
        return {
          ...c,
          partial_qty: true,
          remaining_qty: returnQty,
          consumed_qty: Math.max(0, original - returnQty),
        };
      })
    );
    if (errors.qty) setErrors((e) => ({ ...e, qty: undefined }));
  };

  const handleLeftoverConsumedQtyChange = (value) => {
    if (readOnly || !isUpdateStatusFlow) return;
    const coil = coils[0];
    const original = Number(coil?.original_qty ?? coil?.qty) || 0;
    const asReturnQty = consumeMode === "leftover" && !reassignEnabled;

    // Allow empty / in-progress typing (e.g. "" or "3.") — only block above max.
    let next = value;
    if (value !== "" && value !== "." && !/^\d+\.$/.test(value)) {
      const raw = Number(value);
      if (!Number.isFinite(raw)) return;
      if (raw < 0) next = "0";
      else if (raw > original) next = String(original);
      else next = value;
    } else if (value === "-") {
      next = "";
    }

    setLeftoverConsumedQty(next);
    const num =
      next === "" || next === "." || /^\d+\.$/.test(next) ? 0 : Number(next) || 0;
    setCoils((prev) =>
      prev.map((c) => {
        const orig = Number(c.original_qty ?? c.qty) || 0;
        if (asReturnQty) {
          const remaining = Math.max(0, Math.min(orig, num));
          return {
            ...c,
            partial_qty: true,
            remaining_qty: remaining,
            consumed_qty: Math.max(0, orig - remaining),
          };
        }
        return {
          ...c,
          partial_qty: true,
          consumed_qty: num,
          remaining_qty: Math.max(0, orig - num),
        };
      })
    );
    if (errors.qty) setErrors((e) => ({ ...e, qty: undefined }));
  };

  const handleUsedQtyChange = (coilUid, value) => {
    if (readOnly || !isConsume) return;
    const raw = value === "" ? NaN : Number(value);
    setCoils((prev) =>
      prev.map((c) => {
        if (c.coil_no_uid !== coilUid) return c;
        const original = Number(c.original_qty ?? c.qty) || 0;
        const used = Number.isFinite(raw) ? Math.max(0, Math.min(original, raw)) : original;
        return {
          ...c,
          partial_qty: true,
          consumed_qty: used,
          remaining_qty: Math.max(0, original - used),
        };
      })
    );
  };

  const handlePartialToggle = (coilUid, enabled) => {
    if (readOnly || !isConsume) return;
    setCoils((prev) =>
      prev.map((c) => {
        if (c.coil_no_uid !== coilUid) return c;
        const original = Number(c.original_qty ?? c.qty) || 0;
        if (!enabled) {
          return {
            ...c,
            partial_qty: false,
            consumed_qty: original,
            remaining_qty: 0,
          };
        }
        return { ...c, partial_qty: true };
      })
    );
  };

  const selectRequestFlow = (flow) => {
    if (readOnly) return;
    if (flow === IPR_FLOW.GENERATE_ROOT_CARD && onGenerateRootCard) {
      onGenerateRootCard();
      return;
    }
    setRequestFlow(flow);
    setRequestFlowPicked(true);

    if (flow === IPR_FLOW.REJECTION) {
      setRequestType(IPR_REQUEST_TYPE.REJECTION);
      setRequestTypePicked(true);
    } else {
      setRequestType(IPR_REQUEST_TYPE.CONSUME);
      setRequestTypePicked(false);
    }
  };

  const backToFlowStep = () => {
    if (readOnly) return;
    resetFlowSelection();
    setCoils([]);
    setProposedCoils([]);
    setManualLotNo("");
    setManualCoilId("");
    setSeedCoilUid(null);
    setReason("");
    setRemarks("");
    setErrors({});
    setIsScannerOpen(false);
  };

  const handleChangeType = backToFlowStep;

  const clearLoadedLot = () => {
    if (readOnly) return;
    setCoils([]);
    setProposedCoils([]);
    setSeedCoilUid(null);
    setManualLotNo("");
    setErrors((e) => ({ ...e, coils: undefined, scan: undefined }));
  };

  const totalQty = useMemo(
    () => coils.reduce((s, c) => s + (Number(c.qty) || 0), 0),
    [coils]
  );

  const onCoilLaserScan = useCallback((code) => {
    void tryAddCoilRef.current(code);
  }, []);

  const onGateLaserScan = useCallback((code) => {
    void gateScanRef.current(code);
  }, []);

  const handleFilePick = (e) => {
    if (readOnly) return;
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    if (isRejectionFlow) {
      const invalid = files.filter((f) => !f.type.startsWith("image/"));
      if (invalid.length) {
        showScanToast("error", "photo-only", "Rejection requires photos only (JPEG, PNG, WebP). PDFs are not allowed.", 4000);
        e.target.value = "";
        return;
      }
    }

    setAttachments((prev) => [...prev, ...files]);
    setAttachmentRemarks((prev) => [...prev, ...files.map(() => "")]);
    e.target.value = "";
  };

  const removeFile = (idx) => {
    if (readOnly) return;
    setAttachments((prev) => prev.filter((_, i) => i !== idx));
    setAttachmentRemarks((prev) => prev.filter((_, i) => i !== idx));
  };

  const setPhotoRemark = (idx, value) => {
    setAttachmentRemarks((prev) => {
      const next = [...prev];
      while (next.length < attachments.length) next.push("");
      next[idx] = value;
      return next;
    });
  };

  const handleLaserScanRejected = useCallback(
    ({ reason: r }) => {
      if (r === "empty") {
        showScanToast("error", "laser-empty-scan", SCAN_SNACK_MSG.REJECTED, 1800);
      }
    },
    [showScanToast]
  );

  const startCameraScanner = () => {
    if (readOnly || loadingLot) return;
    void unlockScanAudio().catch(() => {});
    setIsScannerOpen(true);
  };

  const closeScanner = () => setIsScannerOpen(false);

  const handleCameraDecoded = (decodedText) => {
    closeScanner();
    if (scanGateOpenRef.current) {
      void gateScanRef.current(decodedText);
      return;
    }
    void tryAddCoilRef.current(decodedText);
  };

  const { torchSupported, torchOn, toggleTorch } = useHtml5QrScanner({
    active: isScannerOpen,
    elementId: SCANNER_ID,
    onDecoded: handleCameraDecoded,
    fps: 15,
    qrbox: { width: 250, height: 250 },
    onCameraFailed: (err) => {
      const isDenied = /NotAllowed|Permission|denied/i.test(String(err?.message || err || ""));
      showScanToast(
        "error",
        "camera-permission",
        isDenied ? SCAN_SNACK_MSG.CAMERA_DENIED : SCAN_SNACK_MSG.CAMERA,
        10000
      );
      closeScanner();
    },
  });

  useEffect(() => {
    if (!isScannerOpen) return;
    void (async () => {
      const prep = await prepareQrScanSession();
      if (!prep.cameraOk) {
        showScanToast(
          "error",
          "camera-list",
          prep.cameraDenied ? SCAN_SNACK_MSG.CAMERA_DENIED : SCAN_SNACK_MSG.CAMERA,
          4000
        );
        closeScanner();
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isScannerOpen]);

  const validate = () => {
    const next = {};
    if (!isUpdateStatusFlow && !String(reason || "").trim()) next.reason = "This field is required.";
    if (!coils.length) {
      next.scan = isStoreIn
        ? "Scan at least one coil at the machine."
        : isConsume
          ? "Scan a coil to update its status."
          : isLotMode
            ? "Enter a lot or MRN UID, or scan one coil."
            : "Scan at least one coil.";
    }
    if (isStoreIn) {
      for (const c of coils) {
        const orig = Number(c.original_qty ?? c.qty) || 0;
        const rem = Number(c.remaining_qty ?? c.qty) || 0;
        if (rem <= 0) {
          next.proposed = "Store-in qty must be greater than 0 for each coil.";
          break;
        }
        if (rem > orig) {
          next.proposed = "Store-in qty cannot exceed shop-floor qty on any coil.";
          break;
        }
      }
    }
    if (isConsume) {
      for (const c of coils) {
        /*
        const orig = Number(c.original_qty ?? c.qty) || 0;
        const used = Number(c.consumed_qty ?? orig) || 0;
        if (used <= 0) {
          next.qty = isUpdateStatusFlow
            ? "Enter consumed qty (must be greater than 0)."
            : "Enter used qty for partial coils.";
          break;
        }
        if (used > orig) {
          next.qty = isUpdateStatusFlow
            ? "Consumed qty cannot exceed total coil qty."
            : "Used qty cannot exceed issued qty on any coil.";
          break;
        }
        if (isUpdateStatusFlow && consumeMode === "leftover" && leftoverConsumedQty === "") {
          next.qty = "Enter consumed qty for leftover.";
          break;
        }
        */
        const orig = Number(c.original_qty ?? c.qty) || 0;
        const used = Number(c.consumed_qty ?? orig) || 0;
        const isLeftoverUpdateStatus =
          isUpdateStatusFlow && (consumeMode === "leftover" || reassignEnabled);

        if (isLeftoverUpdateStatus) {
          if (leftoverConsumedQty === "") {
            next.qty = reassignEnabled
              ? "Enter consumed qty for leftover."
              : "Enter return qty for Store In.";
            break;
          }
          if (reassignEnabled) {
            if (used < 0 || used > orig) {
              next.qty = `Consumed qty cannot exceed total coil qty (${orig.toLocaleString()}).`;
              break;
            }
          } else {
            // Return: leftoverConsumedQty = return qty; must leave balance for Store In.
            const rem = Number(c.remaining_qty ?? 0) || 0;
            if (rem <= 0 || rem > orig) {
              next.qty =
                rem <= 0
                  ? "Return qty must be greater than 0. Use Full Consume if nothing returns to store."
                  : `Return qty cannot exceed total coil qty (${orig.toLocaleString()}).`;
              break;
            }
          }
        } else {
          if (used <= 0) {
            next.qty = isUpdateStatusFlow
              ? "Enter consumed qty (must be greater than 0)."
              : "Enter used qty for partial coils.";
            break;
          }
          if (used > orig) {
            next.qty = isUpdateStatusFlow
              ? "Consumed qty cannot exceed total coil qty."
              : "Used qty cannot exceed issued qty on any coil.";
            break;
          }
        }
      }
      if (isUpdateStatusFlow && reassignEnabled) {
        if (!String(reassignJobCardNo || "").trim()) {
          next.reassignJobCard = "Select the job card for reassign.";
        }
        if (!String(reassignMachine || "").trim()) {
          next.reassignMachine = "Select a job card — machine comes from the job card.";
        }
        if (leftoverConsumedQty === "") {
          next.qty = "Enter consumed qty on current job card; balance goes to the new job card.";
        }
        const first = coils[0];
        const orig = Number(first?.original_qty ?? first?.qty) || 0;
        const used = Number(first?.consumed_qty ?? orig) || 0;
        if (!(used >= 0 && used < orig)) {
          next.qty = "Reassign requires remaining qty. Consumed qty must be less than total coil qty.";
        }
        const sourceJc = String(first?.source_pjobcardno || first?.pjobcardno || "").trim();
        const targetJc = String(reassignJobCardNo || "").trim();
        if (sourceJc && targetJc && sourceJc.toUpperCase() === targetJc.toUpperCase()) {
          next.reassignJobCard = "Target job card must be different from the current job card.";
        }
      }
    }
    if (isRejectionFlow && !readOnly) {
      const hasImage = attachments.some(
        (a) =>
          (typeof a === "string" && /\.(jpe?g|png|webp|gif)$/i.test(a)) ||
          (a instanceof File && a.type.startsWith("image/"))
      );
      if (!hasImage) {
        next.attachments = "At least one photo is required for rejection (JPEG, PNG, or WebP).";
      }
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async (approvedFlag) => {
    if (readOnly || showTypePicker) return;
    if (!sopAckRef.current?.assertAcknowledged()) return;
    if (!validate()) {
      showScanToast("error", "validate", "Please fix the highlighted fields.");
      return;
    }

    const resolveApproved =
      approvedFlag != null
        ? Boolean(approvedFlag)
        : mode === "add" && isUpdateStatusFlow
          ? true
          : mode === "add" && isRejectionFlow
            ? showApproval
              ? Boolean(approved)
              : false
            : showApproval
              ? Boolean(approved)
              : mode === "add"
                ? false
                : undefined;

    if (isRejectionFlow && resolveApproved === true && coils.length) {
      const blocked = await findRejectionCoilsBlockedByPendingStoreIn(coils, lookupCoilByUid, MODULE);
      if (blocked.length) {
        showScanToast("error", "store-in-pending", blocked[0].message);
        return;
      }
    }

    if (isUpdateStatusFlow && reassignEnabled && ISSUE_REQUEST_MACHINE_JOB_CARD_LOCK) {
      const mac = String(reassignMachine || "").trim();
      const jc = String(reassignJobCardNo || "").trim();
      if (mac && jc) {
        try {
          const coil0 = coils[0];
          const lockRes = await issueRequestService.machineJobCardCheck({
            macname: mac,
            pjobcardno: jc,
            reassign_wire: String(coil0?.item_code || "").trim(),
            exclude_coil_uid: String(coil0?.coil_no_uid || "").trim(),
          }, helperPerms);
          if (lockRes?.allowed === false) {
            toast.warning(
              lockRes.message ||
                "Target machine already has another wire running. Choose another job card or free the machine first.",
              { toastId: "reassign-machine-lock-save" }
            );
            return;
          }
        } catch (err) {
          toast.warning(err?.message || "Could not verify machine lock before save.", {
            toastId: "reassign-machine-lock-save",
          });
          return;
        }
      }
    }

    const first = coils[0] || {};
    const scanned_coil_uids = coils.map((c) => c.coil_no_uid);
    const coilPayload = coils.map((c, idx) => {
      const original = Number(c.original_qty ?? c.qty) || 0;
      const remaining = Number(c.remaining_qty ?? 0) || 0;
      const consumed = isStoreIn
        ? Math.max(0, original - remaining)
        : isConsume
          ? Number(c.consumed_qty ?? original) || 0
          : Number(c.qty) || 0;
      const applyReassign = isUpdateStatusFlow && reassignEnabled && idx === 0;
      const sourceJc = String(c.source_pjobcardno || c.pjobcardno || "").trim();
      const sourceMac = String(c.source_macname || c.macname || "").trim();
      const rowReassignWire = applyReassign ? String(c.item_code || "").trim() : "";
      return {
        coil_no_uid: c.coil_no_uid,
        qty: isStoreIn ? remaining : isConsume ? consumed : Number(c.qty) || 0,
        original_qty: original,
        remaining_qty: isConsume ? Math.max(0, original - consumed) : remaining,
        consumed_qty: consumed,
        item_code: c.item_code,
        item_desc: c.item_desc,
        heat_no: c.heat_no,
        mrn_uid: c.mrn_uid,
        mrn_no: c.mrn_no,
        location_id: c.location_id ?? null,
        location_no: c.location_no || null,
        out_uid: c.out_uid ?? null,
        // Main JC = source (issued from). Target only on payload.reassign_jc.
        pjobcardno: sourceJc || null,
        macname: sourceMac || null,
        reassign: applyReassign,
        reassign_rm_item_code: rowReassignWire || null,
        source: c.source || (isLotMode ? "lot" : "scan"),
        is_seed_scan: Boolean(c.is_seed_scan),
      };
    });

    const snapshotLine = (c) => {
      const original = Number(c.original_qty ?? c.qty) || 0;
      const remaining = Number(c.remaining_qty ?? 0) || 0;
      const consumed = isConsume
        ? Number(c.consumed_qty ?? original) || 0
        : isStoreIn
          ? Math.max(0, original - remaining)
          : Number(c.qty) || 0;
      return {
        coil_no_uid: c.coil_no_uid,
        qty: original,
        original_qty: original,
        remaining_qty: isConsume ? Math.max(0, original - consumed) : remaining,
        consumed_qty: consumed,
        item_code: c.item_code,
        item_desc: c.item_desc,
        heat_no: c.heat_no,
        mrn_uid: c.mrn_uid,
        mrn_no: c.mrn_no,
        location_id: c.location_id ?? null,
        location_no: c.location_no || null,
        out_uid: c.out_uid ?? null,
        pjobcardno: c.source_pjobcardno || c.pjobcardno || null,
        macname: c.source_macname || c.macname || null,
        source: c.source || "scan",
        is_seed_scan: Boolean(c.is_seed_scan),
      };
    };

    const issuedSnapshot = isStoreIn || isConsume ? coils.map(snapshotLine) : undefined;
    const reassignTargetJc =
      isUpdateStatusFlow && reassignEnabled ? String(reassignJobCardNo || "").trim() : "";

    const reassignJcPayload =
      reassignTargetJc && reassignTargetSnapshotRef.current?.pjobcardno
        ? {
            pjobcardno: reassignTargetJc,
            macname: String(reassignMachine || reassignTargetSnapshotRef.current.macname || "").trim() || null,
            item_code: reassignTargetSnapshotRef.current.item_code || null,
            itemdcode: reassignTargetSnapshotRef.current.itemdcode ?? null,
          }
        : reassignTargetJc
          ? { pjobcardno: reassignTargetJc, macname: reassignMachine || null }
          : null;

    const payload = {
      request_type: requestType,
      type: reassignTargetJc ? "reassign" : undefined,
      reassign_jc: reassignJcPayload,
      rejection_type: isRejection ? rejectionType : null,
      reason: String(reason || (isUpdateStatusFlow ? "Coil status update" : "")).trim(),
      remarks: remarks || null,
      lot_no: manualLotNo || first.mrn_no || null,
      mrn_uid: first.mrn_uid || null,
      mrn_no: first.mrn_no ?? null,
      heat_no: first.heat_no || null,
      item_code: first.item_code || null,
      item_desc: first.item_desc || null,
      seed_coil_uid: seedCoilUid || null,
      scanned_coil_uids,
      coils: coilPayload,
      previous_coils: issuedSnapshot,
      proposed_coils: isStoreIn
        ? coils
            .filter((c) => (Number(c.remaining_qty ?? c.qty) || 0) > 0)
            .map((c) => proposedFromCoil(c, c.remaining_qty))
        : [],
      existing_attachments: attachments.filter((a) => typeof a === "string"),
      created_by_name: actorName,
      updated_by_name: actorName,
      approved_by_name: actorName,
      ...(resolveApproved !== undefined ? { approved: Boolean(resolveApproved) } : {}),
    };

    setSaving(true);
    try {
      let res;
      const formData = new FormData();
      Object.keys(payload).forEach((key) => {
        if (payload[key] !== undefined) {
          if (typeof payload[key] === "object" && payload[key] !== null) {
            formData.append(key, JSON.stringify(payload[key]));
          } else {
            formData.append(key, payload[key]);
          }
        }
      });

      attachments.filter((a) => a instanceof File).forEach((a) => formData.append("attachments", a));

      if (isApprove && editData?.ipr_uid) {
        if (approvedFlag === false) {
          res = await inProcessRequestService.update(editData.ipr_uid, formData);
        } else {
          formData.set("approved", resolveApproved !== undefined ? String(Boolean(resolveApproved)) : "true");
          res = await inProcessRequestService.approve(editData.ipr_uid, formData);
        }
      } else if (isEdit && editData?.ipr_uid) {
        res = await inProcessRequestService.update(editData.ipr_uid, formData);
      } else {
        res = await inProcessRequestService.create(formData);
      }
      const scanSave = shouldUseIprScanSaveMessage({
        isUpdateStatusFlow,
        mode,
        requestFlowPicked,
        isConsume,
        isStoreIn,
        isRejectionFlow,
      });
      const saveMsg = scanSave
        ? buildIprScanSaveMessage({
            coils,
            requestType,
            reassignEnabled,
            reassignJobCardNo,
            res,
          })
        : res?.message || "Saved successfully.";
      showScanSuccess("save-ok", saveMsg, scanSave ? 3200 : 2800);
      onSuccess?.();
      onClose?.();
    } catch (err) {
      showScanToast(
        "error",
        "save-fail",
        err?.message || "Could not save the in-process request. Please try again.",
        4000
      );
    } finally {
      setSaving(false);
    }
  };

  const drawerDescription = showRequestFlowPicker ? (
    "Select a request flow"
  ) : showScanGate ? (
    `Scan a coil sticker to ${isRejectionFlow ? "reject" : "update status"}`
  ) : showRejectionTypePicker ? (
    "Reject this coil only, or the whole lot?"
  ) : (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 normal-case tracking-normal font-semibold">
      <span className="uppercase tracking-tight font-bold">
        {isStoreIn
          ? "Scan shop-floor coils"
          : isConsume && isUpdateStatusFlow
            ? isApprove
              ? "Review Full Consume or Left Over, then Keep Pending or Authorize"
              : "Choose Full Consume or Left Over, add remarks, then save. Authorize from the list when ready."
            : isConsume
              ? "Scan shop-floor coils"
              : isTransfer
              ? "Update coil status to Transfer"
              : isLotMode
                ? "Enter the lot or MRN UID, or scan one coil to load all lot coils"
                : "Scan the coil stickers, enter a reason, then submit"}
          </span>
      {mode === "add" && !readOnly ? (
        <>
          <span className="text-slate-300 font-normal" aria-hidden>
            ·
          </span>
          <button
            type="button"
            onClick={handleChangeType}
            className="text-indigo-600 hover:text-indigo-800 underline underline-offset-2 font-bold"
          >
            Change flow
          </button>
        </>
      ) : null}
    </span>
  );

  const reassignTo = reassignJcNo(editData?.reassign_jc);
  const isReassignAuthorized =
    String(editData?.type || "").toLowerCase() === "reassign" ||
    editData?.balance_status === "Reassign" ||
    Boolean(reassignTo);
  const consumedNotice = !isReassignAuthorized
    ? "Authorized — entire coil qty consumed."
    : reassignTo
      ? `Authorized — leftover qty reassigned to ${reassignTo}.`
      : "Authorized — leftover qty reassigned to another job card.";

  /** Banner on an already-approved request, keyed by where it went next. */
  const stageNotice =
    {
      [IPR_DOWNSTREAM.PENDING_STORE_IN]: {
        box: "bg-teal-50 border-teal-200",
        icon: "text-teal-600",
        text: "text-teal-800",
        message:
          "Submitted and queued in Unassigned → Pending. Receive there to put coils back in Unassigned Area.",
      },
      [IPR_DOWNSTREAM.STORE_IN_DONE]: {
        box: "bg-teal-50 border-teal-200",
        icon: "text-teal-600",
        text: "text-teal-800",
        message:
          "Received — same coil is back in Unassigned Area with return qty. Consume (if any) was recorded separately.",
      },
      [IPR_DOWNSTREAM.PENDING_STORE_OUT]: {
        box: "bg-rose-50 border-rose-200",
        icon: "text-rose-500",
        text: "text-rose-800",
        message:
          "Approved and queued in RM Rejection Pending. Generate Store Out from the Rejection module.",
      },
      [IPR_DOWNSTREAM.CONSUMED]: {
        box: "bg-amber-50 border-amber-200",
        icon: "text-amber-600",
        text: "text-amber-800",
        message: consumedNotice,
      },
      [IPR_DOWNSTREAM.TRANSFER_PENDING]: {
        box: "bg-indigo-50 border-indigo-200",
        icon: "text-indigo-600",
        text: "text-indigo-800",
        message: "Authorized — transfer request recorded (pending implementation).",
      },
    }[editData?.downstream] || null;
  // Rejection waiting on its own shop-floor coils (same row, no separate store-in request).
  const rejectionStoreInNotice =
    editData?.request_type === IPR_REQUEST_TYPE.REJECTION &&
    editData?.downstream === IPR_DOWNSTREAM.PENDING_STORE_IN
      ? {
          box: "bg-rose-50 border-rose-200",
          icon: "text-rose-500",
          text: "text-rose-800",
          message:
            "Approved. Shop-floor coils of this rejection wait in Unassigned → Pending — receive them there, then it moves to RM Rejection Pending.",
        }
      : null;
  const downstreamNotice = rejectionStoreInNotice || stageNotice;

  const footerContent = showTypePicker ? (
    <RmStoreDrawerFooter onClose={onClose} cancelOnly />
  ) : (
    <RmStoreDrawerFooter
      onClose={onClose}
      loading={saving}
      readOnly={readOnly}
      isApprove={isApprove}
      isEdit={isEdit}
      canApprove={canApprove}
      onSave={handleSave}
      approveLabel="Authorize"
      saveLabel="Save"
      saveAndApproveLabel="Save & Authorize"
    />
  );

  const scanControls = (tone = "amber", { gate = false } = {}) => {
    const btnBg =
      tone === "yellow"
        ? "bg-yellow-600 border-yellow-700 hover:bg-yellow-700"
        : tone === "indigo"
          ? "bg-indigo-600 border-indigo-700 hover:bg-indigo-700"
          : "bg-amber-600 border-amber-700 hover:bg-amber-700";
    const borderTone =
      tone === "yellow"
        ? "border-yellow-100"
        : tone === "indigo"
          ? "border-indigo-100"
          : "border-amber-100";
    return (
      <>
        {(showPhoneQr || showLaserUi) && (
          <div
            className={`flex items-stretch gap-2 w-full min-w-0 p-1.5 bg-white border ${borderTone} rounded-lg`}
          >
            {showPhoneQr && (
              <button
                type="button"
                onClick={startCameraScanner}
                disabled={isScannerOpen || loadingLot || validatingCoil}
                className={`h-9 px-3 ${btnBg} border text-white rounded-lg transition-all shadow-sm inline-flex items-center justify-center gap-1.5 disabled:opacity-60 ${scanBtnFill}`}
              >
                <QrCode size={14} />
                <span className="text-[10px] font-black uppercase">
                  {gate || isLotMode ? "Scan coil" : "QR"}
                </span>
              </button>
            )}
            {showLaserUi && (
              <LaserScanField
                active={open && !readOnly && (gate ? showScanGate : !showTypePicker)}
                onScanned={gate ? onGateLaserScan : onCoilLaserScan}
                onScanRejected={handleLaserScanRejected}
                formatPreview={coilUidDisplayLabel}
                compact
                heightClass="h-9"
                fill={scanBtnCount > 0}
                armButtonLabel="Scan"
                placeholder={getScanInputPlaceholder("coil")}
              />
            )}
          </div>
        )}
      </>
    );
  };

  return (
    <>
      <Drawer
        isOpen={open}
        onClose={onClose}
        onSubmit={() => {
          if (showTypePicker || readOnly) return;
          handleSave(isApprove ? true : undefined);
        }}
        title={title}
        description={drawerDescription}
        footer={footerContent}
        maxWidth="max-w-3xl"
      >
        <div className="space-y-2 pb-1">
          <QrScannerOverlay
            open={isScannerOpen}
            onClose={closeScanner}
            readerId={SCANNER_ID}
            hint={
              isLotMode
                ? "Scan any coil to identify the lot. All active coils will load."
                : "Scanning the coil sticker QR code"
            }
            frameClassName="border-4 border-inward-box-scanner-frame"
            torchSupported={torchSupported}
            torchOn={torchOn}
            onToggleTorch={toggleTorch}
          />

          {showRequestFlowPicker ? (
            <div className="space-y-3 py-2 animate-in fade-in duration-300">
              <p className="text-xs font-bold text-slate-600 uppercase tracking-wide">
                Select a request flow
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {visibleFlowOptions.map((option) => {
                  const cardAccent = TYPE_PICKER_ACCENT[option.accent] || TYPE_PICKER_ACCENT.indigo;
                  const Icon = option.Icon;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => selectRequestFlow(option.id)}
                      className={`p-3 rounded-xl border-2 text-left transition-all active:scale-[0.98] min-w-0 h-full flex flex-col ${cardAccent.card}`}
                    >
                      <div className={`flex items-start gap-2 min-w-0 ${cardAccent.title}`}>
                        <span className="inline-flex shrink-0 items-center justify-center w-8 h-8 rounded-lg bg-white/70 border border-current/10">
                          <Icon size={16} />
                        </span>
                        <span className="text-xs font-black uppercase tracking-tight leading-snug break-words min-w-0 pt-1.5">
                          {option.title}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-600 mt-2 leading-snug flex-1">
                        {option.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : showScanGate ? (
            <div className="space-y-3 py-2">
              <p className="text-xs font-bold text-slate-600 uppercase tracking-wide">
                Scan a coil sticker to {isRejectionFlow ? "reject" : "update status"}
              </p>
              {isRejectionFlow ? (
                <p className="text-[10px] text-slate-500 px-0.5 leading-snug">
                  Only coils in store or on shop floor can be rejected. Consumed or already returned coils cannot be scanned.
                </p>
              ) : (
                <p className="text-[10px] text-slate-500 px-0.5 leading-snug">
                  Only coils currently on the shop floor (issued via Job Card Store Out) can be scanned here.
                </p>
              )}
              <div className="space-y-2 border border-slate-200 bg-slate-50 p-3 rounded-none">
                {scanControls("indigo", { gate: true })}
                {keyboardType ? (
                  <div className="flex w-full min-w-0 gap-1.5">
                    <input
                      type="text"
                      value={manualCoilId}
                      onChange={(e) => setManualCoilId(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          if (manualCoilId.trim()) {
                            void handleGateScan(manualCoilId);
                            setManualCoilId("");
                          }
                        }
                      }}
                      placeholder="Enter or paste a coil UID"
                      className={`${OK_INPUT} flex-1 min-w-0 font-mono`}
                    />
                    <button
                      type="button"
                      disabled={validatingCoil}
                      onClick={() => {
                        if (manualCoilId.trim()) {
                          void handleGateScan(manualCoilId);
                          setManualCoilId("");
                        }
                      }}
                      className="h-9 px-3 bg-indigo-600 text-white rounded-xl text-xs font-bold uppercase shrink-0 disabled:opacity-50"
                    >
                      {validatingCoil ? <Loader2 size={14} className="animate-spin" /> : "Load"}
                    </button>
                  </div>
                ) : !showPhoneQr && !showLaserUi ? (
                  <p className="text-[10px] text-slate-500 px-1">Enable scan mode in Settings.</p>
                ) : null}
                {validatingCoil ? (
                  <div className="flex items-center gap-2 px-1">
                    <Loader2 size={12} className="animate-spin text-indigo-600" />
                    <p className="text-[9px] font-bold text-indigo-800 uppercase">Reading sticker…</p>
                  </div>
                ) : null}
              </div>
              <button
                type="button"
                onClick={backToFlowStep}
                className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 underline underline-offset-2"
              >
                ← Back to request flow
              </button>
            </div>
          ) : showRejectionTypePicker ? (
            <div className="space-y-3 py-2">
              {pendingCoil && (
                <div className="flex items-center gap-2 p-2 rounded-lg bg-indigo-50 border border-indigo-200 min-w-0">
                  <Package size={14} className="text-indigo-600 shrink-0" />
                  <p className="text-[10px] font-bold text-indigo-900 uppercase truncate">
                    {coilUidDisplayLabel(pendingCoil.coil_no_uid)} · MRN UID{" "}
                    {pendingCoil.mrn_uid || "—"}
                  </p>
                </div>
              )}
              <p className="text-xs font-bold text-slate-600 uppercase tracking-wide">
                Reject this coil or the whole lot?
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {REJECTION_TYPE_OPTIONS.map((option) => {
                  const cardAccent = TYPE_PICKER_ACCENT[option.accent] || TYPE_PICKER_ACCENT.amber;
                  const Icon = option.Icon;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      disabled={loadingLot}
                      onClick={() => void selectRejectionScope(option.id)}
                      className={`p-3 rounded-xl border-2 text-left transition-all active:scale-[0.98] min-w-0 h-full flex flex-col disabled:opacity-60 ${cardAccent.card}`}
                    >
                      <div className={`flex items-start gap-2 min-w-0 ${cardAccent.title}`}>
                        <span className="inline-flex shrink-0 items-center justify-center w-8 h-8 rounded-lg bg-white/70 border border-current/10">
                          <Icon size={16} />
                        </span>
                        <span className="text-xs font-black uppercase tracking-tight leading-snug break-words min-w-0 pt-1.5">
                          {option.title}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-600 mt-2 leading-snug flex-1">
                        {option.description}
                      </p>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={backToScanStep}
                className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 underline underline-offset-2"
              >
                ← Scan a different coil
              </button>
            </div>
          ) : (
            <div className="space-y-2 animate-in fade-in duration-300">
              {isEdit && editData?.approved && (
                <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                  <AlertCircle size={16} className="text-amber-500 mt-0.5 shrink-0" />
                  <p className="text-[11px] text-amber-700 font-medium leading-normal">
                    Editing this authorized{" "}
                    {isStoreIn ? "store-in request" : isConsume ? "consume request" : "rejection"}{" "}
                    will reset its status to{" "}
                    <span className="font-bold text-amber-900 uppercase">Pending</span>
                    {isConsume ? " and coils return to shop floor (out)" : ""}.
                  </p>
                </div>
              )}

              {editData?.approved && downstreamNotice ? (
                <div className={`flex items-start gap-2 p-2.5 rounded-lg border ${downstreamNotice.box}`}>
                  <AlertCircle size={16} className={`mt-0.5 shrink-0 ${downstreamNotice.icon}`} />
                  <p className={`text-[11px] font-medium leading-normal ${downstreamNotice.text}`}>
                    {downstreamNotice.message}
                  </p>
                </div>
              ) : null}

              {isRejectionFlow && readOnly && attachments.length > 0 ? (
                <div className="space-y-1">
                  <p className="text-[9px] font-black uppercase tracking-wider text-slate-400">Rejection Photos</p>
                  <div className={`grid gap-1.5 ${attachments.length <= 1 ? "grid-cols-1" : "grid-cols-2"}`}>
                    {attachments.map((file, idx) => {
                      const name = typeof file === "string" ? file.split("/").pop() : file?.name || `File ${idx + 1}`;
                      const href = typeof file === "string" ? uploadUrl(file, "rm_in_process_request") : "";
                      const isImage = /\.(png|jpe?g|webp|gif)$/i.test(String(name || ""));
                      const imgClass =
                        attachments.length <= 1
                          ? "w-full max-h-36 sm:max-h-44 object-contain bg-slate-50"
                          : "w-full h-24 sm:h-28 object-cover bg-slate-50";
                      return (
                        <div key={idx} className="rounded border border-slate-200 overflow-hidden bg-white min-w-0">
                          {href && isImage ? (
                            <FilePreviewLink href={href} fileName={name} className="block" title={name}>
                              <img src={href} alt={name} className={imgClass} />
                            </FilePreviewLink>
                          ) : (
                            <p className="px-1.5 py-1 text-[9px] font-medium text-slate-600 truncate">{name}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* Reason — rejection and legacy request types only */}
              {!isUpdateStatusFlow ? (
              <TypeableSuggestField
                label="Reason"
                required
                value={reason}
                onChange={(v) => setReason(v)}
                error={errors.reason || ""}
                readOnly={readOnly}
                disabled={readOnly}
                placeholder="Reason"
                dataField="reason"
                fetchSuggestions={fetchReasonsForType}
                optionLabelKey="reason"
                optionIdKey="reason"
                active={open && !showTypePicker}
                comboboxShell
                portalMenu
                heightClass="h-9"
                menuZIndex={10050}
                onClearError={() => {
                  if (errors.reason) setErrors((er) => ({ ...er, reason: undefined }));
                }}
              />
              ) : null}

              {isStoreIn ? (
                <StoreInRequestForm
                  readOnly={readOnly}
                  isEdit={isEdit}
                  coils={coils}
                  errors={errors}
                  manualCoilId={manualCoilId}
                  setManualCoilId={setManualCoilId}
                  validatingCoil={validatingCoil}
                  showPhoneQr={showPhoneQr}
                  showLaserUi={showLaserUi}
                  keyboardType={keyboardType}
                  isScannerOpen={isScannerOpen}
                  onStartCamera={startCameraScanner}
                  onLaserScan={onCoilLaserScan}
                  onLaserRejected={handleLaserScanRejected}
                  onAddManual={() => {
                    if (manualCoilId.trim()) {
                      void tryAddCoil(manualCoilId);
                      setManualCoilId("");
                    }
                  }}
                  onRemoveCoil={removeCoil}
                  scanBtnFill={scanBtnFill}
                  laserActive={open && !readOnly && !showTypePicker}
                />
              ) : isConsume && isUpdateStatusFlow ? (
                <UpdateCoilStatusForm
                  coil={coils[0] || null}
                  consumeMode={consumeMode}
                  onConsumeModeChange={handleConsumeModeChange}
                  consumedQty={leftoverConsumedQty}
                  onConsumedQtyChange={handleLeftoverConsumedQtyChange}
                  reassignEnabled={reassignEnabled}
                  onReassignToggle={(enabled) => {
                    if (readOnly) return;
                    const active = Boolean(enabled);
                    setReassignEnabled(active);
                    if (!active) {
                      setErrors((prev) => ({
                        ...prev,
                        reassignJobCard: undefined,
                        reassignMachine: undefined,
                      }));
                    } else {
                      clearReassignJcDropdownCaches();
                      setConsumeMode("leftover");
                      // Return field was return qty — convert to consumed for Reassign.
                      const coil0 = coils[0];
                      const orig = Number(coil0?.original_qty ?? coil0?.qty) || 0;
                      let nextField = leftoverConsumedQty;
                      if (
                        consumeMode === "leftover" &&
                        !reassignEnabled &&
                        leftoverConsumedQty !== "" &&
                        Number.isFinite(Number(leftoverConsumedQty))
                      ) {
                        const returnQty = Math.max(
                          0,
                          Math.min(orig, Number(leftoverConsumedQty))
                        );
                        nextField = String(Math.max(0, orig - returnQty));
                        setLeftoverConsumedQty(nextField);
                      }
                      if (nextField === "") {
                        setCoils((prev) =>
                          prev.map((line) => {
                            const o = Number(line.original_qty ?? line.qty) || 0;
                            return {
                              ...line,
                              partial_qty: true,
                              consumed_qty: 0,
                              remaining_qty: o,
                            };
                          })
                        );
                      } else {
                        const used = Number(nextField) || 0;
                        setCoils((prev) =>
                          prev.map((line) => {
                            const o = Number(line.original_qty ?? line.qty) || 0;
                            return {
                              ...line,
                              partial_qty: true,
                              consumed_qty: used,
                              remaining_qty: Math.max(0, o - used),
                            };
                          })
                        );
                      }
                      setReassignJobCardNo("");
                      setReassignMachine("");
                      clearReassignJcDropdownCaches();
                      setErrors((prev) => ({
                        ...prev,
                        qty: undefined,
                        reassignJobCard: undefined,
                        reassignMachine: undefined,
                      }));
                    }
                  }}
                  reassignJobCardNo={reassignJobCardNo}
                  onReassignJobCardChange={(id, raw) => {
                    void applyReassignFromJobCard(id, raw);
                  }}
                  fetchJobCards={fetchReassignJobCards}
                  getJobCardById={getReassignJobCardById}
                  reassignRowRmColor={reassignRowRmColor}
                  errors={errors}
                  readOnly={readOnly}
                />
              ) : isConsume ? (
                <ConsumeRequestForm
                  readOnly={readOnly}
                  isEdit={isEdit}
                  coils={coils}
                  errors={errors}
                  manualCoilId={manualCoilId}
                  setManualCoilId={setManualCoilId}
                  validatingCoil={validatingCoil}
                  showPhoneQr={showPhoneQr}
                  showLaserUi={showLaserUi}
                  keyboardType={keyboardType}
                  isScannerOpen={isScannerOpen}
                  onStartCamera={startCameraScanner}
                  onLaserScan={onCoilLaserScan}
                  onLaserRejected={handleLaserScanRejected}
                  onAddManual={() => {
                    if (manualCoilId.trim()) {
                      void tryAddCoil(manualCoilId);
                      setManualCoilId("");
                    }
                  }}
                  onRemoveCoil={removeCoil}
                  onPartialToggle={handlePartialToggle}
                  onUsedQtyChange={handleUsedQtyChange}
                  scanBtnFill={scanBtnFill}
                  laserActive={open && !readOnly && !showTypePicker}
                />
              ) : isTransfer ? (
                <div className="space-y-4">
                  <div className="flex items-start gap-2 p-2.5 rounded-lg bg-indigo-50 border border-indigo-200">
                    <QrCode size={16} className="text-indigo-500 mt-0.5 shrink-0" />
                    <p className="text-[11px] text-indigo-700 font-medium leading-normal">
                      Coil transfer is coming soon. For now, you can record the transfer request.
                    </p>
                  </div>
                  {/* Reuse coil list display below */}
                </div>
              ) : (
                <>
              {/* Lot = Full Hold packing entry (only while empty) */}
              {showLotEntryUi ? (
                <div className="space-y-2 bg-yellow-50/40 p-2 rounded-lg border border-yellow-200 shadow-sm">
                  <p className="text-[10px] font-bold text-yellow-900 uppercase px-0.5">
                    Lot rejection — MRN UID
                  </p>
                  {scanControls("yellow")}
                  <div className="flex w-full min-w-0 gap-1.5 p-1.5 bg-white border border-yellow-100 rounded-lg">
                    <input
                      type="text"
                      value={manualLotNo}
                      onChange={(e) => {
                        setManualLotNo(e.target.value);
                        if (errors.scan) setErrors((prev) => ({ ...prev, scan: undefined }));
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          if (manualLotNo.trim()) void loadLotByNumber(manualLotNo);
                        }
                      }}
                      placeholder="Enter the lot or MRN UID"
                      disabled={loadingLot}
                      className={`${OK_INPUT} flex-1 min-w-0 font-mono`}
                    />
                    <button
                      type="button"
                      onClick={() => void loadLotByNumber(manualLotNo)}
                      disabled={loadingLot || !manualLotNo.trim()}
                      className="h-9 px-3 bg-yellow-600 text-white rounded-lg text-[10px] font-bold uppercase shrink-0 disabled:opacity-50 inline-flex items-center gap-1.5"
                    >
                      {loadingLot ? <Loader2 size={14} className="animate-spin" /> : null}
                      Load
                    </button>
                  </div>
                  {errors.scan ? (
                    <p className="text-[10px] font-bold text-rose-600 px-0.5">{errors.scan}</p>
                  ) : null}
                </div>
              ) : null}

              {isLotMode && coils.length > 0 ? (
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[8px] font-bold uppercase px-1.5 py-1 rounded border leading-tight border-yellow-300 bg-yellow-50 text-yellow-900">
                    Lot · MRN UID {manualLotNo || coils[0]?.mrn_uid || "—"} · {coils.length} coils
                    {seedCoilUid ? ` · scanned ${coilUidDisplayLabel(seedCoilUid)}` : ""}
                  </p>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={clearLoadedLot}
                      className="text-[10px] font-bold uppercase text-slate-500 hover:text-rose-600 shrink-0"
                    >
                      Clear
                    </button>
                  )}
                </div>
              ) : null}

              {/* Coil = Partial Hold scan panel */}
              {showCoilScanUi ? (
                <div className="space-y-2 bg-amber-50/30 p-2 rounded-lg border border-amber-100 shadow-sm">
                  <div className="space-y-2 p-1.5 bg-white border border-amber-100 rounded-lg w-full min-w-0">
                    {coils.length === 0 ? (
                      <p className="text-[9px] font-semibold text-amber-800/80 px-0.5 leading-snug">
                        Scan coil stickers one by one. Each scanned coil is recorded at coil level.
                      </p>
                    ) : null}
                    {scanControls("amber")}
                    {keyboardType ? (
                      <div className="flex w-full min-w-0 gap-1.5">
                        <input
                          type="text"
                          value={manualCoilId}
                          onChange={(e) => setManualCoilId(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              if (manualCoilId.trim()) {
                                void tryAddCoil(manualCoilId);
                                setManualCoilId("");
                              }
                            }
                          }}
                          placeholder="Enter or paste a coil UID"
                          className={`${OK_INPUT} flex-1 min-w-0 font-mono`}
                        />
                        <button
                          type="button"
                          disabled={validatingCoil}
                          onClick={() => {
                            if (manualCoilId.trim()) {
                              void tryAddCoil(manualCoilId);
                              setManualCoilId("");
                            }
                          }}
                          className="h-9 px-3 bg-amber-600 text-white rounded-lg text-[10px] font-bold uppercase shrink-0 disabled:opacity-50"
                        >
                          {validatingCoil ? <Loader2 size={14} className="animate-spin" /> : "Add"}
                        </button>
                      </div>
                    ) : !showPhoneQr && !showLaserUi && !keyboardType ? (
                      <p className="text-[10px] text-slate-500 px-1">Enable scan mode in Settings.</p>
                    ) : null}
                  </div>
                  {errors.scan && isCoilMode ? (
                    <p className="text-[10px] font-bold text-rose-600 px-0.5">{errors.scan}</p>
                  ) : null}
                </div>
              ) : null}

              {loadingLot && (
                <div className="flex items-center gap-2 px-2 py-1 bg-white border border-yellow-100 rounded-lg">
                  <Loader2 size={12} className="animate-spin text-yellow-600" />
                  <p className="text-[9px] font-bold text-yellow-800 uppercase">Loading lot coils…</p>
                </div>
              )}

              {/* Coil list — same card grid as IMS scanned boxes */}
              <div className="space-y-2">
                <div
                  className={`bg-white/60 rounded-lg border overflow-hidden ${
                    isLotMode ? "border-yellow-100" : "border-amber-50"
                  }`}
                >
                  <div
                    className={`px-3 py-1.5 border-b flex justify-between items-center ${
                      isLotMode
                        ? "bg-yellow-100/50 border-yellow-100"
                        : "bg-amber-100/50 border-amber-100"
                    }`}
                  >
                    <span
                      className={`text-[10px] font-bold uppercase ${
                        isLotMode ? "text-yellow-800" : "text-amber-800"
                      }`}
                    >
                      {isLotMode ? "Lot coils (recorded)" : "Scanned coils"}
                    </span>
                    <span
                      className={`text-[9px] font-black uppercase ${
                        isLotMode ? "text-yellow-800/50" : "text-amber-800/50"
                      }`}
                    >
                      {coils.length} total · qty {totalQty.toLocaleString()}
                    </span>
                  </div>
                  <div className="max-h-[min(40dvh,280px)] overflow-y-auto overscroll-y-contain p-2 custom-scrollbar">
                    {coils.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {coils.map((c) => (
                          <div
                            key={c.coil_no_uid}
                            className={`bg-white p-2 rounded-lg border flex items-center justify-between shadow-sm ${
                              c.is_seed_scan ? "border-indigo-200" : "border-emerald-100"
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-600 flex items-center justify-center text-[10px] font-black shrink-0">
                                C
                              </div>
                              <div className="flex flex-col leading-tight min-w-0">
                                <span className="text-[11px] font-mono font-black text-slate-700 truncate">
                                  {coilUidDisplayLabel(c.coil_no_uid)}
                                  {c.is_seed_scan ? (
                                    <span className="ml-1 text-[8px] font-black uppercase text-indigo-600">
                                      scanned
                                    </span>
                                  ) : null}
                                </span>
                                <span className="text-[8px] font-bold text-slate-400 uppercase truncate">
                                  MRN UID {c.mrn_uid || "—"} · Qty: {Number(c.qty ?? 0).toLocaleString()}
                                  {c.item_code ? ` · ${c.item_code}` : ""}
                                </span>
                              </div>
                            </div>
                            {!readOnly && isCoilMode ? (
                              <button
                                type="button"
                                onClick={() => removeCoil(c.coil_no_uid)}
                                className="p-2 text-slate-300 hover:text-rose-500 hover:bg-rose-50 rounded-lg shrink-0"
                              >
                                <X size={16} />
                              </button>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center text-slate-300 py-10">
                        <ScanLine size={32} className="opacity-20 mb-3" />
                        <p className="text-[10px] font-black uppercase tracking-widest">
                          {isLotMode ? "Enter a lot or MRN UID above" : "Scan coils"}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
                </>
              )}

              <FormTextarea
                label={isRejectionFlow ? "Request remark" : "Remark"}
                value={remarks}
                onChange={(e) => setRemarks(e?.target?.value ?? e ?? "")}
                disabled={readOnly}
                placeholder={
                  isRejectionFlow
                    ? "Overall rejection notes (not per photo)"
                    : "Notes (optional)"
                }
                rows={3}
              />

              {isRejectionFlow && !readOnly && (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    {isRejectionFlow ? "Rejection Photos" : "Documents"}
                    {isRejectionFlow && !readOnly ? <span className="text-rose-500"> *</span> : null}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-1 gap-2">
                    
                    {!readOnly && (
                      <label className="flex flex-col items-center justify-center p-3 rounded-lg border-2 border-dashed border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/50 cursor-pointer transition-all gap-1">
                        <Upload size={16} className="text-slate-400" />
                        <span className="text-[10px] font-bold text-slate-500 uppercase">
                          {isRejectionFlow ? "Upload Photos" : "Upload Documents"}
                        </span>
                        <input
                          type="file"
                          multiple
                          accept={isRejectionFlow ? uploadAccept("rm_in_process_request_rejection") : uploadAccept("rm_in_process_request")}
                          onChange={handleFilePick}
                          className="hidden"
                        />
                      </label>
                    )}

                    {attachments.map((file, idx) => {
                      const isExisting = typeof file === "string";
                      const name = isExisting ? file.split("/").pop() : file.name;
                      return (
                        <div
                          key={idx}
                          className="rounded-lg border border-indigo-100 bg-indigo-50/30 p-2 space-y-1.5 group"
                        >
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText size={14} className="text-indigo-600 shrink-0" />
                              {isExisting ? (
                                <FilePreviewLink
                                  href={uploadUrl(file, "rm_in_process_request")}
                                  fileName={name}
                                  className="text-[10px] font-bold text-indigo-700 truncate hover:underline"
                                  title={name}
                                >
                                  {name}
                                </FilePreviewLink>
                              ) : (
                                <span className="text-[10px] font-bold text-slate-700 truncate" title={name}>
                                  {name}
                                </span>
                              )}
                            </div>
                            {!readOnly && (
                              <button
                                type="button"
                                onClick={() => removeFile(idx)}
                                className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-all shrink-0"
                              >
                                <TrashIcon size={14} />
                              </button>
                            )}
                          </div>
                          {/* Per-file attachment remark: Invoice Receiving only */}
                        </div>
                      );
                    })}
                  </div>
                  {errors.attachments ? (
                    <p className="text-[10px] font-bold text-rose-600">{errors.attachments}</p>
                  ) : null}
                </div>
              )}

              {!readOnly && !showTypePicker && isRejectionFlow ? (
                <ApprovalStatusToggle
                  show={showApproval}
                  checked={approved}
                  onChange={setApproved}
                  pendingHint="This rejection will stay Pending until authorized."
                />
              ) : null}

              {!readOnly && (
                <ModuleSopAcknowledgment
                  ref={sopAckRef}
                  key={`${open}-${sopPermissionType}-ipr`}
                  moduleSlug={MODULE}
                  permissionType={sopPermissionType}
                  isOpen={open}
                />
              )}
            </div>
          )}
        </div>
      </Drawer>

      <Snackbar
        open={snackbar.open}
        onClose={closeSnackbar}
        variant={snackbar.variant}
        title={snackbar.title}
        message={snackbar.message}
        duration={snackbar.duration}
      />
    </>
  );
}
