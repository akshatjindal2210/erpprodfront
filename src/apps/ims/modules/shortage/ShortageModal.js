"use client";

import { useState, useEffect, useRef } from "react";
import { useSelector } from "react-redux";
import { Check, Loader2, ChevronDown, Shield, AlertCircle, MessageSquareQuote, XCircle } from "lucide-react";
import { toast } from "react-toastify";

import { shortageService, SHORTAGE_TYPES } from "@/apps/ims/lib/services/shortage";
import { masterService } from "@/apps/ims/lib/services/master";
import { isImsSuperAdmin } from "@/apps/ims/lib/utils/imsSpecialPermissions";
import { selectUser } from "@/platform/store/slices/authSlice";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import Drawer from "@/ui/primitives/Drawer";
import ModuleSopAcknowledgment from "@/ui/common/system/ModuleSopAcknowledgment";
import { ERR_INPUT, OK_INPUT, FormLabel } from "@/ui/common/Constants";
import { focusFirstError } from "@/platform/utils/form/formFocus";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import { formatDateTime } from "@/platform/utils/core/utilHelper";
import { SHORTAGE_STATUS, isShortageApprovalDone, latestShortageRemark, shortageStatusOf } from "@/apps/ims/modules/shortage/shortageStatus";

const FIELD_ORDER = ["itemdcode", "grpname", "type", "qty", "month", "remarks"];
const DISABLED_INPUT = "disabled:bg-slate-50 disabled:text-slate-600 disabled:cursor-not-allowed";

function todayYmd() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function todayYm() {
  return todayYmd().slice(0, 7);
}

/**
 * Calendar month YYYY-MM for <input type="month">.
 * DATE-only strings trusted; ISO datetimes use LOCAL calendar (IST-safe).
 */
