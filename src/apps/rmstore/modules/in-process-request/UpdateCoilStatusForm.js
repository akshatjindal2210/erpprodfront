"use client";

import { PackagePlus, RefreshCcwDot } from "lucide-react";

import { coilUidDisplayLabel } from "@/apps/rmstore/lib/helpers/qrScan";
import { formatPjobcardnoDisplay } from "@/apps/rmstore/modules/coil/coilTableVisuals";
import { MasterDetailSection } from "@/apps/ims/modules/master/MasterDetailLayout";
import { FORM_ERROR_CLASS, FORM_HINT_CLASS, FORM_LABEL_CLASS, OK_INPUT } from "@/ui/common/Constants";
import { MODAL_LABEL } from "@/ui/common/list/listPageShellClasses";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";

/** Update Coil Status — IMS drawer layout (master detail + mode picker cards). */
export default function UpdateCoilStatusForm({
  coil = null,
  consumeMode = "full",
  onConsumeModeChange,
  consumedQty = "",
  onConsumedQtyChange,
  reassignEnabled = false,
  onReassignToggle,
  reassignJobCardNo = "",
  onReassignJobCardChange,
  fetchJobCards,
  getJobCardById,
  reassignRowRmColor = null,
  errors = {},
  readOnly = false,
}) {
  if (!coil) return null;

  const totalQty = Number(coil.original_qty ?? coil.qty) || 0;
  const partialMode = consumeMode === "leftover" || reassignEnabled;
  const returnActive = consumeMode === "leftover" && !reassignEnabled;
  const inputNum = partialMode ? Number(consumedQty) : NaN;
  const remaining = returnActive
    ? Number.isFinite(inputNum)
      ? Math.max(0, Math.min(totalQty, inputNum))
      : 0
    : partialMode && Number.isFinite(inputNum)
      ? Math.max(0, totalQty - inputNum)
      : 0;
  const used = returnActive
    ? Math.max(0, totalQty - remaining)
    : partialMode && Number.isFinite(inputNum)
      ? inputNum
      : totalQty;
  const validUsed = Number.isFinite(used) ? used : NaN;
  const showQtySection = partialMode && !readOnly;
  const jc = formatPjobcardnoDisplay(
    coil.current_assignment_pjobcardno || coil.source_pjobcardno || coil.pjobcardno
  );
  const mac =
    coil.current_assignment_macname || coil.pending_jc_macname || coil.macname || "—";
  const val = (v) => (v != null && String(v).trim() !== "" ? String(v).trim() : "—");

  return (
    <div className="space-y-3">
      {/* Compact coil info box */}
      <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 px-2.5 py-2">
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
          {[
            ["Coil", coilUidDisplayLabel(coil.coil_no_uid)],
            ["MRN UID", val(coil.mrn_uid)],
            ["RM item", val(coil.item_code)],
            ["RM desc", val(coil.item_desc)],
            ["FG item", val(coil.fg_item_code)],
            ["FG desc", val(coil.fg_item_desc)],
            ["Job card", jc],
            ["Qty", totalQty.toLocaleString()],
            ["Machine", val(mac)],
          ].map(([label, value]) => (
            <div key={label} className="flex items-baseline gap-2 min-w-0">
              <dt className="w-16 shrink-0 text-[8px] font-bold uppercase tracking-wide text-slate-500">{label}</dt>
              <dd className="min-w-0 truncate text-[10px] font-bold text-slate-900" title={String(value)}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      {!readOnly ? (
        <div className="space-y-2">
          <p className={MODAL_LABEL}>Consumption</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onConsumeModeChange?.("full")}
              className={`p-3 rounded-xl border-2 text-left transition-all active:scale-[0.98] ${
                consumeMode === "full" && !reassignEnabled
                  ? "border-emerald-400 bg-emerald-50/80"
                  : "border-slate-200 bg-white hover:border-emerald-200"
              }`}
            >
              <span className="text-xs font-black uppercase text-emerald-900">Full Consume</span>
              <p className="text-xs text-slate-600 mt-1 leading-snug">
                Entire coil qty ({totalQty.toLocaleString()}) is used at the machine.
              </p>
            </button>
            <button
              type="button"
              onClick={() => onConsumeModeChange?.("leftover")}
              className={`p-3 rounded-xl border-2 text-left transition-all active:scale-[0.98] ${
                returnActive
                  ? "border-indigo-400 bg-indigo-50/80"
                  : "border-slate-200 bg-white hover:border-indigo-200"
              }`}
            >
              <span className="text-xs font-black uppercase text-indigo-900">Return</span>
              <p className="text-xs text-slate-600 mt-1 leading-snug">
                Enter return qty — that qty goes to Store In for receive.
              </p>
            </button>
            <button
              type="button"
              onClick={() => onReassignToggle?.(true)}
              className={`p-3 rounded-xl border-2 text-left transition-all active:scale-[0.98] ${
                reassignEnabled
                  ? "border-violet-400 bg-violet-50/80"
                  : "border-slate-200 bg-white hover:border-violet-200"
              }`}
            >
              <span className="text-xs font-black uppercase text-violet-900 inline-flex items-center gap-1.5">
                <RefreshCcwDot size={14} />
                Reassign
              </span>
              <p className="text-xs text-slate-600 mt-1 leading-snug">
                Enter consumed qty, pick job card — balance stays on shop floor.
              </p>
            </button>
          </div>
        </div>
      ) : null}

      {showQtySection ? (
        <div className="space-y-1.5">
          <label className={FORM_LABEL_CLASS}>
            {returnActive ? "Return qty" : "Consumed qty"}
          </label>
          <input
            type="number"
            min={0}
            max={totalQty}
            step="any"
            inputMode="decimal"
            value={consumedQty}
            onChange={(e) => onConsumedQtyChange?.(e.target.value)}
            placeholder={String(totalQty)}
            className={`${OK_INPUT} h-10 text-sm tabular-nums`}
          />
          {returnActive && consumedQty !== "" && consumedQty !== "." && remaining > 0 ? (
            <p className={`${FORM_HINT_CLASS} flex items-center gap-1.5 text-teal-800`}>
              <PackagePlus size={12} className="shrink-0" />
              {remaining.toLocaleString()} will go to Store In on submit
              {used > 0 ? ` · ${used.toLocaleString()} consumed` : ""}
            </p>
          ) : null}
          {reassignEnabled &&
          Number.isFinite(validUsed) &&
          validUsed >= 0 &&
          validUsed <= totalQty &&
          remaining > 0 ? (
            <p className={`${FORM_HINT_CLASS} flex items-center gap-1.5 text-teal-800`}>
              <PackagePlus size={12} className="shrink-0" />
              {remaining.toLocaleString()} will reassign
              {reassignJobCardNo ? ` to job card ${reassignJobCardNo}` : ""} on submit
            </p>
          ) : null}
          {errors.qty ? <p className={FORM_ERROR_CLASS}>{errors.qty}</p> : null}
        </div>
      ) : partialMode && readOnly ? (
        <MasterDetailSection label="Qty split" tone="white">
          <p className="normal-case text-xs text-slate-600">
            Consumed {Number(validUsed || 0).toLocaleString()} of {totalQty.toLocaleString()}
            {remaining > 0 && returnActive ? ` · ${remaining.toLocaleString()} → Store In` : null}
            {remaining > 0 && reassignEnabled
              ? ` · ${remaining.toLocaleString()} → Reassign${reassignJobCardNo ? ` (${reassignJobCardNo})` : ""}`
              : null}
          </p>
        </MasterDetailSection>
      ) : null}

      {reassignEnabled && !readOnly ? (
        <SearchableSelect
          label="Job card"
          value={reassignJobCardNo}
          onChange={(id, raw) => onReassignJobCardChange?.(id, raw)}
          fetchService={fetchJobCards}
          getByIdService={getJobCardById}
          dataKey="id"
          labelKey="label"
          selectedLabelKey="label"
          subLabelKey="sub"
          placeholder="Select job card…"
          required
          disabled={readOnly}
          preserveApiOrder
          getOptionStyle={
            reassignRowRmColor
              ? (item) =>
                  Number(item.is_primary) === 1 || item._isPrimaryProd
                    ? {
                        backgroundColor: reassignRowRmColor.soft,
                        borderLeft: `3px solid ${reassignRowRmColor.accent}`,
                      }
                    : undefined
              : undefined
          }
          getOptionClassName={
            reassignRowRmColor
              ? (item) =>
                  Number(item.is_primary) === 1 || item._isPrimaryProd ? "font-semibold" : ""
              : undefined
          }
        />
      ) : null}
      {reassignEnabled && errors.reassignJobCard ? (
        <p className={FORM_ERROR_CLASS}>{errors.reassignJobCard}</p>
      ) : null}
      {reassignEnabled && errors.reassignMachine ? (
        <p className={FORM_ERROR_CLASS}>{errors.reassignMachine}</p>
      ) : null}
    </div>
  );
}