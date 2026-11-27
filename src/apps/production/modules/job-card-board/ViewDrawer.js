"use client";

/** View one prod_plan line on Board (read-only). Operator mapping = Card Calendar only. */

import { useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { ChevronDown, Loader2 } from "lucide-react";
import { toast } from "react-toastify";

import Drawer from "@/ui/primitives/Drawer";
import { planService } from "@/apps/production/lib/services/plan";
import { resolvePlanLineDocno, toDateKey, formatMinHours, formatDoneHoursLabel, doneHoursFromCard } from "@/apps/production/modules/job-card-board/board";
import { DrawerSection, DrawerDetailField } from "@/apps/production/modules/shortage/primeItem";
import RmStoreDrawerFooter from "@/apps/rmstore/lib/helpers/RmStoreDrawerFooter";
import { IMS_TABLE_CELL_TEXT } from "@/ui/common/list/listPageShellClasses";
import { PROCESS_STATUS_LABELS, PROCESS_STATUS_BADGE } from "@/apps/production/lib/constants/processStatus";
import { formatDocDate } from "@/platform/utils/core/utilHelper";
import { selectRole, selectUser } from "@/platform/store/slices/authSlice";
import { isProductionSuperAdmin } from "@/apps/production/lib/utils/productionSpecialPermissions";

/** Same DD/MM/YYYY as board / calendar. */
const day = (v) => formatDocDate(v) || "—";

function hoursFromMin(m) {
  return formatMinHours(m) || "—";
}

function totalHrsFromMin(setup, run) {
  const a = setup != null && setup !== "" ? Number(setup) : NaN;
  const b = run != null && run !== "" ? Number(run) : NaN;
  if (!Number.isFinite(a) && !Number.isFinite(b)) return "—";
  return hoursFromMin((Number.isFinite(a) ? a : 0) + (Number.isFinite(b) ? b : 0));
}

/** Date + time, date part same format as other schedule fields. */
function when(v) {
  if (!v) return "—";
  const date = formatDocDate(v);
  if (!date) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return date;
  return `${date} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function qtyLabel(d) {
  const line = Number(d?.line_qty ?? d?.qty) || 0;
  const total = Number(d?.plan_qty ?? d?.qty) || 0;
  if (d?.multi_jc_split && total > line) return `${line.toLocaleString()} / ${total.toLocaleString()}`;
  return line.toLocaleString();
}

export default function JobCardViewDrawer({ card, mpRange = null, onClose }) {
  const user = useSelector(selectUser);
  const role = useSelector(selectRole);
  const showFormula = isProductionSuperAdmin(user, role);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState(null);
  /** Formula collapsed by default — expand only when needed. */
  const [formulaOpen, setFormulaOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const docno = resolvePlanLineDocno(card);
    if (!docno) {
      toast.error("Plan line not found.");
      onCloseRef.current?.();
      return undefined;
    }
    setFormulaOpen(false);
    (async () => {
      setLoading(true);
      try {
        const res = await planService.getById(docno);
        if (!cancelled) setDetail(res?.data || null);
      } catch (err) {
        if (!cancelled) {
          toast.error(err?.message || "Failed to load plan line.");
          onCloseRef.current?.();
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [card?.id, card?.planLineDocno]);

  const statusKey = String(detail?.status || card?.status || "pending").toLowerCase();
  const title = detail?.pjobcardno || card?.job_card_no || "Plan Line";
  const mpStart = toDateKey(mpRange?.start);
  const mpEnd = toDateKey(mpRange?.end);
  const prime = detail?.prime_item_code || card?.prime_item_code;

  return (
    <Drawer
      isOpen
      onClose={onClose}
      onSubmit={onClose}
      title={`View ${title}`}
      description={prime ? `Prime · ${prime}` : undefined}
      maxWidth="max-w-xl"
      footer={<RmStoreDrawerFooter onClose={onClose} readOnly />}
    >
      {loading || !detail ? (
        <div className="flex items-center justify-center gap-2 py-12 text-[11px] text-slate-500">
          <Loader2 size={14} className="animate-spin" /> Loading…
        </div>
      ) : (
        <div className="space-y-3 pb-2">
          <DrawerSection title="Plan Line" bar="bg-indigo-500">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3">
              <DrawerDetailField
                label="Job Card No"
                value={<span className="font-mono font-bold text-indigo-700">{detail.pjobcardno || "—"}</span>}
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
                label="Consume Hours"
                value={
                  <span className="tabular-nums font-semibold text-emerald-700">
                    {(() => {
                      if (!(doneHoursFromCard(detail) > 0.005)) return "—";
                      return formatDoneHoursLabel(detail) || "—";
                    })()}
                  </span>
                }
              />
              {detail.est_error ? (
                <DrawerDetailField label="Est. Note" value={<span className="text-amber-700 text-xs">{detail.est_error}</span>} />
              ) : null}
            </div>
          </DrawerSection>

          <DrawerSection title="Schedule" bar="bg-slate-400">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3">
              <DrawerDetailField label="System Start" value={<span className="tabular-nums text-slate-900">{day(detail.sys_start)}</span>} />
              <DrawerDetailField label="System End" value={<span className="tabular-nums text-slate-900">{day(detail.sys_end)}</span>} />
              <DrawerDetailField
                label="Manpower Start"
                value={<span className="tabular-nums font-semibold text-orange-500">{mpStart ? day(mpStart) : "—"}</span>}
              />
              <DrawerDetailField
                label="Manpower End"
                value={<span className="tabular-nums font-semibold text-orange-500">{mpEnd ? day(mpEnd) : "—"}</span>}
              />
              <DrawerDetailField label="Actual Start" value={<span className={`${IMS_TABLE_CELL_TEXT} tabular-nums text-emerald-600`}>{when(detail.act_start)}</span>} />
              <DrawerDetailField label="Actual End" value={<span className={`${IMS_TABLE_CELL_TEXT} tabular-nums text-emerald-600`}>{when(detail.act_end)}</span>} />
              <div className="grid grid-cols-3 gap-3 sm:col-span-2">
                <DrawerDetailField label="Setup" value={<span className="tabular-nums">{hoursFromMin(detail.setup_min)}</span>} />
                <DrawerDetailField label="Run" value={<span className="tabular-nums">{hoursFromMin(detail.run_min)}</span>} />
                <DrawerDetailField
                  label="Total"
                  value={<span className="tabular-nums font-semibold text-slate-900">{totalHrsFromMin(detail.setup_min, detail.run_min)}</span>}
                />
              </div>
            </div>
          </DrawerSection>

          {showFormula && detail.est_formula?.lines?.length ? (
            <div className="min-w-0 max-w-full overflow-x-auto rounded-sm border border-slate-200 bg-white shadow-sm">
              <button
                type="button"
                className="flex w-full items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-left hover:bg-slate-100"
                onClick={() => setFormulaOpen((v) => !v)}
                aria-expanded={formulaOpen}
              >
                <div className="h-3.5 w-1 shrink-0 rounded-full bg-violet-500" />
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-700">Formula</span>
                <span className="ml-auto text-[9px] font-semibold uppercase text-slate-400">
                  {formulaOpen ? "Hide" : "Show"}
                </span>
                <ChevronDown
                  size={14}
                  className={`shrink-0 text-slate-500 transition-transform ${formulaOpen ? "rotate-180" : ""}`}
                />
              </button>
              {formulaOpen ? (
                <ul className="divide-y divide-slate-100 p-2">
                  {detail.est_formula.lines.map((row) => (
                    <li key={row.key || row.label} className="flex items-start justify-between gap-3 px-2 py-1.5">
                      <span className="shrink-0 pt-0.5 text-[10px] font-black uppercase text-slate-500">{row.label}</span>
                      <span className="min-w-0 flex-1 whitespace-normal break-words text-right text-[11px] font-semibold tabular-nums leading-snug text-slate-900">
                        {row.value}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </Drawer>
  );
}
