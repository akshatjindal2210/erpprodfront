"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useSelector } from "react-redux";
import { toast } from "react-toastify";
import { AlertCircle, Check, Loader2, MapPin, Shield } from "lucide-react";

import { productionLocationService as locationService } from "@/apps/production/lib/services/location";
import { productionErpHelpers } from "@/apps/rmstore/lib/services/production";
import { isProductionSuperAdmin } from "@/apps/production/lib/utils/superAdmin";
import { selectRole, selectUser } from "@/platform/store/slices/authSlice";
import Drawer from "@/ui/primitives/Drawer";
import ModuleSopAcknowledgment from "@/ui/common/system/ModuleSopAcknowledgment";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import TypeableSuggestField from "@/ui/common/forms/TypeableSuggestField";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";
import FormTextarea from "@/ui/common/forms/FormTextarea";
import { ERR_INPUT, OK_INPUT, FormLabel } from "@/ui/common/Constants";
import { focusFirstError } from "@/platform/utils/form/formFocus";
import { isRowApproved } from "@/apps/rmstore/lib/helpers/RmStoreDrawerFooter";
import { parseProductionAreaTag } from "./productionLocationDisplay";

const MODULE = "production_location_master";
const FIELD_ORDER = ["area_tag", "row_no", "rack_no"];

const FIELD_INPUT_CLASS =
  "min-h-9 h-9 sm:h-[38px] text-sm sm:text-[11px] rounded-lg border-slate-200 text-slate-900 placeholder:text-slate-500 placeholder:opacity-100";

const INITIAL_FORM = {
  area_tag: "",
  rack_no: "",
  row_no: "",
  location_description: "",
  item_dcodes: [],
  rule: "include",
  approved: false,
};

function toIdArray(value, fallbackSingle) {
  if (Array.isArray(value) && value.length) {
    return value.map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0);
  }
  if (fallbackSingle != null && fallbackSingle !== "") {
    const n = Number(fallbackSingle);
    return Number.isFinite(n) && n > 0 ? [n] : [];
  }
  return [];
}

function normalizeTagInput(value) {
  return String(value || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, "");
}

