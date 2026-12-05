"use client";

import { useEffect, useState, useRef } from "react";
import {
  X,
  Trash2,
  AlertTriangle,
  Play,
  Pause,
  CheckCircle2,
  Timer,
  Info,
  Undo2,
} from "lucide-react";
import { toast } from "react-toastify";
import ModuleSopAcknowledgment from "@/ui/common/system/ModuleSopAcknowledgment";
import { useEscapeKey } from "@/platform/hooks/system/useEscapeKey";
import OverlayModal from "@/ui/primitives/OverlayModal";

/** Visual tone for confirm popup — Start / Hold / Complete / Extend / delete. */
const TONES = {
  danger: {
    Icon: Trash2,
    HintIcon: AlertTriangle,
    iconWrap: "bg-rose-50 border-rose-200",
    icon: "text-rose-600",
    hintWrap: "bg-rose-50 border-rose-100",
    hintIcon: "text-rose-500",
    hintText: "text-rose-700",
    focusRing: "focus:ring-rose-200",
    confirmBtn: "bg-rose-600 hover:bg-rose-700",
  },
  start: {
    Icon: Play,
    HintIcon: Info,
    iconWrap: "bg-emerald-50 border-emerald-200",
    icon: "text-emerald-600",
    hintWrap: "bg-emerald-50 border-emerald-100",
    hintIcon: "text-emerald-500",
    hintText: "text-emerald-800",
    focusRing: "focus:ring-emerald-200",
    confirmBtn: "bg-emerald-600 hover:bg-emerald-700",
  },
  hold: {
    Icon: Pause,
    HintIcon: Info,
    iconWrap: "bg-amber-50 border-amber-200",
    icon: "text-amber-600",
    hintWrap: "bg-amber-50 border-amber-100",
    hintIcon: "text-amber-500",
    hintText: "text-amber-800",
    focusRing: "focus:ring-amber-200",
    confirmBtn: "bg-amber-600 hover:bg-amber-700",
  },
  complete: {
    Icon: CheckCircle2,
    HintIcon: Info,
    iconWrap: "bg-slate-100 border-slate-200",
    icon: "text-slate-700",
    hintWrap: "bg-slate-50 border-slate-200",
    hintIcon: "text-slate-500",
    hintText: "text-slate-700",
    focusRing: "focus:ring-slate-200",
    confirmBtn: "bg-slate-700 hover:bg-slate-800",
  },
  extend: {
    Icon: Timer,
    HintIcon: Info,
    iconWrap: "bg-violet-50 border-violet-200",
    icon: "text-violet-600",
    hintWrap: "bg-violet-50 border-violet-100",
    hintIcon: "text-violet-500",
    hintText: "text-violet-800",
    focusRing: "focus:ring-violet-200",
    confirmBtn: "bg-violet-600 hover:bg-violet-700",
  },
  pending: {
    Icon: Undo2,
    HintIcon: Info,
    iconWrap: "bg-amber-50 border-amber-200",
    icon: "text-amber-600",
    hintWrap: "bg-amber-50 border-amber-100",
    hintIcon: "text-amber-500",
    hintText: "text-amber-800",
    focusRing: "focus:ring-amber-200",
    confirmBtn: "bg-amber-600 hover:bg-amber-700",
  },
};

/**
 * Shared confirm popup (delete / Yes-No style actions).
 * {string} [moduleSlug] — when set, delete SOP (module_sops, permission delete) is enforced on confirmation.
 * Optional title / button labels / tone let Start·Hold·Complete·Extend reuse the same modal.
 * tone: "danger" | "start" | "hold" | "complete" | "extend" | "pending"
 */
