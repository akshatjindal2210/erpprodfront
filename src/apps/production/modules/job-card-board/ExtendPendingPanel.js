"use client";

/**
 * Pending tab — Hold, Extend and Complete awaiting authorize.
 * Accept → board reflects · Reject → no change.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, CheckCircle, Loader2, MessageSquareQuote, Pause, RefreshCcw, Shield, Square, Timer, XCircle } from "lucide-react";
import { toast } from "react-toastify";

import { planService } from "@/apps/production/lib/services/plan";
import { formatDateTime } from "@/platform/utils/core/utilHelper";
import { useViewMode } from "@/platform/hooks/list/useViewMode";
import { useListDrawerHotkeys } from "@/platform/hooks/list/useListDrawerHotkeys";
import Drawer from "@/ui/primitives/Drawer";
import ActionButton from "@/ui/primitives/ActionButton";
import DataTable from "@/ui/primitives/DataTable";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import { ERR_INPUT, OK_INPUT, FormLabel } from "@/ui/common/Constants";
import ListPageExportToggle from "@/ui/common/list/ListPageExportToggle";
import { ListPageToolbar, ListPageToolbarLayout, LIST_PAGE_ACTION_CLASS } from "@/ui/common/list/ListPageToolbar";
import ImsSegmentedTabs from "@/ui/common/list/ImsSegmentedTabs";
import ListPageFilterStrip from "@/ui/common/list/ListPageFilterStrip";
import DateRangeFilter from "@/ui/common/date/DateRangeFilter";
import AppListFooter, { FOOTER_TEXT_CLASS } from "@/ui/common/list/listPageFooter";
import { IMS_TABLE_CELL_DATE, IMS_TABLE_CELL_TEXT } from "@/ui/common/list/listPageShellClasses";
import { DrawerSection, DrawerDetailField } from "@/apps/production/modules/shortage/primeItem";
import { IMS_DRAWER_FOOTER_WRAP, IMS_DRAWER_BTN_CANCEL, IMS_DRAWER_BTN_PRIMARY, IMS_DRAWER_BTN_APPROVE } from "@/apps/ims/lib/helpers/masterListUi";
import { PLANNING_MODULE } from "@/apps/production/modules/job-card-board/board";

/** Same Accept / Reject toggle as Maintain JC shortage decide (img2). */
const DECIDE = {
  approve: {
    label: "Accept",
    icon: CheckCircle,
    pick: "border-emerald-700 bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-600/40",
    idle: "border-slate-200 bg-white text-slate-500 hover:border-emerald-400 hover:text-emerald-700 hover:bg-emerald-50",
  },
  reject: {
    label: "Reject",
    icon: XCircle,
    pick: "border-rose-700 bg-rose-600 text-white shadow-sm ring-2 ring-rose-600/40",
    idle: "border-slate-200 bg-white text-slate-500 hover:border-rose-400 hover:text-rose-700 hover:bg-rose-50",
  },
};

const BTN_REJECT =
  "shrink-0 min-w-[140px] px-6 py-2.5 text-sm font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-all inline-flex items-center justify-center gap-2 shadow-lg shadow-rose-100 disabled:opacity-50";

const KIND = {
  hold: { label: "Hold", Icon: Pause, hint: "Accept will put the job on Hold. Reject leaves the board unchanged." },
  extend: { label: "Extend", Icon: Timer, hint: "Accept will add extend hours. Reject leaves run hours unchanged." },
  complete: { label: "Complete", Icon: Square, hint: "Accept will complete the job. Reject leaves the board unchanged." },
};
const kindOf = (kind) => KIND[String(kind || "").toLowerCase()] || KIND.extend;

function fmtJc(no) {
  const s = String(no || "").trim();
  if (!s) return "—";
  return /^JC/i.test(s) ? s : `JC-${s}`;
}

function fmtWhen(v) {
  if (!v) return "—";
  return (
    formatDateTime(v, {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }) || "—"
  );
}

