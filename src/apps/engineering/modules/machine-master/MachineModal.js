"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Check, AlertCircle, Loader2, Shield, X, FileText, Upload, MessageSquareQuote } from "lucide-react";
import { toast } from "react-toastify";

import { machineMasterService } from "@/apps/engineering/lib/services/machineMaster";
import { processMasterService } from "@/apps/engineering/lib/services/processMaster";
import { attributeService } from "@/apps/settings/lib/services/attributeService";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import Drawer from "@/ui/primitives/Drawer";
import ModuleSopAcknowledgment from "@/ui/common/system/ModuleSopAcknowledgment";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import { ERR_INPUT, OK_INPUT, FormLabel } from "@/ui/common/Constants";
import { focusFirstError } from "@/platform/utils/form/formFocus";
import FilePreviewLink from "@/ui/common/system/FilePreviewLink";
import { helperPerms } from "@/apps/engineering/lib/helpers/helperPerms";
import { ENG_MODULES } from "@/apps/engineering/lib/config/modules";
import { uploadAccept, uploadUrl } from "@/lib/documents";
import { IMS_DRAWER_FOOTER_WRAP, IMS_DRAWER_BTN_CANCEL, IMS_DRAWER_BTN_PRIMARY, IMS_DRAWER_BTN_APPROVE, IMS_DRAWER_BTN_KEEP_PENDING } from "@/apps/ims/lib/helpers/masterListUi";

const ATTACH_ACCEPT = uploadAccept("eng_machine_master");

const IMS_APPROVAL_TOGGLE =
  "w-10 h-5.5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4.5 after:w-4.5 after:transition-all peer-checked:bg-emerald-400";