function toMonthValue(value) {
  if (value == null || value === "") return todayYm();

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, "0");
    return `${y}-${m}`;
  }

  const raw = String(value).trim();
  if (/^\d{4}-\d{2}$/.test(raw)) return raw;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw.slice(0, 7);

  // ISO with time (e.g. 2026-09-30T18:30:00.000Z from TZ) → local calendar month
  if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      return `${y}-${m}`;
    }
  }

  const iso = raw.match(/^(\d{4})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}`;
  return todayYm();
}

/** Save payload: YYYY-MM or any → YYYY-MM-01 */
function monthToSaveDate(value) {
  const ym = toMonthValue(value);
  return `${ym}-01`;
}

const INITIAL_FORM = {
  itemdcode: "",
  itemcode: "",
  grpname: "",
  type: "",
  qty: 1,
  month: todayYm(),
  remarks: "",
  approved: false,
};

export default function ShortageModal({
  open,
  onClose,
  onSuccess,
  editData,
  mode = "add",
  groupName = null,
  permissionModule = "shortage",
  service = shortageService,
}) {
  const user = useSelector(selectUser);
  const canAccess = useCanAccess();
  const canApprove = canAccess(permissionModule, "authorize").allowed;
  const showMonthField = isImsSuperAdmin(user);
  const lockedGroup = String(groupName || "").trim();
  const itemFilters = lockedGroup ? { type: "fg", grpname: lockedGroup } : "fg";

  const isEdit = mode === "edit";
  const isApprove = mode === "approve";
  /** Cancel = IMS cancels a Pending / Approved / Rejected entry → status Cancelled. Same drawer; only Remarks editable. */
  const isReject = mode === "reject";
  /** Entry cancelled by Production: show its reason / who / when on top. */
  const isRejected = shortageStatusOf(editData) === SHORTAGE_STATUS.REJECTED;
  /** Row is IMS-approved right now (statuscode 1) — editing it sends it back to Pending. */
  const isApprovedRow = shortageStatusOf(editData) === SHORTAGE_STATUS.APPROVED;
  const limitedEdit = (isEdit && !showMonthField) || isReject;
  const sopPermissionType = isApprove || isReject ? "authorize" : isEdit ? "edit" : "add";
  const canEditAndApprove = isEdit && canApprove;
  const showApproval = canApprove && (mode === "add" || mode === "approve");

  const [loading, setLoading] = useState(false);
  const [activeSubmit, setActiveSubmit] = useState(null);
  const [form, setForm] = useState(() => ({ ...INITIAL_FORM, month: todayYm() }));
  const [groupOptions, setGroupOptions] = useState([]);
  const [errors, setErrors] = useState({});
  const typeOptions = showMonthField ? (form.type && !SHORTAGE_TYPES.includes(form.type) ? [...SHORTAGE_TYPES, form.type] : SHORTAGE_TYPES) : (form.type ? [form.type] : ["Additional"]);
  const savedGroup = String(form.grpname || "").trim();
  const groupChoices =
    savedGroup && !groupOptions.includes(savedGroup) ? [savedGroup, ...groupOptions] : groupOptions;
  const sopAckRef = useRef(null);
  const formRef = useRef(null);

  useEffect(() => {
    let timeoutId;
    if (open) {
      if (editData) {
        setForm({
          itemdcode: editData.itemdcode != null ? String(editData.itemdcode) : "",
          itemcode: editData.itemcode || editData.item_code || "",
          grpname: lockedGroup || editData.grpname || "",
          type: editData.type || "",
          qty: Number(editData.qty) > 0 ? Number(editData.qty) : 1,
          month: toMonthValue(editData.month || editData.shortage_month),
          remarks: latestShortageRemark(editData.remarks) || "",
          approved: isApprove ? isShortageApprovalDone(editData) : false,
        });
      } else {
        setForm({ ...INITIAL_FORM, month: todayYm(), type: showMonthField ? "" : "Additional", grpname: lockedGroup });
      }
      setErrors({});
    } else {
      timeoutId = setTimeout(() => {
        setForm({ ...INITIAL_FORM, month: todayYm(), type: showMonthField ? "" : "Additional", grpname: lockedGroup });
        setErrors({});
      }, 300);
    }
    return () => clearTimeout(timeoutId);
  }, [open, editData?.id, isEdit, isApprove, showMonthField, lockedGroup]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    masterService
      .getItemsViews({
        permission_module: permissionModule,
        permission_action: sopPermissionType,
        filters: itemFilters,
        page: 1,
        limit: 5000,
      })
      .then((res) => {
        if (!live) return;
        const names = [...new Set((res?.data ?? []).map((r) => String(r.grpname ?? "").trim()).filter(Boolean))].sort();
        setGroupOptions(lockedGroup ? [lockedGroup] : names);
      });
    return () => {
      live = false;
    };
  }, [open, sopPermissionType, permissionModule, lockedGroup]);

  const handleChange = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: "" }));
  };

  const validate = () => {
    const newErrors = {};
    if (!form.itemdcode) newErrors.itemdcode = "Please select an item";
    if (form.itemdcode && !String(form.grpname || "").trim()) newErrors.grpname = "Group is required";
    if (!form.type) newErrors.type = "Type is required";
    if (!Number.isFinite(Number(form.qty)) || Number(form.qty) < 1) {
      newErrors.qty = "Quantity must be at least 1";
    }
    if (showMonthField && !/^\d{4}-\d{2}$/.test(String(form.month || "").trim())) {
      newErrors.month = "Month is required";
    }
    return newErrors;
  };

  const handleSave = async (statusOverride = null, actionKey = "save") => {
    const newErrors = validate();
    if (Object.keys(newErrors).length) {
      setErrors(newErrors);
      toast.error("Please fix the highlighted fields before saving.");
      focusFirstError(newErrors, FIELD_ORDER, (key) =>
        formRef.current?.querySelector(`[data-field="${key}"]`)
      );
      return;
    }
    if (!sopAckRef.current?.assertAcknowledged()) return;

    if ((isEdit || isApprove) && !editData?.id) {
      toast.error("Record ID missing — close and open the row again.");
      return;
    }

    setActiveSubmit(actionKey);
    setLoading(true);
    try {
      let finalApproved = form.approved;
      if (statusOverride != null) {
        finalApproved = statusOverride;
      } else if (isEdit && isApprovedRow) {
        finalApproved = false;
      }

      const payload = {
        itemdcode: parseInt(String(form.itemdcode), 10),
        itemcode: form.itemcode ? String(form.itemcode).trim() : String(form.itemdcode),
        grpname: lockedGroup || String(form.grpname || "").trim(),
        type: form.type,
        qty: parseInt(String(form.qty), 10),
        // Always send calendar YYYY-MM-01 (month picker has no day/TZ)
        month: showMonthField || isEdit || isApprove ? monthToSaveDate(form.month) : monthToSaveDate(todayYm()),
        remarks: form.remarks ? String(form.remarks).trim() : null,
        approved: finalApproved,
      };

      if (isEdit || isApprove) {
        await service.update(editData.id, payload);
      } else {
        await service.create(payload);
      }

      toast.success("Successfully saved");
      onSuccess();
      onClose();
    } catch (err) {
      toast.error(err?.message || "Operation failed");
    } finally {
      setLoading(false);
      setActiveSubmit(null);
    }
  };

  /** IMS Cancel → entry Cancelled (statuscode 4, kept in DB; Approve brings it back). */
  const handleReject = async () => {
    if (!sopAckRef.current?.assertAcknowledged()) return;
    if (!editData?.id) return toast.error("Record ID missing — close and open the row again.");
    setActiveSubmit("reject");
    setLoading(true);
    try {
      const res = await service.reject(editData.id, { remarks: form.remarks ? String(form.remarks).trim() : "" });
      if (res?.success === false) throw new Error(res?.message);
      toast.success(res?.message || "Shortage cancelled.");
      onSuccess();
      onClose();
    } catch (err) {
      toast.error(err?.message || "Cancel failed");
    } finally {
      setLoading(false);
      setActiveSubmit(null);
    }
  };

  const footerContent = (
    <div className="flex flex-wrap sm:flex-nowrap items-center justify-end gap-2 sm:gap-3 w-full">
      <button type="button" onClick={onClose} disabled={loading} className="w-full sm:w-auto px-4 sm:px-5 py-2.5 text-sm font-bold text-slate-500 hover:text-slate-800 border border-slate-200 rounded-xl bg-white">
        {isReject ? "Close" : "Cancel"}
      </button>

      {isReject ? (
        <button
          type="button"
          onClick={() => void handleReject()}
          disabled={loading}
          title="Ctrl+S"
          className="w-full sm:w-auto sm:min-w-[140px] px-5 sm:px-6 py-2.5 text-sm font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-rose-100"
        >
          {loading ? <Loader2 size={18} className="animate-spin" /> : <XCircle size={18} />} Cancel
        </button>
      ) : isApprove ? (
        <>
          <button
            type="button"
            onClick={() => handleSave(false, "keep_pending")}
            disabled={loading}
            className="w-full sm:w-auto px-4 sm:px-5 py-2.5 text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-all"
          >
            {loading && activeSubmit === "keep_pending" ? (
              <span className="inline-flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Saving...</span>
            ) : "Keep Pending"}
          </button>
          <button
            type="button"
            onClick={() => handleSave(true, "approve")}
            disabled={loading}
            className="w-full sm:w-auto sm:min-w-[140px] px-5 sm:px-6 py-2.5 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-100"
          >
            {loading && activeSubmit === "approve" ? <Loader2 size={18} className="animate-spin" /> : <Shield size={18} />} Approve
          </button>
        </>
      ) : canEditAndApprove ? (
        <>
          <button
            type="button"
            onClick={() => handleSave(true, "approve")}
            disabled={loading}
            className="w-full sm:w-auto sm:min-w-[160px] px-5 sm:px-6 py-2.5 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-100"
          >
            {loading && activeSubmit === "approve" ? <Loader2 size={18} className="animate-spin" /> : <Shield size={18} />} Save & Approve
          </button>
          <button
            type="button"
            onClick={() => handleSave(null, "save")}
            disabled={loading}
            title="Ctrl+S"
            className="w-full sm:w-auto sm:min-w-[160px] px-5 sm:px-6 py-2.5 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-indigo-100"
          >
            {loading && activeSubmit === "save" ? (
              <><Loader2 size={18} className="animate-spin" /> Saving...</>
            ) : (
              <><Check size={18} /> Save</>
            )}
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => handleSave(null, "save")}
          disabled={loading}
          title="Ctrl+S"
          className="w-full sm:w-auto sm:min-w-[160px] px-5 sm:px-6 py-2.5 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-indigo-100"
        >
          {loading && activeSubmit === "save" ? (
            <><Loader2 size={18} className="animate-spin" /> Saving...</>
          ) : (
            <><Check size={18} /> Save</>
          )}
        </button>
      )}
    </div>
  );

  return (
    <Drawer
      isOpen={open}
      onClose={onClose}
      onSubmit={() => (isReject ? void handleReject() : handleSave(isApprove ? true : null, isApprove ? "approve" : "save"))}
      title={isReject ? "Cancel Shortage" : isApprove ? "Approve Shortage" : isEdit ? "Edit Shortage" : "New Shortage"}
      description={
        isReject
          ? "Cancel this entry. A cancelled entry is not counted in the shortage report."
          : isApprove
          ? "You can edit details here, then approve or keep pending."
          : canEditAndApprove
            ? "You can save changes or save with approval in one step."
          : "Record item shortage entries"
      }
      footer={footerContent}
      maxWidth="max-w-2xl"
    >
      <form ref={formRef} className="space-y-5" onSubmit={(e) => e.preventDefault()}>
        <ModuleSopAcknowledgment
          ref={sopAckRef}
          isOpen={open}
          moduleSlug={permissionModule}
          permissionType={sopPermissionType}
        />

        {isRejected ? (
          <div className="px-3 py-2.5 bg-rose-50 border border-rose-200 rounded-lg space-y-1">
            <p className="text-[11px] text-rose-800 font-bold uppercase">Rejected by Production</p>
            {/* Cancel mode shows the remark in its own field below — not twice */}
            {!isReject ? (
              <p className="text-[12px] text-rose-700 font-medium leading-normal whitespace-pre-line">
                {latestShortageRemark(editData?.remarks) || "No remark"}
              </p>
            ) : null}
            <p className="text-[10px] text-rose-500 font-medium">
              {[editData?.updated_by, editData?.updated_at ? formatDateTime(editData.updated_at) : null].filter(Boolean).join(" · ") || "—"}
            </p>
          </div>
        ) : null}

        {isApprove ? (
          <div className="flex items-start gap-2 px-3 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg">
            <p className="text-[11px] text-emerald-800 font-medium leading-normal">
              Fields are editable. Change anything needed, then click <span className="font-bold uppercase">Approve</span>.
            </p>
          </div>
        ) : null}

        {isEdit && isApprovedRow && (
          <div className="flex items-start gap-2 px-3 py-2.5 bg-amber-50 border border-amber-200 rounded-lg">
            <p className="text-[11px] text-amber-700 font-medium leading-normal">
              Editing this approved record will reset its status to <span className="font-bold uppercase">Pending</span>.
            </p>
          </div>
        )}

        <div data-field="itemdcode">
          {limitedEdit ? (
            <>
              <FormLabel required>Item</FormLabel>
              <input readOnly disabled value={form.itemcode || editData?.item_code || "—"} className={`w-full px-3 py-2.5 text-sm border rounded-lg ${OK_INPUT} ${DISABLED_INPUT}`} />
            </>
          ) : (
            <SearchableSelect
              label="Item"
              value={form.itemdcode}
              onChange={(id, item) => {
                const grpname = String(item?.grpname ?? "").trim();
                setForm((prev) => ({
                  ...prev,
                  itemdcode: id ?? "",
                  itemcode: item?.item_code ? String(item.item_code).trim() : prev.itemcode,
                  grpname: id ? (lockedGroup || grpname) : "",
                }));
                if (errors.itemdcode) setErrors((prev) => ({ ...prev, itemdcode: "" }));
                if (grpname && errors.grpname) setErrors((prev) => ({ ...prev, grpname: "" }));
              }}
              fetchService={(params) =>
                masterService.getItemsViews({
                  ...params,
                  permission_module: permissionModule,
                  permission_action: sopPermissionType,
                  filters: itemFilters,
                })
              }
              getByIdService={(id) =>
                masterService.getItemViewById(id, {
                  permission_module: permissionModule,
                  permission_action: sopPermissionType,
                })
              }
              dataKey="id"
              labelKey="item_code"
              subLabelKey="itemdesc"
              error={errors.itemdcode}
              required
              disabled={loading}
            />
          )}
        </div>

        <div data-field="grpname">
          <FormLabel required>Group</FormLabel>
          {limitedEdit ? (
            <input
              readOnly
              disabled
              value={form.grpname || editData?.grpname || "—"}
              className={`w-full px-3 py-2.5 text-sm border rounded-lg ${OK_INPUT} ${DISABLED_INPUT}`}
            />
          ) : (
            <div className="relative">
              <select
                value={lockedGroup || form.grpname}
                onChange={(e) => handleChange("grpname", e.target.value)}
                disabled={loading || !form.itemdcode || Boolean(lockedGroup)}
                className={`w-full appearance-none px-3 py-2.5 text-sm border rounded-lg pr-10 ${DISABLED_INPUT} ${errors.grpname ? ERR_INPUT : OK_INPUT}`}
              >
                {lockedGroup ? null : (
                  <option value="">{form.itemdcode ? "Select group..." : "Select item first"}</option>
                )}
                {groupChoices.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
              <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>
          )}
          {errors.grpname && <p className="text-xs text-rose-500 mt-1">{errors.grpname}</p>}
        </div>

        <div data-field="type">
          <FormLabel required>Type</FormLabel>
          <div className="relative">
            <select
              value={form.type}
              onChange={(e) => handleChange("type", e.target.value)}
              disabled={loading || limitedEdit}
              className={`w-full appearance-none px-3 py-2.5 text-sm border rounded-lg pr-10 ${DISABLED_INPUT} ${errors.type ? ERR_INPUT : OK_INPUT}`}
            >
              {showMonthField ? <option value="">Select type...</option> : null}
              {typeOptions.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>
          {errors.type && <p className="text-xs text-rose-500 mt-1">{errors.type}</p>}
        </div>

        <div className={showMonthField ? "grid grid-cols-1 sm:grid-cols-2 gap-4" : undefined}>
          {showMonthField ? (
            <div data-field="month">
              <FormLabel required>Month</FormLabel>
              <input
                type="month"
                value={toMonthValue(form.month)}
                onChange={(e) => handleChange("month", e.target.value)}
                disabled={loading || isReject}
                className={`w-full px-3 py-2.5 text-sm border rounded-lg ${errors.month ? ERR_INPUT : OK_INPUT}`}
              />
              {errors.month ? <p className="text-xs text-rose-500 mt-1">{errors.month}</p> : null}
            </div>
          ) : null}

          <div data-field="qty">
            <FormLabel required>Quantity</FormLabel>
            <input
              type="number"
              min={1}
              value={form.qty}
              onChange={(e) => handleChange("qty", e.target.value)}
              disabled={loading || isReject}
              className={`w-full px-3 py-2.5 text-sm border rounded-lg ${errors.qty ? ERR_INPUT : OK_INPUT}`}
            />
            {errors.qty && <p className="text-xs text-rose-500 mt-1">{errors.qty}</p>}
          </div>
        </div>

        <div data-field="remarks">
          <FormTextarea
            label="Remarks"
            labelIcon={<MessageSquareQuote size={12} className="text-indigo-500" />}
            className="[&_textarea]:!text-[11px] [&_textarea]:!min-h-[4.5rem] [&_textarea]:!py-2"
            value={form.remarks}
            onChange={(e) => handleChange("remarks", e.target.value)}
            placeholder="Optional — short note if needed..."
            disabled={loading}
            error={errors.remarks}
            rows={4}
          />
        </div>

        {/* Cancel of a Production-rejected entry: Production's remark — info only (Remarks above stays editable and is appended) */}
        {isReject && isRejected ? (
          <FormTextarea
            label="Reject Remark (Production)"
            labelIcon={<MessageSquareQuote size={12} className="text-rose-500" />}
            className="[&_textarea]:!text-[11px] [&_textarea]:!min-h-[4.5rem] [&_textarea]:!py-2"
            value={latestShortageRemark(editData?.remarks) || "—"}
            readOnly
            disabled
            rows={3}
          />
        ) : null}

        <div className="h-px bg-slate-100" />

        {isReject ? (
          <div className="p-3 rounded-xl border shadow-sm flex items-center gap-3 bg-rose-600 border-rose-700">
            <div className="p-2 rounded-lg bg-white/20 text-white">
              <XCircle size={16} />
            </div>
            <div>
              <p className="text-xs font-bold text-white">Cancel</p>
              <p className="text-[9px] uppercase font-bold tracking-tight text-white/80">Entry becomes Cancelled · shown in Item-wise as Cancelled</p>
            </div>
          </div>
        ) : showApproval ? (
          <div
            className={`p-3 rounded-xl border transition-all flex items-center justify-between ${
              form.approved || isApprove ? "bg-emerald-600 border-emerald-700 shadow-sm" : "bg-slate-50 border-slate-200"
            } ${limitedEdit ? "opacity-60 pointer-events-none" : ""}`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`p-2 rounded-lg ${
                  form.approved || isApprove ? "bg-white/20 text-white" : "bg-slate-200 text-slate-500"
                }`}
              >
                <Shield size={16} />
              </div>
              <div>
                <p className={`text-xs font-bold ${form.approved || isApprove ? "text-white" : "text-slate-700"}`}>
                  Approval Status
                </p>
                <p
                  className={`text-[9px] uppercase font-bold tracking-tight ${
                    form.approved || isApprove ? "text-emerald-100" : "text-slate-400"
                  }`}
                >
                  {isApprove
                    ? "Edit fields above, then Approve"
                    : form.approved
                      ? "Final & Locked"
                      : "Draft Mode"}
                </p>
              </div>
            </div>
            {!isApprove ? (
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.approved}
                  onChange={(e) => handleChange("approved", e.target.checked)}
                  disabled={limitedEdit}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-400" />
              </label>
            ) : null}
          </div>
        ) : (
          <div className="p-3 bg-slate-50 rounded-lg border border-dashed border-slate-200 flex items-center gap-2">
            <AlertCircle size={16} className="text-slate-400" />
            <p className="text-[10px] text-slate-500 italic">
              This entry will require authorization before becoming active.
            </p>
          </div>
        )}
      </form>
    </Drawer>
  );
}