/** Map a Register plan-log row → PendingDecideDrawer item shape. */
export function logRowToPendingItem(row) {
  if (!row) return null;
  const action = String(row.action || "").toLowerCase();
  if (!["hold_request", "extend_request", "complete_request"].includes(action)) return null;

  const approval = String(row.details?.approval_status || "").toLowerCase();
  if (approval === "approved" || approval === "rejected") return null;
  // Prefer explicit pending; otherwise only treat as pending when not yet audited.
  if (approval !== "pending" && (row.approved_by_name || row.approved_at != null)) return null;

  const kind = action.replace("_request", "");
  const hours =
    row.details?.extend_hours != null
      ? Number(row.details.extend_hours)
      : row.min != null
        ? Math.round((Number(row.min) / 60) * 100) / 100
        : null;
  return {
    id: row.id,
    kind,
    plan_docno: row.plandoc ?? row.details?.plandoc ?? null,
    pjobcardno: row.pjobcardno || null,
    maccode: row.maccode != null ? Number(row.maccode) : null,
    machine_name: row.machine_name || null,
    process_name: row.process_name || null,
    stage_no: row.stage_no != null ? Number(row.stage_no) : null,
    seq: row.seq ?? row.details?.seq ?? null,
    mpdocno: row.mpdocno ?? row.details?.mpdocno ?? null,
    extend_hours: kind === "extend" && Number.isFinite(hours) ? hours : null,
    remark: row.note || null,
    status: "pending",
    requested_by: row.created_by_name || null,
    requested_at: row.created_at || row.ts || null,
  };
}

export function isPendingHoldOrExtendRow(row) {
  return Boolean(logRowToPendingItem(row));
}

/** Hold / Extend / Complete kind from log action, or null. */
function requestKind(action) {
  if (action === "complete_reject") return "complete";
  if (action === "hold" || action === "hold_request" || action === "hold_reject") return "hold";
  if (action === "extend" || action === "extend_request" || action === "extend_reject") return "extend";
  return null;
}

function extendHoursOf(row) {
  if (row.details?.extend_hours != null) return Number(row.details.extend_hours);
  if (row.min != null) return Math.round((Number(row.min) / 60) * 100) / 100;
  return null;
}

/**
 * Register Delete target (reverts one sequence action).
 * pending → delete_pending · reject → restore_pending · approved → undo_hold/extend · start → undo_start
 */
export function logRowToUndoItem(row) {
  if (!row) return null;

  const pending = logRowToPendingItem(row);
  if (pending) {
    return { ...pending, undo: "delete_pending" };
  }

  const action = String(row.action || "").toLowerCase();
  const plan_docno = row.plandoc ?? row.details?.plandoc ?? null;
  const pjobcardno = row.pjobcardno || null;

  if (action === "start") {
    return {
      id: row.id,
      kind: "start",
      undo: "undo_start",
      plan_docno,
      pjobcardno,
      prev_status: row.oaction || row.details?.from_status || "planning",
    };
  }

  const kind = requestKind(action);
  if (!kind) return null;

  const approval = String(row.details?.approval_status || "").toLowerCase();
  const rejected = action.endsWith("_reject") || approval === "rejected";
  const approved = action === "hold" || action === "extend" || approval === "approved";
  if (!rejected && !approved) return null;

  const hours = extendHoursOf(row);
  return {
    id: row.id,
    kind,
    undo: rejected ? "restore_pending" : kind === "hold" ? "undo_hold" : "undo_extend",
    plan_docno,
    pjobcardno,
    extend_hours: kind === "extend" && Number.isFinite(hours) ? hours : null,
  };
}

