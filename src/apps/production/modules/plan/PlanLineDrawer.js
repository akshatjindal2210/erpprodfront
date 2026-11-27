"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "react-toastify";

import Drawer from "@/ui/primitives/Drawer";
import { FormLabel, OK_INPUT } from "@/ui/common/Constants";
import RmStoreDrawerFooter from "@/apps/rmstore/lib/helpers/RmStoreDrawerFooter";
import { DrawerSection, DrawerDetailField } from "@/apps/production/modules/shortage/primeItem";
import { planService } from "@/apps/production/lib/services/plan";
import { PROCESS_STATUS_VALUES, PROCESS_STATUS_LABELS } from "@/apps/production/lib/constants/processStatus";
import { formatDateTime, formatDocDate } from "@/platform/utils/core/utilHelper";
import { formatMinHours } from "@/apps/production/modules/job-card-board/board";

/**
 * Planning Table — View / Edit one prod_plan line (not Maintain Job Card).
 * BE minutes → FE hours; manpower window = calendar only.
 */
export default function PlanLineDrawer({ row, mode = "edit", onClose, onSaved }) {
  const isView = mode === "view";
  const [saving, setSaving] = useState(false);
  const [detailLoading, setDetailLoading] = useState(true);
  const [detail, setDetail] = useState(null);
  const [status, setStatus] = useState(row?.statusKey || "pending");

  useEffect(() => {
    let cancelled = false;
    const docno = Number(row?.plan_docno || row?.id);
    if (!docno) {
      setDetailLoading(false);
      return undefined;
    }
    (async () => {
      setDetailLoading(true);
      try {
        const res = await planService.getById(docno);
        if (cancelled) return;
        const d = res?.data || null;
        setDetail(d);
        if (d?.status) setStatus(String(d.status).toLowerCase());
      } catch (err) {
        if (!cancelled) toast.error(err?.message || "Failed to load plan line.");
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [row?.plan_docno, row?.id]);

  if (!row) return null;

  const close = () => !saving && onClose?.();

  const submit = async () => {
    if (isView || saving) return;
    setSaving(true);
    try {
      const res = await planService.update(row.plan_docno || row.id, { status });
      if (res?.success === false) throw new Error(res?.message);
      toast.success(res?.message || "Plan line updated.");
      onSaved?.();
    } catch (err) {
      toast.error(err?.message || "Update failed.");
    } finally {
      setSaving(false);
    }
  };

  const rmWire = detail?.rm_item_code ? String(detail.rm_item_code).trim() : null;
  const rmQty =
    detail?.rm_qty != null && detail?.rm_qty !== ""
      ? Number(detail.rm_qty).toLocaleString(undefined, { maximumFractionDigits: 3 })
      : null;
  const day = (v) => (v ? formatDocDate(v) || String(v).slice(0, 10) : "—");
  const hoursFromMin = (m) => formatMinHours(m) || "—";
  const totalHrsFromMin = (setup, run) => {
    const a = setup != null && setup !== "" ? Number(setup) : NaN;
    const b = run != null && run !== "" ? Number(run) : NaN;
    if (!Number.isFinite(a) && !Number.isFinite(b)) return "—";
    return hoursFromMin((Number.isFinite(a) ? a : 0) + (Number.isFinite(b) ? b : 0));
  };

  const footer = (
    <RmStoreDrawerFooter
      onClose={close}
      loading={saving}
      readOnly={isView}
      isEdit={!isView}
      canApprove={false}
      onSave={() => void submit()}
      saveLabel="Save"
      loadingLabel="Saving..."
    />
  );

  return (
    <Drawer
      isOpen
      onClose={close}
      onSubmit={isView ? close : () => void submit()}
      title={isView ? "View Plan Line" : "Edit Plan Line"}
      description={`${row.job_card_no || "—"} · ${row.process || "—"} · ${row.machine || "—"}`}
      maxWidth="max-w-xl"
      footer={footer}
    >
      {detailLoading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-[11px] text-slate-500">
          <Loader2 size={14} className="animate-spin" /> Loading…
        </div>
      ) : (
        <div className="space-y-3 pb-2">
          <DrawerSection title="Plan Line" bar="bg-indigo-500">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3">
              <DrawerDetailField label="Job Card No" value={<span className="font-mono font-bold text-indigo-700">{row.job_card_no}</span>} />
              <DrawerDetailField label="Prime Item" value={<span className="font-bold uppercase">{row.prime_item_code || "—"}</span>} />
              <DrawerDetailField label="Process" value={row.process || "—"} />
              <DrawerDetailField label="Machine" value={row.machine || "—"} />
              <DrawerDetailField label="Stage" value={row.stage != null ? String(row.stage) : "—"} />
              <DrawerDetailField label="Qty" value={Number(row.qty || 0).toLocaleString()} />
              <DrawerDetailField
                label="RM Wire"
                value={
                  <span
                    className="font-mono font-bold uppercase text-slate-800"
                    title={detail?.rm_itemdcode ? `dcode ${detail.rm_itemdcode}` : undefined}
                  >
                    {rmWire || "—"}
                  </span>
                }
              />
              <DrawerDetailField label="RM Qty (KG)" value={rmQty || "—"} />
            </div>
          </DrawerSection>

          <DrawerSection title="Schedule" bar="bg-slate-400">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3">
              <DrawerDetailField
                label="Setup Hrs"
                value={<span className="tabular-nums">{hoursFromMin(detail?.setup_min ?? row.setup_min)}</span>}
              />
              <DrawerDetailField
                label="Run Hrs"
                value={<span className="tabular-nums">{hoursFromMin(detail?.run_min ?? row.run_min)}</span>}
              />
              <DrawerDetailField
                label="Total Hrs"
                value={
                  <span className="tabular-nums font-semibold text-slate-900">
                    {totalHrsFromMin(detail?.setup_min ?? row.setup_min, detail?.run_min ?? row.run_min)}
                  </span>
                }
              />
              <div className="space-y-1 sm:col-span-2">
                <FormLabel>Status</FormLabel>
                {isView ? (
                  <span className="text-[12px] font-semibold text-slate-800 block">{PROCESS_STATUS_LABELS[status] || status}</span>
                ) : (
                  <select value={status} onChange={(e) => setStatus(e.target.value)} disabled={saving} className={OK_INPUT}>
                    {PROCESS_STATUS_VALUES.map((s) => (
                      <option key={s} value={s}>
                        {PROCESS_STATUS_LABELS[s] || s}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          </DrawerSection>

          {(detail?.updated_at || detail?.created_at) && (
            <p className="px-1 text-[10px] text-slate-400">
              {detail.updated_at
                ? `Updated ${formatDateTime(detail.updated_at)}`
                : `Created ${formatDateTime(detail.created_at)}`}
            </p>
          )}
        </div>
      )}
    </Drawer>
  );
}