export default function LocationModal({ open, onClose, onSuccess, editData, mode = "add", stackLevel = 0 }) {
  const canAccess = useCanAccess();
  const canApprove = canAccess(MODULE, "authorize").allowed;
  const user = useSelector(selectUser);
  const authRole = useSelector(selectRole);
  const isSuperAdmin =
    String(authRole || "").toLowerCase() === "super_admin" || isProductionSuperAdmin(user);
  const areaSelectOnly = !isSuperAdmin;

  const isEdit = mode === "edit";
  const isApprove = mode === "approve";
  const sopPermissionType = isApprove ? "authorize" : isEdit ? "edit" : "add";
  const helperPerms = {
    permission_module: MODULE,
    permission_action: "view",
  };

  const showApproval = canApprove && (mode === "add" || mode === "approve");

  const [loading, setLoading] = useState(false);
  const [activeSubmit, setActiveSubmit] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [errors, setErrors] = useState({});
  const [areaOpts, setAreaOpts] = useState([]);
  const sopAckRef = useRef(null);
  const formRef = useRef(null);
  const savingRef = useRef(false);

  const mapAreaRows = useCallback((list) => {
    return (Array.isArray(list) ? list : [])
      .map((row) => {
        const area = String(row?.area ?? row?.id ?? row ?? "").trim().toUpperCase();
        return { id: area, area };
      })
      .filter((row) => row.area);
  }, []);

  const loadAreaSuggestions = useCallback(async (search = "") => {
    try {
      const res = await locationService.getAreaTags(search ? { search } : {});
      setAreaOpts(mapAreaRows(res?.data));
    } catch {
      setAreaOpts([]);
    }
  }, [mapAreaRows]);

  const fetchAreaSuggestions = useCallback(async () => {
    try {
      const res = await locationService.getAreaTags({});
      return mapAreaRows(res?.data);
    } catch {
      return [];
    }
  }, [mapAreaRows]);

  useEffect(() => {
    if (!open) return;
    void loadAreaSuggestions("");
  }, [open, loadAreaSuggestions]);

  useEffect(() => {
    let timeoutId;
    if (open) {
      if (editData) {
        const items = toIdArray(editData.item_dcodes, editData.item_dcode);
        setForm({
          area_tag: parseProductionAreaTag(editData),
          rack_no: editData.rack_no || "",
          row_no: editData.row_no || editData.shelf_no || "",
          location_description: editData.location_description || "",
          item_dcodes: items,
          rule:
            String(editData.rule || editData.restriction_mode || "include").toLowerCase() === "exclude"
              ? "exclude"
              : "include",
          approved: isEdit || isApprove ? isRowApproved(editData) : false,
        });
      } else {
        setForm(INITIAL_FORM);
      }
      setErrors({});
    } else {
      timeoutId = setTimeout(() => {
        setForm(INITIAL_FORM);
        setErrors({});
      }, 300);
    }
    return () => clearTimeout(timeoutId);
  }, [open, editData?.location_id, isApprove, isEdit]);

  const areaListOptions = useMemo(() => {
    const set = new Set(areaOpts.map((o) => o.area).filter(Boolean));
    const current = normalizeTagInput(form.area_tag);
    if (current) set.add(current);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [areaOpts, form.area_tag]);

  const areaStaticOptions = useMemo(
    () => areaListOptions.map((area) => ({ id: area, area })),
    [areaListOptions]
  );

  const handleInputChange = (k, value) => {
    let finalValue = value;
    if (k === "rack_no") {
      finalValue = String(value || "").replace(/\D+/g, "");
    }
    if (k === "row_no") {
      finalValue = String(value || "")
        .replace(/[^A-Za-z]+/g, "")
        .toUpperCase();
    }
    if (k === "area_tag") {
      finalValue = normalizeTagInput(value);
    }
    setForm((prev) => {
      const next = { ...prev, [k]: finalValue };
      if (k === "item_dcodes") {
        const items = Array.isArray(finalValue) ? finalValue : [];
        if (!items.length) next.rule = "include";
      }
      return next;
    });
    if (errors[k]) setErrors((prev) => ({ ...prev, [k]: "" }));
  };

  const validate = () => {
    const e = {};
    if (!form.area_tag?.trim()) e.area_tag = "Area is required";
    if (
      areaSelectOnly &&
      form.area_tag &&
      areaListOptions.length &&
      !areaListOptions.includes(normalizeTagInput(form.area_tag))
    ) {
      e.area_tag = "Select an area from the list";
    }
    if (areaSelectOnly && !areaListOptions.length && !form.area_tag?.trim()) {
      e.area_tag = "No areas yet — ask Super Admin";
    }
    if (!form.row_no?.trim()) e.row_no = "Zone is required";
    else if (!/^[A-Za-z]+$/.test(form.row_no.trim())) e.row_no = "Zone must be letters only";
    if (!form.rack_no?.trim()) e.rack_no = "Number is required";
    else if (!/^\d+$/.test(form.rack_no.trim())) e.rack_no = "Number must be digits only";
    return e;
  };

  const handleSave = async (statusOverride = null, actionKey = "save") => {
    if (savingRef.current || loading) return;
    const e = validate();
    if (Object.keys(e).length) {
      setErrors(e);
      toast.error("Please fix the highlighted fields before saving.");
      focusFirstError(e, FIELD_ORDER, (key) => formRef.current?.querySelector(`[data-field="${key}"]`));
      return;
    }
    if (!sopAckRef.current?.assertAcknowledged()) return;
    if ((isEdit || isApprove) && !editData?.location_id) {
      toast.error("The location is missing. Close and reopen the row.");
      return;
    }
    savingRef.current = true;
    setActiveSubmit(actionKey);
    setLoading(true);

    try {
      let finalApproved = form.approved;
      if (statusOverride !== null) finalApproved = statusOverride;
      else if (isEdit && isRowApproved(editData)) finalApproved = false;

      const items = toIdArray(form.item_dcodes);
      const payload = {
        area_tag: normalizeTagInput(form.area_tag),
        rack_no: form.rack_no,
        row_no: form.row_no?.trim().toUpperCase(),
        location_description: form.location_description,
        item_dcodes: items,
        rule: items.length && form.rule === "exclude" ? "exclude" : "include",
        approved: finalApproved,
      };

      const isUpdate = isEdit || isApprove;
      const response = isUpdate
        ? await locationService.update(editData.location_id, payload)
        : await locationService.create(payload);

      toast.success(response?.message || "Successfully saved");
      onSuccess();
      onClose();
    } catch (err) {
      toast.error(err?.message || "Operation failed");
    } finally {
      savingRef.current = false;
      setLoading(false);
      setActiveSubmit(null);
    }
  };

  const drawerFooter = (
    <div className="flex flex-wrap sm:flex-nowrap items-center justify-end gap-2 sm:gap-3 w-full">
      <button
        type="button"
        onClick={onClose}
        disabled={loading}
        className="w-full sm:w-auto px-4 sm:px-5 py-2.5 text-sm font-bold text-slate-500 hover:text-slate-800 border border-slate-200 rounded-xl bg-white"
      >
        Cancel
      </button>
      {isApprove ? (
        <>
          <button
            type="button"
            onClick={() => void handleSave(false, "keep_pending")}
            disabled={loading}
            className="w-full sm:w-auto px-4 sm:px-5 py-2.5 text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-all"
          >
            {loading && activeSubmit === "keep_pending" ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 size={16} className="animate-spin" /> Saving...
              </span>
            ) : (
              "Keep Pending"
            )}
          </button>
          <button
            type="button"
            onClick={() => void handleSave(true, "approve")}
            disabled={loading}
            className="w-full sm:w-auto sm:min-w-[140px] px-5 sm:px-6 py-2.5 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-100"
          >
            {loading && activeSubmit === "approve" ? <Loader2 size={18} className="animate-spin" /> : <Shield size={18} />}
            Approve
          </button>
        </>
      ) : (
        <>
          {isEdit && canApprove ? (
            <button
              type="button"
              onClick={() => void handleSave(true, "approve")}
              disabled={loading}
              className="w-full sm:w-auto sm:min-w-[160px] px-5 sm:px-6 py-2.5 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-100"
            >
              {loading && activeSubmit === "approve" ? <Loader2 size={18} className="animate-spin" /> : <Shield size={18} />}
              Save & Approve
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void handleSave(null, "save")}
            disabled={loading}
            title="Ctrl+S"
            className="w-full sm:w-auto sm:min-w-[160px] px-5 sm:px-6 py-2.5 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-indigo-100"
          >
            {loading && activeSubmit === "save" ? (
              <>
                <Loader2 size={18} className="animate-spin" /> Saving...
              </>
            ) : (
              <>
                <Check size={18} /> Save
              </>
            )}
          </button>
        </>
      )}
    </div>
  );

  const itemCount = toIdArray(form.item_dcodes).length;

  return (
    <Drawer
      isOpen={open}
      onClose={onClose}
      onSubmit={() => handleSave(isApprove ? true : null, isApprove ? "approve" : "save")}
      title={isApprove ? "Approve Location" : isEdit ? "Edit Location" : "New Location"}
      description="Manage production locations"
      footer={drawerFooter}
      maxWidth="max-w-4xl"
      stackLevel={stackLevel}
    >
      <div ref={formRef} className="space-y-5 pb-4">
        {isEdit && isRowApproved(editData) ? (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200">
            <AlertCircle size={16} className="text-amber-500 mt-0.5 shrink-0" />
            <p className="text-[11px] text-amber-700 font-medium leading-normal">
              Editing this authorized location will reset its status to{" "}
              <span className="font-bold text-amber-900 uppercase">Pending</span>. It will require re-approval.
            </p>
          </div>
        ) : null}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-0.5 items-start overflow-visible">
          <div className="min-w-0 relative z-[120] overflow-visible">
            <TypeableSuggestField
              label="Area"
              required
              value={form.area_tag}
              onChange={(v) => handleInputChange("area_tag", v)}
              error={errors.area_tag || ""}
              placeholder={
                areaSelectOnly
                  ? areaListOptions.length
                    ? "Search or pick area…"
                    : "No areas — ask Super Admin"
                  : "Type or pick…"
              }
              dataField="area_tag"
              fetchSuggestions={areaSelectOnly ? undefined : fetchAreaSuggestions}
              staticOptions={areaSelectOnly ? areaStaticOptions : undefined}
              optionLabelKey="area"
              optionIdKey="area"
              active={open}
              comboboxShell
              heightClass="h-9"
              portalMenu
              menuZIndex={12050}
              onClearError={() => {
                if (errors.area_tag) setErrors((prev) => ({ ...prev, area_tag: "" }));
              }}
            />
          </div>

          <div className="space-y-1 min-w-0">
            <FormLabel required>Zone</FormLabel>
            <input
              data-field="row_no"
              value={form.row_no}
              onChange={(e) => handleInputChange("row_no", e.target.value)}
              placeholder="e.g. A"
              className={`${errors.row_no ? ERR_INPUT : OK_INPUT} ${FIELD_INPUT_CLASS} uppercase`}
            />
            {errors.row_no ? (
              <p className="text-[9px] text-rose-500 mt-1 flex items-center gap-1 font-bold">
                <AlertCircle size={10} />
                {errors.row_no}
              </p>
            ) : null}
          </div>

          <div className="space-y-1 min-w-0">
            <FormLabel required>Number</FormLabel>
            <input
              data-field="rack_no"
              value={form.rack_no}
              onChange={(e) => handleInputChange("rack_no", e.target.value)}
              placeholder="e.g. 48"
              className={`${errors.rack_no ? ERR_INPUT : OK_INPUT} ${FIELD_INPUT_CLASS}`}
            />
            {errors.rack_no ? (
              <p className="text-[9px] text-rose-500 mt-1 flex items-center gap-1 font-bold">
                <AlertCircle size={10} />
                {errors.rack_no}
              </p>
            ) : null}
          </div>
        </div>

        <div className={`grid grid-cols-1 gap-3 items-start ${itemCount ? "md:grid-cols-2" : ""}`}>
          <SearchableSelect
            label="Item Search (Optional)"
            placeholder="Search items..."
            allOptionLabel="Search items..."
            value={form.item_dcodes}
            onChange={(ids) => handleInputChange("item_dcodes", Array.isArray(ids) ? ids : [])}
            fetchService={(params) => productionErpHelpers.getRmItemsViews({ ...params, ...helperPerms })}
            getByIdService={(id) => productionErpHelpers.getRmItemViewById(id, helperPerms)}
            dataKey="id"
            labelKey="item_code"
            subLabelKey="itemdesc"
            showDuplicateSubLabel
            preserveApiOrder
            multiple
            compactMulti
          />

          {itemCount > 0 ? (
            <div className="space-y-1">
              <FormLabel>Rule</FormLabel>
              <select
                value={form.rule}
                onChange={(e) => handleInputChange("rule", e.target.value)}
                className={`${OK_INPUT} ${FIELD_INPUT_CLASS}`}
              >
                <option value="include">Include — only these allowed</option>
                <option value="exclude">Exclude — these blocked</option>
              </select>
            </div>
          ) : null}
        </div>

        <FormTextarea
          label="Location Details"
          rows={3}
          value={form.location_description}
          onChange={(e) => handleInputChange("location_description", e?.target?.value ?? e ?? "")}
          placeholder="Enter special instructions (optional)"
        />

        <div className="h-px bg-slate-100" />

        {showApproval ? (
          <div
            className={`p-3 rounded-xl border transition-all flex items-center justify-between ${form.approved ? "bg-emerald-600 border-emerald-700 shadow-sm" : "bg-slate-50 border-slate-200"}`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className={`p-2 rounded-lg shrink-0 ${form.approved ? "bg-white/20 text-white" : "bg-slate-200 text-slate-500"}`}>
                <Shield size={16} />
              </div>
              <p className={`text-xs font-bold truncate ${form.approved ? "text-white" : "text-slate-700"}`}>
                {form.approved ? "Authorize on save" : "Save as pending"}
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={form.approved}
                onChange={(e) => handleInputChange("approved", e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-10 h-5.5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4.5 after:w-4.5 after:transition-all peer-checked:bg-emerald-400" />
            </label>
          </div>
        ) : (
          <div className="p-3 bg-slate-50 rounded-lg border border-dashed border-slate-200 flex items-center gap-2">
            <AlertCircle size={16} className="text-slate-400" />
            <p className="text-[10px] text-slate-500 italic">This entry will require authorization before becoming active.</p>
          </div>
        )}

        <ModuleSopAcknowledgment
          ref={sopAckRef}
          key={`${open}-${sopPermissionType}`}
          moduleSlug={MODULE}
          permissionType={sopPermissionType}
          isOpen={open}
        />
      </div>
    </Drawer>
  );
}