/** DeleteModal copy for undo item. */
export function undoDeleteModalCopy(item, fmtJc) {
  if (!item) return null;
  const jc = fmtJc(item.pjobcardno);
  const kind = KIND[item.kind]?.label || "Start";
  const jcEl = <span className="font-semibold text-slate-800 font-mono">{jc}</span>;

  if (item.undo === "delete_pending") {
    return {
      tone: item.kind,
      entityLabel: `${kind} request`,
      title: `Delete ${kind} Request`,
      confirmPrompt: <>Do you want to delete this pending {kind} request for {jcEl}?</>,
      warningMessage:
        item.kind === "extend"
          ? "This pending Extend request will be removed. Run hours will not change."
          : `This pending ${kind} request will be removed. Board status will not change.`,
    };
  }
  if (item.undo === "restore_pending") {
    return {
      tone: "danger",
      entityLabel: `${kind} reject`,
      title: `Delete ${kind} Reject`,
      confirmPrompt: <>Delete — restore pending {kind} request for {jcEl}?</>,
      warningMessage: "Reject is removed. Request becomes pending again so you can Accept / Reject.",
    };
  }
  if (item.undo === "undo_hold") {
    return {
      tone: "hold",
      entityLabel: "Hold",
      title: "Delete Hold",
      confirmPrompt: <>Delete Hold for {jcEl}?</>,
      warningMessage: "Job goes back to Running. Hold request becomes pending again.",
    };
  }
  if (item.undo === "undo_extend") {
    return {
      tone: "extend",
      entityLabel: "Extend",
      title: "Delete Extend",
      confirmPrompt: <>Delete Extend for {jcEl}?</>,
      warningMessage: "Added run hours are removed. Extend request becomes pending again.",
    };
  }
  if (item.undo === "undo_start") {
    return {
      tone: "danger",
      entityLabel: "Start",
      title: "Delete Start",
      confirmPrompt: <>Delete Start for {jcEl}?</>,
      warningMessage: `Status goes back to ${item.prev_status || "planning"}. Start log is removed.`,
    };
  }
  return {
    tone: "danger",
    entityLabel: "log",
    title: "Delete log",
    confirmPrompt: <>Delete this log for {jcEl}?</>,
    warningMessage: "Removes this action from the sequence.",
  };
}