export default function DeleteModal({
  item,
  onClose,
  onSuccess,
  service,
  entityLabel,
  idKey = "id",
  titleKey = "name",
  nameKey,
  warningMessage,
  moduleSlug = null,
  requireRemark = false,
  /** Show remark box even when optional (e.g. board Start / Hold / Complete). */
  showRemark = false,
  remarkLabel = "Remark",
  title = null,
  confirmButtonLabel = null,
  cancelButtonLabel = "Cancel",
  confirmPrompt = null,
  successMessage = null,
  /** Action look: start | hold | complete | extend | danger (default). */
  tone = "danger",
  /** Backdrop / outside click closes (default true). Board Start·Hold·Complete → false. */
  closeOnOutside = true,
  /** Board Hold/Extend: Authorize users can approve on the same save. */
  showApproveToggle = false,
  approveToggleLabel = "Approve on save",
}) {
  const remarkVisible = requireRemark || showRemark;
  const resolvedTitleKey = nameKey ?? titleKey;
  const [loading, setLoading] = useState(false);
  const [remark, setRemark] = useState("");
  const [approveOnSave, setApproveOnSave] = useState(false);
  const sopAckRef = useRef(null);
  const skin = TONES[tone] || TONES.danger;
  const HeaderIcon = skin.Icon;
  const HintIcon = skin.HintIcon;

  const itemKey =
    item == null
      ? ""
      : String(item[idKey] ?? item.id ?? item.task_id ?? item.name ?? "");

  useEffect(() => {
    setRemark("");
    setApproveOnSave(false);
    setLoading(false);
  }, [itemKey]);

  useEscapeKey(onClose, !!item && closeOnOutside);

  if (!item) return null;

  const fallbackIdKey = Object.keys(item).find(
    (key) => key.endsWith("_id") || key.endsWith("_uid"),
  );
  const recordId =
    item[idKey] ?? item.id ?? item.task_id ?? (fallbackIdKey ? item[fallbackIdKey] : undefined);
  const recordTitle =
    item[resolvedTitleKey] ?? item.name ?? item.title ?? item.label ?? recordId;

  const handleDelete = async () => {
    if (moduleSlug && !sopAckRef.current?.assertAcknowledged()) return;
    if (requireRemark && !String(remark).trim()) {
      toast.error("Please enter a remark.");
      return;
    }
    setLoading(true);
    try {
      if (recordId === undefined || recordId === null) {
        throw new Error("Delete ID not found for selected record");
      }
      const trimmedRemark = String(remark).trim();
      await service.delete(
        recordId,
        remarkVisible ? trimmedRemark || undefined : undefined,
        showApproveToggle ? { approve: approveOnSave } : undefined
      );
      if (successMessage !== false && successMessage !== "") {
        toast.success(successMessage || `${entityLabel} deleted`);
      }
      onSuccess?.();
      onClose?.();
    } catch (err) {
      const msg = err?.message || err?.payload?.message || "";
      if (
        msg.toLowerCase().includes("foreign") ||
        msg.toLowerCase().includes("constraint") ||
        msg.toLowerCase().includes("referenced")
      ) {
        toast.error(`Cannot delete — this ${entityLabel.toLowerCase()} is currently in use`, {
          autoClose: 5000,
        });
      } else {
        toast.error(msg || "Failed to delete");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <OverlayModal open onBackdropClick={closeOnOutside ? onClose : () => {}}>
      <form
        className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200"
        onSubmit={(e) => {
          e.preventDefault();
          void handleDelete();
        }}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className={`w-8 h-8 rounded-lg border flex items-center justify-center ${skin.iconWrap}`}>
              <HeaderIcon size={14} className={skin.icon} />
            </div>
            <h3 id="delete-modal-title" className="text-sm font-semibold text-slate-800">
              {title || `Delete ${entityLabel}`}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <div className="px-5 py-5 space-y-3">
          <div className={`flex gap-3 p-3 border rounded-xl ${skin.hintWrap}`}>
            <HintIcon size={15} className={`${skin.hintIcon} flex-shrink-0 mt-0.5`} />
            <p className={`text-xs ${skin.hintText}`}>
              {warningMessage ||
                `This action cannot be undone. If this ${entityLabel.toLowerCase()} is assigned to any records, deletion will fail.`}
            </p>
          </div>
          <p className="text-sm text-slate-600">
            {confirmPrompt || (
              <>
                Are you sure you want to delete{" "}
                <span className="font-semibold text-slate-800">&quot;{recordTitle}&quot;</span>?
              </>
            )}
          </p>
          {remarkVisible ? (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                {remarkLabel}
                {requireRemark ? <span className="text-rose-500"> *</span> : (
                  <span className="text-slate-400 font-normal"> (optional)</span>
                )}
              </label>
              <textarea
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                rows={4}
                autoFocus
                disabled={loading}
                placeholder="Enter remark..."
                className={`w-full resize-y min-h-[96px] rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 disabled:opacity-50 ${skin.focusRing}`}
              />
            </div>
          ) : null}
          {showApproveToggle ? (
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
              <span className="text-sm font-medium text-slate-700">{approveToggleLabel}</span>
              <button
                type="button"
                role="switch"
                aria-checked={approveOnSave}
                disabled={loading}
                onClick={() => setApproveOnSave((v) => !v)}
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
                  approveOnSave ? "bg-emerald-500" : "bg-slate-300"
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    approveOnSave ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </label>
          ) : null}
          {moduleSlug ? (
            <ModuleSopAcknowledgment
              ref={sopAckRef}
              key={String(recordId)}
              moduleSlug={moduleSlug}
              permissionType="delete"
              isOpen
            />
          ) : null}
        </div>

        <div className="px-5 py-4 border-t border-slate-100 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 text-sm font-medium text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50 transition-all disabled:opacity-50"
          >
            {cancelButtonLabel || "Cancel"}
          </button>
          <button
            type="submit"
            disabled={loading || (requireRemark && !String(remark).trim())}
            title="Ctrl+S"
            className={`px-4 py-2 text-sm font-medium text-white rounded-xl transition-all flex items-center gap-2 disabled:opacity-60 ${skin.confirmBtn}`}
          >
            {loading ? (
              <>
                <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                  />
                </svg>
                Saving…
              </>
            ) : (
              <>
                <HeaderIcon size={14} /> {confirmButtonLabel || "Delete"}
              </>
            )}
          </button>
        </div>
      </form>
    </OverlayModal>
  );
}