function ImsRoundToggle({ checked, onChange, disabled = false, ariaLabel }) {
  return (
    <label className={`relative inline-flex items-center shrink-0 ${disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}>
      <input
        type="checkbox"
        checked={!!checked}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.checked)}
        className="sr-only peer"
      />
      <div className={IMS_APPROVAL_TOGGLE} />
    </label>
  );
}

const FIELD_ORDER = ["macname", "macno", "macproccode", "cavity", "maccycletime_value", "setup_time_value"];
const FIELD_INPUT_CLASS = "min-h-9 h-9 sm:h-[38px] text-sm sm:text-[11px] rounded-lg border-slate-200 text-slate-900 placeholder:text-slate-500 placeholder:opacity-100";

const INITIAL_FORM = {
  macname: "",
  macno: "",
  macproccode: null,
  cavity: "",
  maccycletime_value: 60,
  maccycletime_unit: "sec",
  setup_time_value: 0,
  setup_time_unit: "sec",
  day_min: "",
  plan_pct: 80,
  prod_pct: 80,
  make: "",
  model: "",
  remark: "",
  industry_4_0: "",
  attributeIds: [],
  is_active: true,
  approved: false,
};

function mapMachineAttributeIds(row) {
  return (Array.isArray(row?.attributes) ? row.attributes : [])
    .map((a) => Number(a?.id))
    .filter((id) => Number.isFinite(id) && id > 0);
}

/** Time fields: stored in seconds (DB), edited as value + unit (sec / min / hour). field → default seconds */
const TIME_FIELDS = { maccycletime: 60, setup_time: 0 };

/** Seconds → `{ <field>_value, <field>_unit }` in the biggest whole unit. */
function secondsToDisplay(seconds, field) {
  let s = Number(seconds);
  if (seconds == null || !Number.isFinite(s) || s < 0) s = TIME_FIELDS[field];
  const [value, unit] = s >= 3600 && s % 3600 === 0 ? [s / 3600, "hour"] : s >= 60 && s % 60 === 0 ? [s / 60, "min"] : [s, "sec"];
  return { [`${field}_value`]: value, [`${field}_unit`]: unit };
}

/** All time fields of a machine row → form values. */
const timeFormValues = (row) => Object.assign({}, ...Object.keys(TIME_FIELDS).map((f) => secondsToDisplay(row?.[f], f)));

function formFromRow(row, { keepApproved = false, clearMacno = false } = {}) {
  return {
    ...INITIAL_FORM,
    macname: row.macname || "",
    macno: clearMacno ? "" : row.macno || "",
    macproccode: row.macproccode || null,
    cavity: row.cavity ?? "",
    ...timeFormValues(row),
    day_min: row.day_min != null && Number(row.day_min) > 0 ? Number(row.day_min) : "",
    plan_pct: row.plan_pct ?? 80,
    prod_pct: row.prod_pct ?? 80,
    make: row.make || "",
    model: row.model || "",
    remark: row.remark || "",
    industry_4_0: row.industry_4_0 || "",
    attributeIds: mapMachineAttributeIds(row),
    is_active: row.is_active !== false,
    approved: keepApproved ? !!row.approved : false,
  };
}

/** Number + unit (Sec / Min / Hour) input. */
function TimeInput({ field, form, errors, onChange, placeholder, disabled = false }) {
  const valueKey = `${field}_value`;
  const unitKey = `${field}_unit`;
  return (
    <>
      <div
        className={`flex items-stretch overflow-hidden rounded-lg border ${disabled ? "bg-slate-50" : "bg-white"} ${
          errors[valueKey] ? "border-rose-300" : "border-slate-200 focus-within:border-indigo-400 focus-within:ring-2 focus-within:ring-indigo-50/80"
        }`}
      >
        <input
          data-field={valueKey}
          type="number"
          min={0}
          value={form[valueKey]}
          onChange={(e) => onChange(valueKey, e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          className="min-h-9 h-9 sm:h-[38px] flex-1 min-w-0 border-0 px-3 text-sm sm:text-[11px] text-slate-900 outline-none bg-transparent disabled:cursor-default"
        />
        <select
          value={form[unitKey]}
          onChange={(e) => onChange(unitKey, e.target.value)}
          disabled={disabled}
          className="w-[84px] shrink-0 border-0 border-l border-slate-200 bg-slate-50 px-2 text-[11px] font-bold text-slate-700 outline-none cursor-pointer disabled:cursor-default"
        >
          <option value="sec">Sec</option>
          <option value="min">Min</option>
          <option value="hour">Hour</option>
        </select>
      </div>
      {errors[valueKey] && <p className="text-[9px] text-rose-500 font-bold flex items-center gap-1"><AlertCircle size={10} />{errors[valueKey]}</p>}
    </>
  );
}

function drawerTitle(mode) {
  if (mode === "view") return "View Machine";
  if (mode === "approve") return "Approve Machine";
  if (mode === "edit") return "Edit Machine";
  return "New Machine";
}

export default function MachineModal({ open, onClose, onSuccess, editData, mode = "add" }) {
  const canAccess = useCanAccess();
  const MODULE = ENG_MODULES.MACHINE_MASTER;
  const canApprove = canAccess(MODULE, "authorize").allowed;

  const isEdit = mode === "edit";
  const isView = mode === "view";
  const isApprove = mode === "approve";
  const sopPermissionType = isApprove ? "authorize" : isEdit ? "edit" : isView ? "view" : "add";
  const showApproval = canApprove && mode === "add";
  const viewCls = isView ? "bg-slate-50 cursor-default" : "";

  const [loading, setLoading] = useState(false);
  const [activeSubmit, setActiveSubmit] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [errors, setErrors] = useState({});
  const [existingAttachments, setExistingAttachments] = useState([]);
  const [removeAttachmentIds, setRemoveAttachmentIds] = useState([]);
  const [newFiles, setNewFiles] = useState([]);
  const [newFileRemarks, setNewFileRemarks] = useState([]);
  const [newFileUrls, setNewFileUrls] = useState([]);
  const sopAckRef = useRef(null);
  const formRef = useRef(null);

  useEffect(() => {
    const urls = newFiles.map((f) => URL.createObjectURL(f));
    setNewFileUrls(urls);
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [newFiles]);

  useEffect(() => {
    let timeoutId;
    let cancelled = false;

    async function load() {
      if (!open) {
        timeoutId = setTimeout(() => {
          setForm(INITIAL_FORM);
          setErrors({});
          setExistingAttachments([]);
          setRemoveAttachmentIds([]);
          setNewFiles([]);
          setNewFileRemarks([]);
        }, 300);
        return;
      }

      if (editData?.maccode && (isEdit || isView || isApprove)) {
        const keepApproved = isView || isApprove;
        try {
          const res = await machineMasterService.getById(editData.maccode);
          const row = res?.data || editData;
          if (cancelled) return;
          setForm(formFromRow(row, { keepApproved }));
          setExistingAttachments(Array.isArray(row.attachments) ? row.attachments : []);
        } catch {
          if (cancelled) return;
          setForm(formFromRow(editData, { keepApproved }));
          setExistingAttachments(Array.isArray(editData.attachments) ? editData.attachments : []);
        }
      } else if (editData && mode === "add") {
        setForm(formFromRow(editData, { clearMacno: true }));
        setExistingAttachments([]);
      } else {
        setForm(INITIAL_FORM);
        setExistingAttachments([]);
      }
      setRemoveAttachmentIds([]);
      setNewFiles([]);
      setNewFileRemarks([]);
      setErrors({});
    }

    load();
    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
  }, [open, editData?.maccode, isApprove, isView, mode]);

  const handleChange = (k, value) => {
    if (isView) return;
    const next = k === "macname" || k === "macno" ? String(value ?? "").toUpperCase() : value;
    setForm((prev) => ({ ...prev, [k]: next }));
    if (errors[k]) setErrors((prev) => ({ ...prev, [k]: "" }));
  };

  const attrCacheRef = useRef(new Map());

  const fetchAttributes = useCallback(
    (params) =>
      attributeService
        .getViews({ ...params, ...helperPerms(MODULE, sopPermissionType) })
        .then((res) => {
          const body = res?.data ?? res;
          const list = Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : [];
          for (const a of list) {
            if (a?.id != null) attrCacheRef.current.set(Number(a.id), { id: a.id, name: a.name });
          }
          return { data: list };
        }),
    [sopPermissionType]
  );

  /** Resolve via helper cache (machine page perms) — not users-gated getById. */
  const getAttributeById = useCallback(
    async (id) => {
      const n = Number(id);
      if (attrCacheRef.current.has(n)) return attrCacheRef.current.get(n);
      await fetchAttributes({});
      return attrCacheRef.current.get(n) || null;
    },
    [fetchAttributes]
  );

  const validate = () => {
    const e = {};
    if (!form.macname?.trim()) e.macname = "Name is required";
    if (!form.macno?.trim()) e.macno = "Number is required";
    if (!form.macproccode) e.macproccode = "Process is required";
    if (form.maccycletime_value === "" || Number(form.maccycletime_value) < 0) e.maccycletime_value = "Enter valid duration";
    if (form.setup_time_value !== "" && Number(form.setup_time_value) < 0) e.setup_time_value = "Enter valid setup time";
    if (form.day_min !== "" && form.day_min != null) {
      const day = Number(form.day_min);
      if (!Number.isFinite(day) || day <= 0 || day > 1440) e.day_min = "1–1440 or blank";
    }
    const plan = form.plan_pct === "" ? 80 : Number(form.plan_pct);
    const prod = form.prod_pct === "" ? 80 : Number(form.prod_pct);
    if (!Number.isFinite(plan) || plan < 0 || plan > 100) e.plan_pct = "0–100";
    if (!Number.isFinite(prod) || prod < 0 || prod > 100) e.prod_pct = "0–100";
    return e;
  };

  const handleSave = async (statusOverride = null, actionKey = "save") => {
    if (isView) return;
    const e = validate();
    if (Object.keys(e).length) {
      setErrors(e);
      toast.error("Please fix the highlighted fields before saving.");
      focusFirstError(e, FIELD_ORDER, (key) => formRef.current?.querySelector(`[data-field="${key}"]`));
      return;
    }
    if (!sopAckRef.current?.assertAcknowledged()) return;
    setActiveSubmit(actionKey);
    setLoading(true);

    try {
      let finalApproved = form.approved;
      if (statusOverride !== null) finalApproved = statusOverride;
      else if (isEdit && editData?.approved) finalApproved = false;

      const fd = new FormData();
      fd.append("macname", form.macname.trim().toUpperCase());
      fd.append("macno", form.macno.trim().toUpperCase());
      fd.append("macproccode", String(form.macproccode));
      if (form.cavity !== "" && form.cavity != null) fd.append("cavity", String(form.cavity));
      fd.append("maccycletime_value", String(form.maccycletime_value));
      fd.append("maccycletime_unit", form.maccycletime_unit);
      fd.append("setup_time_value", String(form.setup_time_value === "" ? 0 : form.setup_time_value));
      fd.append("setup_time_unit", form.setup_time_unit);
      fd.append("day_min", form.day_min === "" || form.day_min == null ? "" : String(form.day_min));
      fd.append("plan_pct", String(form.plan_pct === "" || form.plan_pct == null ? 80 : form.plan_pct));
      fd.append("prod_pct", String(form.prod_pct === "" || form.prod_pct == null ? 80 : form.prod_pct));
      if (form.make) fd.append("make", form.make);
      if (form.model) fd.append("model", form.model);
      if (form.remark) fd.append("remark", form.remark);
      fd.append("industry_4_0", String(form.industry_4_0 || "").trim());
      fd.append(
        "attributes",
        JSON.stringify((form.attributeIds || []).map((id) => ({ id: Number(id) })).filter((a) => a.id > 0))
      );
      fd.append("is_active", String(form.is_active !== false));
      fd.append("approved", String(!!finalApproved));
      if (removeAttachmentIds.length) {
        fd.append("remove_attachment_ids", JSON.stringify(removeAttachmentIds));
      }
      newFiles.forEach((file) => fd.append("attachments", file));
      const isUpdate = isEdit || isApprove;
      const response = isUpdate
        ? await machineMasterService.update(editData.maccode, fd)
        : await machineMasterService.create(fd);

      toast.success(response?.message || "Successfully saved");
      onSuccess();
      onClose();
    } catch (err) {
      toast.error(err?.message || "Operation failed");
    } finally {
      setLoading(false);
      setActiveSubmit(null);
    }
  };

  const visibleExisting = existingAttachments.filter((a) => !removeAttachmentIds.includes(a.id));

  const footer = (
    <div className={`${IMS_DRAWER_FOOTER_WRAP} flex-wrap sm:flex-nowrap gap-2 sm:gap-3`}>
      <button type="button" onClick={onClose} disabled={loading} className={IMS_DRAWER_BTN_CANCEL}>
        {isView ? "Close" : "Cancel"}
      </button>
      {isView ? null : isApprove ? (
        <>
          <button type="button" onClick={() => handleSave(false, "keep_pending")} disabled={loading} className={IMS_DRAWER_BTN_KEEP_PENDING}>
            {loading && activeSubmit === "keep_pending" ? <span className="inline-flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Saving...</span> : "Keep Pending"}
          </button>
          <button type="button" onClick={() => handleSave(true, "approve")} disabled={loading} className={IMS_DRAWER_BTN_APPROVE}>
            {loading && activeSubmit === "approve" ? <Loader2 size={18} className="animate-spin" /> : <Shield size={18} />} Approve
          </button>
        </>
      ) : (
        <>
          {isEdit && canApprove ? (
            <button type="button" onClick={() => handleSave(true, "approve")} disabled={loading} className={IMS_DRAWER_BTN_APPROVE}>
              {loading && activeSubmit === "approve" ? <Loader2 size={18} className="animate-spin" /> : <Shield size={18} />} Save & Approve
            </button>
          ) : null}
          <button type="button" onClick={() => handleSave(null, "save")} disabled={loading} title="Ctrl+S" className={IMS_DRAWER_BTN_PRIMARY}>
            {loading && activeSubmit === "save" ? <><Loader2 size={18} className="animate-spin" /> Saving...</> : <><Check size={18} /> Save</>}
          </button>
        </>
      )}
    </div>
  );

  return (
    <Drawer
      isOpen={open}
      onClose={onClose}
      onSubmit={isView ? undefined : () => handleSave(isApprove ? true : null, isApprove ? "approve" : "save")}
      title={drawerTitle(mode)}
      description="Engineering machine master"
      footer={footer}
      maxWidth="max-w-3xl"
    >
      <div ref={formRef} className="space-y-4 pb-4">
        {isEdit && editData?.approved && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200">
            <AlertCircle size={16} className="text-amber-500 mt-0.5 shrink-0" />
            <p className="text-[11px] text-amber-700 font-medium">
              Editing this authorized machine will reset status to <span className="font-bold uppercase">Pending</span>.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1">
            <FormLabel required={!isView}>Name</FormLabel>
            <input data-field="macname" value={form.macname} onChange={(e) => handleChange("macname", e.target.value)} disabled={isView} className={`${errors.macname ? ERR_INPUT : OK_INPUT} ${FIELD_INPUT_CLASS} ${viewCls}`} />
            {errors.macname && <p className="text-[9px] text-rose-500 font-bold flex items-center gap-1"><AlertCircle size={10} />{errors.macname}</p>}
          </div>
          <div className="space-y-1">
            <FormLabel required={!isView}>Number</FormLabel>
            <input data-field="macno" value={form.macno} onChange={(e) => handleChange("macno", e.target.value)} disabled={isView} className={`${errors.macno ? ERR_INPUT : OK_INPUT} ${FIELD_INPUT_CLASS} ${viewCls}`} />
            {errors.macno && <p className="text-[9px] text-rose-500 font-bold flex items-center gap-1"><AlertCircle size={10} />{errors.macno}</p>}
          </div>

          <div className="space-y-1" data-field="macproccode">
            <SearchableSelect
              label="Process"
              required={!isView}
              placeholder="Select process..."
              value={form.macproccode}
              onChange={(id) => handleChange("macproccode", id || null)}
              disabled={isView}
              preserveApiOrder
              fetchService={(params) =>
                processMasterService.getViews({
                  ...params,
                  ...helperPerms(MODULE, sopPermissionType),
                  filters: { approved: true, inhouse: true },
                })
              }
              getByIdService={async (id) => {
                const res = await processMasterService.getViewById(id, helperPerms(MODULE, sopPermissionType));
                const row = res?.data;
                return row
                  ? {
                      proccode: row.proccode,
                      procname: row.procname,
                      label: row.procname,
                      path_label: row.path_label || row.procname,
                    }
                  : null;
              }}
              dataKey="proccode"
              labelKey="procname"
              subLabelKey="path_label"
              labelOnlyDisplay
            />
            {errors.macproccode && <p className="text-[9px] text-rose-500 font-bold flex items-center gap-1"><AlertCircle size={10} />{errors.macproccode}</p>}
          </div>

          <div className="space-y-1">
            <FormLabel>Speed (cavity)</FormLabel>
            <input
              data-field="cavity"
              type="text"
              inputMode="decimal"
              value={form.cavity}
              onChange={(e) => handleChange("cavity", e.target.value)}
              placeholder="e.g. 25"
              disabled={isView}
              className={`${OK_INPUT} ${FIELD_INPUT_CLASS} ${viewCls}`}
            />
          </div>

          <div className="space-y-1">
            <FormLabel required={!isView}>Duration (cycle time)</FormLabel>
            <TimeInput field="maccycletime" form={form} errors={errors} onChange={handleChange} placeholder="60" disabled={isView} />
          </div>

          <div className="space-y-1">
            <FormLabel>Setup Time</FormLabel>
            <TimeInput field="setup_time" form={form} errors={errors} onChange={handleChange} placeholder="0" disabled={isView} />
          </div>

          <div className="space-y-1">
            <FormLabel>Make</FormLabel>
            <input value={form.make} onChange={(e) => handleChange("make", e.target.value)} disabled={isView} className={`${OK_INPUT} ${FIELD_INPUT_CLASS} ${viewCls}`} />
          </div>
          <div className="space-y-1">
            <FormLabel>Model</FormLabel>
            <input value={form.model} onChange={(e) => handleChange("model", e.target.value)} disabled={isView} className={`${OK_INPUT} ${FIELD_INPUT_CLASS} ${viewCls}`} />
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <FormLabel>Plan %</FormLabel>
              <input
                data-field="plan_pct"
                type="number"
                min={0}
                max={100}
                value={form.plan_pct}
                onChange={(e) => handleChange("plan_pct", e.target.value)}
                placeholder="80"
                disabled={isView}
                className={`${errors.plan_pct ? ERR_INPUT : OK_INPUT} ${FIELD_INPUT_CLASS} ${viewCls}`}
              />
              {errors.plan_pct && <p className="text-[9px] text-rose-500 font-bold flex items-center gap-1"><AlertCircle size={10} />{errors.plan_pct}</p>}
            </div>
            <div className="space-y-1">
              <FormLabel>Production %</FormLabel>
              <input
                data-field="prod_pct"
                type="number"
                min={0}
                max={100}
                value={form.prod_pct}
                onChange={(e) => handleChange("prod_pct", e.target.value)}
                placeholder="80"
                disabled={isView}
                className={`${errors.prod_pct ? ERR_INPUT : OK_INPUT} ${FIELD_INPUT_CLASS} ${viewCls}`}
              />
              {errors.prod_pct && <p className="text-[9px] text-rose-500 font-bold flex items-center gap-1"><AlertCircle size={10} />{errors.prod_pct}</p>}
            </div>
          </div>

          <div className="space-y-1" data-field="attributes">
            <SearchableSelect
              label="Attributes"
              multiple
              compactMulti
              preserveApiOrder
              value={form.attributeIds}
              onChange={(ids) => handleChange("attributeIds", Array.isArray(ids) ? ids : [])}
              fetchService={fetchAttributes}
              getByIdService={getAttributeById}
              dataKey="id"
              labelKey="name"
              placeholder="Search attributes..."
              disabled={isView || isApprove}
              heightClass="h-10 sm:h-[38px]"
            />
          </div>

          <div className="md:col-span-2">
            <FormTextarea
              label="Remarks"
              labelIcon={<MessageSquareQuote size={12} className="text-indigo-500" />}
              rows={3}
              value={form.remark}
              onChange={(e) => handleChange("remark", e.target.value)}
              placeholder="Optional notes"
              disabled={isView}
            />
          </div>
        </div>

        <div className="space-y-2">
          <FormLabel>Attachments</FormLabel>

          {visibleExisting.length > 0 ? (
            <ul className="space-y-1">
              {visibleExisting.map((att) => {
                const href = uploadUrl(att.path);
                const name = att.file_name || "—";
                return (
                  <li key={att.id} className="flex flex-col gap-1 px-3 py-2 border border-slate-200 rounded-lg bg-white">
                    <div className="flex items-center gap-2 min-h-5">
                      <FileText size={14} className="shrink-0 text-indigo-600" />
                      {href ? (
                        <FilePreviewLink href={href} fileName={name} className="truncate text-[11px] font-semibold text-indigo-700 flex-1 text-left">
                          {name}
                        </FilePreviewLink>
                      ) : (
                        <span className="truncate text-[11px] flex-1">{name}</span>
                      )}
                      {!isView ? (
                        <button type="button" disabled={loading} onClick={() => setRemoveAttachmentIds((prev) => [...prev, att.id])}
                          className="text-slate-400 hover:text-rose-600 shrink-0" title="Remove">
                          <X size={14} />
                        </button>
                      ) : null}
                    </div>
                    {/* Per-file attachment remark: Invoice Receiving only */}
                  </li>
                );
              })}
            </ul>
          ) : null}

          {!isView && newFiles.length > 0 ? (
            <ul className="space-y-1">
              {newFiles.map((file, idx) => (
                <li key={`${file.name}-${idx}`} className="flex flex-col gap-1 px-3 py-2 border border-emerald-200 rounded-lg bg-emerald-50/40">
                  <div className="flex items-center gap-2">
                    <FileText size={14} className="shrink-0 text-emerald-600" />
                    {newFileUrls[idx] ? (
                      <FilePreviewLink href={newFileUrls[idx]} fileName={file.name} mimeType={file.type} className="truncate text-[11px] font-medium flex-1 text-left">
                        {file.name}
                      </FilePreviewLink>
                    ) : (
                      <span className="truncate text-[11px] font-medium flex-1">{file.name}</span>
                    )}
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setNewFiles((prev) => prev.filter((_, i) => i !== idx));
                        setNewFileRemarks((prev) => prev.filter((_, i) => i !== idx));
                      }}
                      className="text-slate-400 hover:text-rose-600"
                      title="Remove"
                    >
                      <X size={14} />
                    </button>
                  </div>
                  {/* Per-file attachment remark: Invoice Receiving only */}
                </li>
              ))}
            </ul>
          ) : null}

          {!isView ? (
            <label className="flex items-center gap-2 min-h-9 px-3 border border-dashed border-slate-300 rounded-lg bg-slate-50 cursor-pointer hover:bg-slate-100">
              <Upload size={14} className="text-slate-500 shrink-0" />
              <span className="text-[11px] font-medium text-slate-600">Add file(s)…</span>
              <input
                type="file"
                multiple
                accept={ATTACH_ACCEPT}
                className="sr-only"
                disabled={loading}
                onChange={(e) => {
                  const picked = Array.from(e.target.files || []);
                  if (picked.length) {
                    setNewFiles((prev) => [...prev, ...picked]);
                    setNewFileRemarks((prev) => [...prev, ...picked.map(() => "")]);
                  }
                  e.target.value = "";
                }}
              />
            </label>
          ) : null}
        </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-1">
          <FormLabel>Industry 4.0</FormLabel>
          <input
            type="text"
            value={form.industry_4_0}
            onChange={(e) => handleChange("industry_4_0", e.target.value)}
            placeholder="one, two"
            disabled={isView}
            className={`${OK_INPUT} ${FIELD_INPUT_CLASS} ${viewCls}`}
          />
          <p className="text-[9px] text-slate-400">Multiple names — comma separated</p>
        </div>

        <div className="space-y-1">
          <FormLabel>Avg. Daily Run Min</FormLabel>
          <input
            data-field="day_min"
            type="number"
            min={1}
            max={1440}
            step={1}
            value={form.day_min}
            onChange={(e) => handleChange("day_min", e.target.value)}
            placeholder="600"
            disabled={isView}
            className={`${errors.day_min ? ERR_INPUT : OK_INPUT} ${FIELD_INPUT_CLASS} ${viewCls}`}
          />
          <p className="text-[9px] text-slate-400">Avg daily run minutes (blank → 600 = 10h for plan suggest)</p>
          {errors.day_min && <p className="text-[9px] text-rose-500 font-bold flex items-center gap-1"><AlertCircle size={10} />{errors.day_min}</p>}
        </div>
      </div>

        <div className="h-px bg-slate-100" />

        <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
          <span className="text-[11px] font-semibold text-slate-800">Active</span>
          <ImsRoundToggle checked={form.is_active !== false} ariaLabel="Active" disabled={isView} onChange={(v) => handleChange("is_active", v)} />
        </div>

        <div className="h-px bg-slate-100" />

        {isView ? (
          <div className={`p-3 rounded-xl border flex items-center justify-between ${form.approved ? "bg-emerald-50 border-emerald-200" : "bg-amber-50 border-amber-200"}`}>
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-lg ${form.approved ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                <Shield size={16} />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-700">Approval Status</p>
                <p className="text-[9px] uppercase font-bold tracking-tight text-slate-500">
                  {form.approved ? "Authorized" : "Pending"}
                </p>
              </div>
            </div>
          </div>
        ) : showApproval ? (
          <div className={`p-3 rounded-xl border transition-all flex items-center justify-between ${form.approved ? "bg-emerald-600 border-emerald-700 shadow-sm" : "bg-slate-50 border-slate-200"}`}>
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-lg ${form.approved ? "bg-white/20 text-white" : "bg-slate-200 text-slate-500"}`}>
                <Shield size={16} />
              </div>
              <div>
                <p className={`text-xs font-bold ${form.approved ? "text-white" : "text-slate-700"}`}>Approval Status</p>
                <p className={`text-[9px] uppercase font-bold tracking-tight ${form.approved ? "text-emerald-100" : "text-slate-400"}`}>
                  {form.approved ? "Final & Locked" : "Draft Mode"}
                </p>
              </div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input type="checkbox" checked={!!form.approved} onChange={(e) => handleChange("approved", e.target.checked)} className="sr-only peer" />
              <div className={IMS_APPROVAL_TOGGLE} />
            </label>
          </div>
        ) : (
          <div className="p-3 bg-slate-50 rounded-lg border border-dashed border-slate-200 flex items-center gap-2">
            <AlertCircle size={16} className="text-slate-400 shrink-0" />
            <p className="text-[10px] text-slate-500 italic">
              {isApprove
                ? "Use Keep Pending to save as draft, or Approve to authorize."
                : isEdit && canApprove
                  ? "Use Save to keep as draft, or Save & Approve to authorize."
                  : "This entry will require authorization before becoming active."}
            </p>
          </div>
        )}

        {!isView && (
          <ModuleSopAcknowledgment
            ref={sopAckRef}
            key={`${open}-${sopPermissionType}`}
            moduleSlug={MODULE}
            permissionType={sopPermissionType}
            isOpen={open}
          />
        )}
      </div>
    </Drawer>
  );
}