export function PendingDecideDrawer({ item, onClose, onSaved }) {
  const [type, setType] = useState(null);
  const [remark, setRemark] = useState("");
  const [saving, setSaving] = useState(false);
  if (!item) return null;

  const { label: kindLabel, Icon: KindIcon, hint } = kindOf(item.kind);
  const isExtend = kindLabel === "Extend";
  const close = () => !saving && onClose();
  const saveClass =
    type === "reject" ? BTN_REJECT : type ? IMS_DRAWER_BTN_APPROVE : `${IMS_DRAWER_BTN_APPROVE} opacity-50`;
  const hours = isExtend && item.extend_hours != null ? `+${Math.round(Number(item.extend_hours) * 10) / 10}h` : null;
  const details = [
    item.machine_name || (item.maccode != null ? `M${item.maccode}` : null),
    item.process_name,
    item.stage_no != null ? `Stage ${item.stage_no}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const submit = async () => {
    if (saving) return;
    if (!type) return toast.error("Please select Accept or Reject.");
    setSaving(true);
    try {
      const note = String(remark || "").trim() || undefined;
      const res =
        type === "approve"
          ? await planService.extendApprove(item.id, { remark: note })
          : await planService.extendReject(item.id, { reject_remark: note, remark: note });
      if (res?.success === false) throw new Error(res?.message || "Action failed.");
      toast.success(
        res?.message || (type === "approve" ? `${kindLabel} approved.` : `${kindLabel} rejected.`)
      );
      onSaved?.(type);
    } catch (err) {
      toast.error(err?.message || "Action failed.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      isOpen
      onClose={close}
      onSubmit={() => void submit()}
      title={`${kindLabel} — Accept / Reject`}
      description={item.pjobcardno ? fmtJc(item.pjobcardno) : undefined}
      maxWidth="max-w-2xl"
      footer={
        <div className={IMS_DRAWER_FOOTER_WRAP}>
          <button type="button" onClick={close} disabled={saving} className={IMS_DRAWER_BTN_CANCEL}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={saving || !type}
            title="Ctrl+S"
            className={saveClass}
          >
            {saving ? (
              <Loader2 size={18} className="animate-spin" />
            ) : type === "reject" ? (
              <XCircle size={18} />
            ) : (
              <Shield size={18} />
            )}
            Save
          </button>
        </div>
      }
    >
      <div className="space-y-3 pb-2">
        <div
          className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${
            isExtend ? "border-violet-200 bg-violet-50" : "border-amber-200 bg-amber-50"
          }`}
        >
          <div
            className={`flex h-9 w-9 items-center justify-center rounded-lg border ${
              isExtend ? "border-violet-200 bg-white text-violet-600" : "border-amber-200 bg-white text-amber-600"
            }`}
          >
            <KindIcon size={16} />
          </div>
          <div className="min-w-0">
            <p className={`text-sm font-bold ${isExtend ? "text-violet-900" : "text-amber-900"}`}>
              {kindLabel} request
            </p>
            <p className={`text-[11px] ${isExtend ? "text-violet-700" : "text-amber-700"}`}>
              {hint}
            </p>
          </div>
        </div>

        <DrawerSection title={`${kindLabel} Request`} bar={isExtend ? "bg-violet-500" : "bg-amber-500"}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3">
            <DrawerDetailField
              label="Job Card No"
              value={
                <span className={`font-mono font-bold ${isExtend ? "text-violet-800" : "text-amber-800"}`}>
                  {fmtJc(item.pjobcardno)}
                </span>
              }
            />
            <DrawerDetailField
              label="Type"
              value={
                <span className={`font-semibold ${isExtend ? "text-violet-700" : "text-amber-700"}`}>
                  {kindLabel}
                </span>
              }
            />
            {hours ? (
              <DrawerDetailField
                label="Extend Hours"
                value={<span className="tabular-nums font-semibold text-violet-700">{hours}</span>}
              />
            ) : null}
            <DrawerDetailField label="Details" value={details || "—"} wide />
            <DrawerDetailField
              label="Seq"
              value={
                <span className="tabular-nums">
                  {item.seq != null && item.seq !== "" && Number.isFinite(Number(item.seq)) ? String(item.seq) : "—"}
                </span>
              }
            />
            <DrawerDetailField
              label="MP Doc"
              value={
                <span className="font-mono tabular-nums">
                  {item.mpdocno != null && Number(item.mpdocno) > 0 ? String(item.mpdocno) : "—"}
                </span>
              }
            />
            <DrawerDetailField label="Requested By" value={item.requested_by || "—"} />
            <DrawerDetailField label="Requested At" value={<span className="tabular-nums">{fmtWhen(item.requested_at)}</span>} />
            <DrawerDetailField label="Request Remark" value={item.remark || "—"} wide />
          </div>
        </DrawerSection>

        <div className="pt-1 space-y-4">
          <div className="space-y-1.5">
            <FormLabel required>Decision</FormLabel>
            <div className="grid grid-cols-2 gap-2 w-full">
              {["approve", "reject"].map((key) => {
                const t = DECIDE[key];
                const Icon = t.icon;
                const on = type === key;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={saving}
                    onClick={() => setType(key)}
                    aria-pressed={on}
                    className={`w-full min-w-0 h-9 border rounded-none flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase transition-colors disabled:opacity-50 ${
                      on ? t.pick : t.idle
                    }`}
                  >
                    <Icon size={14} className="shrink-0" />
                    <span className="truncate">{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <FormTextarea
            label="Remarks"
            labelIcon={<MessageSquareQuote size={12} className="text-indigo-500" />}
            rows={3}
            value={remark}
            onChange={(e) => setRemark(e.target.value)}
            placeholder="Optional notes"
            disabled={saving}
          />
        </div>
      </div>
    </Drawer>
  );
}

/** Edit a pending request before approval. */
export function PendingEditDrawer({ item, onClose, onSaved }) {
  const kindLabel = kindOf(item?.kind).label;
  const isExtend = kindLabel === "Extend";
  const [hours, setHours] = useState(
    isExtend && item?.extend_hours != null ? String(Math.round(Number(item.extend_hours) * 10) / 10) : ""
  );
  const [remark, setRemark] = useState(item?.remark || "");
  const [saving, setSaving] = useState(false);
  const [hoursError, setHoursError] = useState("");
  if (!item) return null;

  const close = () => !saving && onClose();
  const details = [
    item.machine_name || (item.maccode != null ? `M${item.maccode}` : null),
    item.process_name,
    item.stage_no != null ? `Stage ${item.stage_no}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const submit = async () => {
    if (saving) return;
    if (isExtend) {
      const h = Number(hours);
      if (!Number.isFinite(h) || h <= 0) {
        setHoursError("Enter hours greater than 0.");
        return toast.error("Enter hours greater than 0.");
      }
      setHoursError("");
    }
    setSaving(true);
    try {
      const body = { remark: String(remark || "").trim() };
      if (isExtend) body.extend_hours = Math.round(Number(hours) * 10) / 10;
      const res = await planService.extendUpdate(item.id, body);
      if (res?.success === false) throw new Error(res?.message || "Update failed.");
      toast.success(res?.message || `${kindLabel} request updated.`);
      onSaved?.(res?.data || null);
    } catch (err) {
      toast.error(err?.message || "Update failed.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      isOpen
      onClose={close}
      onSubmit={() => void submit()}
      title={`Edit ${kindLabel} Request`}
      description={item.pjobcardno ? fmtJc(item.pjobcardno) : undefined}
      maxWidth="max-w-2xl"
      footer={
        <div className={IMS_DRAWER_FOOTER_WRAP}>
          <button type="button" onClick={close} disabled={saving} className={IMS_DRAWER_BTN_CANCEL}>
            Cancel
          </button>
          <button type="button" onClick={() => void submit()} disabled={saving} title="Ctrl+S" className={IMS_DRAWER_BTN_PRIMARY}>
            {saving ? <Loader2 size={18} className="animate-spin" /> : null}
            Save
          </button>
        </div>
      }
    >
      <div className="space-y-3 pb-2">
        <DrawerSection title={`${kindLabel} Request`} bar={isExtend ? "bg-violet-500" : "bg-amber-500"}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3">
            <DrawerDetailField
              label="Job Card No"
              value={
                <span className={`font-mono font-bold ${isExtend ? "text-violet-800" : "text-amber-800"}`}>
                  {fmtJc(item.pjobcardno)}
                </span>
              }
            />
            <DrawerDetailField
              label="Type"
              value={
                <span className={`font-semibold ${isExtend ? "text-violet-700" : "text-amber-700"}`}>{kindLabel}</span>
              }
            />
            <DrawerDetailField label="Details" value={details || "—"} wide />
            <DrawerDetailField label="Requested By" value={item.requested_by || "—"} />
          </div>
        </DrawerSection>

        <div className="pt-1 space-y-4">
          {isExtend ? (
            <div className="space-y-1.5">
              <FormLabel required>Extend Hours</FormLabel>
              <input
                type="number"
                min="0.1"
                step="0.1"
                value={hours}
                onChange={(e) => {
                  setHours(e.target.value);
                  if (hoursError) setHoursError("");
                }}
                disabled={saving}
                className={hoursError ? ERR_INPUT : OK_INPUT}
                placeholder="e.g. 1.5"
              />
              {hoursError ? <p className="text-[11px] text-rose-600">{hoursError}</p> : null}
            </div>
          ) : null}
          <FormTextarea
            label="Remarks"
            labelIcon={<MessageSquareQuote size={12} className="text-indigo-500" />}
            rows={3}
            value={remark}
            onChange={(e) => setRemark(e.target.value)}
            placeholder="Optional notes"
            disabled={saving}
          />
        </div>
      </div>
    </Drawer>
  );
}

/**
 * @param {{
 *   visible?: boolean,
 *   refreshKey?: number,
 *   pageTab?: string,
 *   onPageTabChange?: (id: string) => void,
 *   tabs?: { id: string, label: string, icon?: unknown }[],
 *   pendingView?: string,
 *   onPendingViewChange?: (id: string) => void,
 *   onPendingCount?: (n: number) => void,
 *   onDecided?: (type: string) => void,
 * }} props
 */
export default function ExtendPendingPanel({
  visible = true,
  refreshKey = 0,
  pageTab = "pending",
  onPageTabChange,
  tabs = [],
  pendingView = "pending",
  onPendingViewChange,
  onPendingCount,
  onDecided,
}) {
  const [viewMode, handleViewMode] = useViewMode();
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState([]);
  const [tempSearch, setTempSearch] = useState("");
  const [selected, setSelected] = useState(null);
  const [decideItem, setDecideItem] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await planService.extendPending({});
      const next = Array.isArray(res?.data) ? res.data : [];
      setRows(next);
      setSelected((prev) => (prev && next.some((r) => String(r.id) === String(prev)) ? prev : null));
      onPendingCount?.(next.length);
      return next;
    } catch {
      setRows([]);
      setSelected(null);
      onPendingCount?.(0);
      return [];
    } finally {
      setLoading(false);
    }
  }, [onPendingCount]);

  useEffect(() => {
    if (!visible) return undefined;
    void load();
    return undefined;
  }, [visible, refreshKey, load]);

  const filtered = useMemo(() => {
    const q = String(tempSearch || "").trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => {
      const hay = [
        r.pjobcardno,
        fmtJc(r.pjobcardno),
        r.kind,
        r.machine_name,
        r.process_name,
        r.requested_by,
        r.remark,
        r.extend_hours,
        r.maccode != null ? `M${r.maccode}` : null,
      ]
        .filter((v) => v != null && v !== "")
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [rows, tempSearch]);

  const selectedRow = useMemo(
    () => filtered.find((r) => String(r.id) === String(selected)) ?? null,
    [filtered, selected]
  );

  const openDecide = useCallback(() => {
    if (!selectedRow) return toast.info("Select a pending row first.");
    setDecideItem(selectedRow);
  }, [selectedRow]);

  const { tableHotkeyProps } = useListDrawerHotkeys({
    module: PLANNING_MODULE,
    modalOpen: !visible || Boolean(decideItem),
    selectedId: selected,
    getSelectedRow: () => selectedRow,
    openApprove: (row) => setDecideItem(row),
    canApproveSelection: () => Boolean(selectedRow),
    approveBlockedMessage: "Select a pending request to Approve (Ctrl+A).",
    onApproveBlocked: () => toast.info("Select a pending request to Approve (Ctrl+A)."),
  });

  const headers = useMemo(
    () => [
      ["#", "id", (_v, _row, i) => <span className={IMS_TABLE_CELL_TEXT}>{i + 1}</span>, { fixed: true, width: "50px", align: "center" }],
      [
        "JC",
        "pjobcardno",
        (v) => <span className={`${IMS_TABLE_CELL_TEXT} font-mono font-bold text-indigo-700`}>{fmtJc(v)}</span>,
        { width: "120px" },
      ],
      [
        "Type",
        "kind",
        (v) => {
          const { label } = kindOf(v);
          return (
            <span className={`${IMS_TABLE_CELL_TEXT} font-semibold ${label === "Extend" ? "text-sky-700" : "text-amber-700"}`}>
              {label}
            </span>
          );
        },
        { width: "80px" },
      ],
      [
        "Detail",
        "extend_hours",
        (v, row) => {
          if (String(row.kind || "").toLowerCase() === "complete") {
            return <span className={`${IMS_TABLE_CELL_TEXT} text-slate-600`}>Qty mismatch</span>;
          }
          if (String(row.kind || "").toLowerCase() === "hold") {
            return <span className={`${IMS_TABLE_CELL_TEXT} text-slate-600`}>Pause job</span>;
          }
          return (
            <span className={`${IMS_TABLE_CELL_TEXT} tabular-nums font-semibold text-violet-700`}>
              {v != null ? `+${Math.round(Number(v) * 10) / 10}h` : "—"}
            </span>
          );
        },
        { width: "110px", align: "right" },
      ],
      [
        "Seq",
        "seq",
        (v) => (
          <span className={`${IMS_TABLE_CELL_TEXT} tabular-nums`}>
            {v != null && v !== "" && Number.isFinite(Number(v)) ? String(v) : "—"}
          </span>
        ),
        { width: "60px", align: "right" },
      ],
      [
        "MP",
        "mpdocno",
        (v) => (
          <span className={`${IMS_TABLE_CELL_TEXT} font-mono tabular-nums`}>
            {v != null && Number(v) > 0 ? String(v) : "—"}
          </span>
        ),
        { width: "70px", align: "right" },
      ],
      [
        "Details",
        "process_name",
        (_v, row) => {
          const parts = [
            row.machine_name || (row.maccode != null ? `M${row.maccode}` : null),
            row.process_name,
            row.stage_no != null ? `Stage ${row.stage_no}` : null,
          ].filter(Boolean);
          return (
            <div className="flex flex-col gap-0.5 py-1">
              <span className={`${IMS_TABLE_CELL_TEXT} text-slate-700`}>{parts.length ? parts.join(" · ") : "—"}</span>
              {row.remark ? <span className="text-[10px] text-slate-500">{row.remark}</span> : null}
            </div>
          );
        },
        { width: "280px" },
      ],
      ["Requested By", "requested_by", (v) => <span className={IMS_TABLE_CELL_TEXT}>{v || "—"}</span>, { width: "120px" }],
      ["Requested At", "requested_at", (v) => <span className={IMS_TABLE_CELL_DATE}>{fmtWhen(v)}</span>, { width: "160px" }],
    ],
    []
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
      {decideItem ? (
        <PendingDecideDrawer
          item={decideItem}
          onClose={() => setDecideItem(null)}
          onSaved={async (type) => {
            setDecideItem(null);
            setSelected(null);
            await load();
            onDecided?.(type);
          }}
        />
      ) : null}

      <ListPageToolbar>
        <ListPageToolbarLayout
          tabs={
            tabs.length ? (
              <ImsSegmentedTabs active={pageTab} onChange={onPageTabChange} tabs={tabs} />
            ) : null
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <ActionButton
                module={PLANNING_MODULE}
                action="authorize"
                variant="outline"
                label="Approve"
                icon={CheckCircle}
                disabled={!selectedRow}
                record={selectedRow}
                onClick={openDecide}
                title="Approve (Ctrl+A)"
                className={`${LIST_PAGE_ACTION_CLASS} px-3 sm:px-4 bg-white border-slate-300 text-emerald-600`}
              />
              <button
                type="button"
                onClick={() => void load()}
                disabled={loading}
                className={`${LIST_PAGE_ACTION_CLASS} inline-flex items-center justify-center gap-2 border border-slate-300 bg-white px-3 text-slate-600 hover:bg-slate-50 disabled:opacity-60`}
                aria-label="Refresh"
              >
                <RefreshCcw size={14} className={`shrink-0 ${loading ? "animate-spin text-indigo-600" : ""}`} />
              </button>
            </div>
          }
          viewToggle={
            <ListPageExportToggle viewMode={viewMode} setMode={handleViewMode} viewToggleClassName="h-8" />
          }
        />
      </ListPageToolbar>

      <ListPageFilterStrip>
        <DateRangeFilter
          showDate={false}
          fromDate=""
          toDate=""
          searchValue={tempSearch}
          onSearchChange={(next) => {
            setTempSearch(String(next ?? ""));
            setSelected(null);
          }}
          searchPlaceholder="Search JC, machine, or requester…"
          searchLabel="Quick Search"
          searchVariant="quick"
          applyOnSearchEnter={false}
          instantClientExtras
          extraFilters={[
            {
              label: "View",
              key: "pageView",
              value: pendingView,
              preserveOrder: true,
              variant: "quick",
              options: [
                { label: "Pending", value: "pending" },
                { label: "Report", value: "report" },
              ],
            },
          ]}
          onExtraFilterChange={(key, value) => {
            if (key !== "pageView") return;
            onPendingViewChange?.(value === "report" ? "report" : "pending");
          }}
          onApply={() => {}}
          onReset={() => {
            setTempSearch("");
            setSelected(null);
          }}
        />
      </ListPageFilterStrip>

      <div className="relative z-0 isolate flex h-0 min-h-0 flex-1 flex-col overflow-hidden bg-white">
        <DataTable
          headers={headers}
          data={filtered}
          loading={loading && filtered.length === 0}
          viewMode={viewMode}
          showSelection
          enableCellSelection={false}
          idKey="id"
          selectedId={selected}
          onSelect={(id) => setSelected((prev) => (String(prev) === String(id) ? null : id))}
          emptyIcon={Activity}
          emptyMessage="No requests pending approval"
          {...tableHotkeyProps}
        />
      </div>

      <AppListFooter
        leftContent={
          <span className={FOOTER_TEXT_CLASS}>
            Showing {filtered.length} of {rows.length} pending requests
            {selectedRow ? ` · Selected ${fmtJc(selectedRow.pjobcardno)}` : ""}
          </span>
        }
      />
    </div>
  );
}
