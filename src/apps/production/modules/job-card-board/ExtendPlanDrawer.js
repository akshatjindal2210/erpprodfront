"use client";

/**
 * Running JC — Extend hours.
 * Same Plan Line / Schedule layout as View drawer + hours / remark.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, MessageSquareQuote, Timer } from "lucide-react";
import { toast } from "react-toastify";

import Drawer from "@/ui/primitives/Drawer";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import { ERR_INPUT, OK_INPUT, FormLabel } from "@/ui/common/Constants";
import { focusFirstError } from "@/platform/utils/form/formFocus";
import { DrawerSection, DrawerDetailField } from "@/apps/production/modules/shortage/primeItem";
import { IMS_TABLE_CELL_TEXT } from "@/ui/common/list/listPageShellClasses";
import { PROCESS_STATUS_LABELS, PROCESS_STATUS_BADGE } from "@/apps/production/lib/constants/processStatus";
import { formatDocDate } from "@/platform/utils/core/utilHelper";
import { planService } from "@/apps/production/lib/services/plan";
import { resolvePlanLineDocno, doneHoursFromCard, minToHours, formatMinHours, formatDoneHoursLabel } from "@/apps/production/modules/job-card-board/board";

const FIELD_ORDER = ["hours", "remarks"];

function day(v) {
  return formatDocDate(v) || "—";
}

function when(v) {
  if (!v) return "—";
  const date = formatDocDate(v);
  if (!date) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return date;
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${date} ${hh}:${mm}`;
}

function hoursFromMin(m) {
  return formatMinHours(m) || "—";
}

function totalHrsFromMin(setup, run) {
  const a = setup != null && setup !== "" ? Number(setup) : NaN;
  const b = run != null && run !== "" ? Number(run) : NaN;
  if (!Number.isFinite(a) && !Number.isFinite(b)) return "—";
  return hoursFromMin((Number.isFinite(a) ? a : 0) + (Number.isFinite(b) ? b : 0));
}

function fmtH(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return `${Math.round(n * 10) / 10}h`;
}

function qtyLabel(d) {
  const line = Number(d?.line_qty ?? d?.qty) || 0;
  const total = Number(d?.plan_qty ?? d?.qty) || 0;
  if (d?.multi_jc_split && total > line) return `${line.toLocaleString()} / ${total.toLocaleString()}`;
  return line.toLocaleString();
}

export default function ExtendPlanDrawer({ card, open, onClose, onSaved, canApprove = false }) {
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState(null);
  const [hours, setHours] = useState("");
  const [remarks, setRemarks] = useState("");
  const [approveOnSave, setApproveOnSave] = useState(false);
  const [errors, setErrors] = useState({});
  const formRef = useRef(null);

  useEffect(() => {
    if (!open || !card) {
      setDetail(null);
      setHours("");
      setRemarks("");
      setApproveOnSave(false);
      setErrors({});
      return undefined;
    }
    let cancelled = false;
    const docno = resolvePlanLineDocno(card);
    (async () => {
      setLoading(true);
      try {
        if (!docno) throw new Error("Plan line not found.");
        const res = await planService.getById(docno);
        if (cancelled) return;
        setDetail(res?.data || null);
      } catch (err) {
        if (!cancelled) {
          setDetail(null);
          toast.error(err?.message || "Failed to load plan line.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, card]);

  const stats = useMemo(() => {
    const setupH = minToHours(detail?.setup_min);
    const runH = minToHours(detail?.run_min);
    const planned =
      detail?.est_hours != null
        ? Number(detail.est_hours)
        : setupH != null || runH != null
          ? Math.round(((setupH || 0) + (runH || 0)) * 10) / 10
          : Number(card?.est_hours) || null;
    const allocated = doneHoursFromCard(detail || card);
    const remaining =
      planned != null ? Math.max(0, Math.round((planned - allocated) * 10) / 10) : null;
    const add = Number(hours);
    const after =
      planned != null && Number.isFinite(add) && add > 0
        ? Math.round((planned + add) * 10) / 10
        : null;
    return { planned, allocated, remaining, after };
  }, [detail, card, hours]);

  const close = () => !saving && onClose?.();

  const submit = async () => {
    const nextErrors = {};
    const h = Number(hours);
    if (!Number.isFinite(h) || h <= 0) nextErrors.hours = "Enter hours greater than 0";
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      toast.error("Please fix the highlighted fields before saving.");
      focusFirstError(nextErrors, FIELD_ORDER, (key) =>
        formRef.current?.querySelector(`[data-field="${key}"]`)
      );
      return;
    }

    const docno = resolvePlanLineDocno(card);
    if (!docno) return toast.error("Plan line not found.");

    setSaving(true);
    try {
      const res = await planService.extendRequest(docno, {
        extend_hours: Math.round(h * 10) / 10,
        remark: String(remarks || "").trim(),
        ...(canApprove && approveOnSave ? { approve: true } : {}),
      });
      if (res?.success === false) throw new Error(res?.message || "Extend request failed.");
      toast.success(
        res?.message ||
          (canApprove && approveOnSave
            ? `Extend ${fmtH(h)} approved.`
            : `Extend ${fmtH(h)} sent for approval.`)
      );
      onSaved?.(res?.data ?? { pending: !(canApprove && approveOnSave), status: canApprove && approveOnSave ? "approved" : "pending" });
      onClose?.();
    } catch (err) {
      toast.error(err?.message || "Extend request failed.");
    } finally {
      setSaving(false);
    }
  };

  if (!open || !card) return null;

  const statusKey = String(detail?.status || card?.status || "planning").toLowerCase();
  const title = detail?.pjobcardno || card?.job_card_no || "Plan";

  const footer = (
    <div className="flex w-full items-center justify-end gap-3">
      <button
        type="button"
        onClick={close}
        disabled={saving}
        className="min-w-[88px] px-5 py-2.5 text-sm font-bold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50 disabled:opacity-50"
      >
        No
      </button>
      <button
        type="button"
        onClick={() => void submit()}
        disabled={saving || loading || !detail}
        className="flex min-w-[88px] items-center justify-center gap-2 rounded-xl bg-violet-600 px-6 py-2.5 text-sm font-bold text-white shadow-lg shadow-violet-100 transition-all hover:bg-violet-700 disabled:opacity-50"
      >
        {saving ? (
          <>
            <Loader2 size={18} className="animate-spin" /> Saving
          </>
        ) : (
          <>
            <Timer size={18} /> Yes
          </>
        )}
      </button>
    </div>
  );

  return (
    <Drawer
      isOpen={open}
      onClose={close}
      onSubmit={() => void submit()}
      title={`Extend ${title}`}
      description={
        detail?.prime_item_code || card?.prime_item_code
          ? `Prime · ${detail?.prime_item_code || card?.prime_item_code}`
          : undefined
      }
      maxWidth="max-w-xl"
      footer={footer}
    >
      {loading || !detail ? (
        <div className="flex items-center justify-center gap-2 py-12 text-[11px] text-slate-500">
          <Loader2 size={14} className="animate-spin" /> Loading…
        </div>
      ) : (
        <form
          ref={formRef}
          className="space-y-3 pb-2"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <DrawerSection title="Plan Line" bar="bg-violet-500">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3">
              <DrawerDetailField
                label="Job Card No"
                value={<span className="font-mono font-bold text-violet-700">{detail.pjobcardno || "—"}</span>}
              />
              <DrawerDetailField
                label="Prime Item"
                value={<span className="font-bold uppercase">{detail.prime_item_code || "—"}</span>}
              />
              <DrawerDetailField label="Process" value={detail.process_name || detail.proccode || "—"} />
              <DrawerDetailField label="Machine" value={detail.machine_name || detail.maccode || "—"} />
              <DrawerDetailField label="Stage" value={detail.stage_no != null ? String(detail.stage_no) : "—"} />
              <DrawerDetailField label="Qty" value={qtyLabel(detail)} />
              <DrawerDetailField
                label="RM Wire"
                value={
                  <span className="font-mono font-bold uppercase text-slate-800" title={detail.rm_itemdcode ? `dcode ${detail.rm_itemdcode}` : undefined}>
                    {detail.rm_item_code || "—"}
                  </span>
                }
              />
              <DrawerDetailField
                label="RM Qty (KG)"
                value={
                  detail.rm_qty != null && detail.rm_qty !== ""
                    ? Number(detail.rm_qty).toLocaleString(undefined, { maximumFractionDigits: 3 })
                    : "—"
                }
              />
              <DrawerDetailField
                label="Status"
                value={
                  <span className={`border px-2 py-0.5 text-[9px] font-black uppercase ${PROCESS_STATUS_BADGE[statusKey] || ""}`}>
                    {PROCESS_STATUS_LABELS[statusKey] || statusKey}
                  </span>
                }
              />
              <DrawerDetailField label="Est. Shifts" value={detail.est_shifts != null ? String(detail.est_shifts) : "—"} />
              <DrawerDetailField label="Est. Hours" value={detail.est_hours != null ? String(detail.est_hours) : "—"} />
              <DrawerDetailField
                label="Done"
                value={
                  <span className="tabular-nums font-semibold text-emerald-700">
                    {formatDoneHoursLabel(detail || card) || fmtH(stats.allocated)}
                  </span>
                }
              />
              <DrawerDetailField label="Remaining" value={<span className="tabular-nums font-semibold text-amber-700">{fmtH(stats.remaining)}</span>} />
            </div>
          </DrawerSection>

          <DrawerSection title="Schedule" bar="bg-slate-400">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3">
              <DrawerDetailField label="System Est. Start" value={<span className="tabular-nums text-slate-900">{day(detail.sys_start)}</span>} />
              <DrawerDetailField label="System Est. End" value={<span className="tabular-nums text-slate-900">{day(detail.sys_end)}</span>} />
              <DrawerDetailField label="Actual Start" value={<span className={`${IMS_TABLE_CELL_TEXT} tabular-nums text-emerald-600`}>{when(detail.act_start)}</span>} />
              <DrawerDetailField label="Actual End" value={<span className={`${IMS_TABLE_CELL_TEXT} tabular-nums text-emerald-600`}>{when(detail.act_end)}</span>} />
              {detail.act_start && detail.act_end ? (
                <>
                  <DrawerDetailField label="Final Start" value={<span className={`${IMS_TABLE_CELL_TEXT} tabular-nums font-semibold text-emerald-700`}>{when(detail.act_start)}</span>} />
                  <DrawerDetailField label="Final End" value={<span className={`${IMS_TABLE_CELL_TEXT} tabular-nums font-semibold text-emerald-700`}>{when(detail.act_end)}</span>} />
                </>
              ) : null}
              <div className="grid grid-cols-3 gap-3 sm:col-span-2">
                <DrawerDetailField label="Setup Hrs" value={<span className="tabular-nums">{hoursFromMin(detail.setup_min)}</span>} />
                <DrawerDetailField label="Run Hrs" value={<span className="tabular-nums">{hoursFromMin(detail.run_min)}</span>} />
                <DrawerDetailField
                  label="Total Hrs"
                  value={
                    <span className="tabular-nums font-semibold text-slate-900">
                      {totalHrsFromMin(detail.setup_min, detail.run_min)}
                    </span>
                  }
                />
              </div>
            </div>
          </DrawerSection>

          <DrawerSection title="Extend" bar="bg-sky-500">
            <div className="space-y-1 p-3">
              <div data-field="hours" className="w-full">
                <FormLabel required>Extend Hours</FormLabel>
                <input
                  type="number"
                  min={0.1}
                  step={0.1}
                  value={hours}
                  onChange={(e) => {
                    setHours(e.target.value);
                    if (errors.hours) setErrors((p) => ({ ...p, hours: "" }));
                  }}
                  disabled={saving}
                  placeholder="2.5"
                  className={`w-full rounded-lg border px-3 py-2 text-sm tabular-nums ${errors.hours ? ERR_INPUT : OK_INPUT}`}
                />
                {errors.hours ? <p className="mt-1 text-xs text-rose-500">{errors.hours}</p> : null}
                {stats.after != null ? (
                  <p className="mt-1 text-[10px] font-semibold text-indigo-600">After extend · Est. {fmtH(stats.after)}</p>
                ) : null}
              </div>

              <div data-field="remarks" className="w-full">
                <FormTextarea
                  label="Remarks"
                  labelIcon={<MessageSquareQuote size={12} className="text-indigo-500" />}
                  className="[&_textarea]:!min-h-[3.5rem] [&_textarea]:!py-2 [&_textarea]:!text-[11px]"
                  value={remarks}
                  onChange={(e) => {
                    setRemarks(e.target.value);
                    if (errors.remarks) setErrors((p) => ({ ...p, remarks: "" }));
                  }}
                  placeholder="Why extra time is needed... (optional)"
                  disabled={saving}
                  error={errors.remarks}
                  rows={3}
                />
              </div>
              {canApprove ? (
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                  <span className="text-[11px] font-semibold text-slate-700">Approve on save</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={approveOnSave}
                    disabled={saving}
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
            </div>
          </DrawerSection>
        </form>
      )}
    </Drawer>
  );
}
