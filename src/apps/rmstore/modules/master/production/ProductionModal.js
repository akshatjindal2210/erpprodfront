"use client";

import { useRef, useState } from "react";
import { toast } from "react-toastify";
import { AlertCircle, Eye, Shield } from "lucide-react";

import { productionService, productionErpHelpers } from "@/apps/rmstore/lib/services/production";
import { notify } from "@/apps/rmstore/lib/utils/notify";
import RmStoreDrawerFooter, { isRowApproved, resolveFinalApproved } from "@/apps/rmstore/lib/helpers/RmStoreDrawerFooter";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import Drawer from "@/ui/primitives/Drawer";
import ModuleSopAcknowledgment from "@/ui/common/system/ModuleSopAcknowledgment";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";

const MODULE = "rm_production_master";
const PERMS = { permission_module: MODULE, permission_action: "view" };

const rmIdsOf = (row) =>
  (Array.isArray(row?.rm_items) ? row.rm_items : [])
    .map((r) => Number(r?.rm_item_dcode))
    .filter((n) => n > 0);

const TITLES = { add: "New Item RM", edit: "Edit Item RM", view: "View Item RM", approve: "Approve Item RM" };

/**
 * Item RM = `rm_items` on the Engineering item row. Approval is the row's single approval (shared with the process).
 * Add / Edit: pick the RM list (authorized users can approve in the same save). Approve: authorize only.
 */
export default function ProductionModal({ open, onClose, onSuccess, editData, mode = "add" }) {
  const canAccess = useCanAccess();
  const canApprove = canAccess(MODULE, "authorize").allowed;
  const isEdit = mode === "edit";
  const isView = mode === "view";
  const isApprove = mode === "approve";
  const isCreate = mode === "add";
  const wasApproved = isRowApproved(editData);
  const sopPermissionType = isApprove ? "authorize" : isEdit ? "edit" : isView ? "view" : "add";

  const [itemDcode, setItemDcode] = useState(editData?.item_dcode != null ? String(editData.item_dcode) : "");
  const [rmIds, setRmIds] = useState(() => rmIdsOf(editData));
  const [approved, setApproved] = useState(() => (isApprove ? true : isCreate ? false : wasApproved));
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [activeSubmit, setActiveSubmit] = useState(null);
  const sopAckRef = useRef(null);
  const savingRef = useRef(false);
  const pickRef = useRef(null);

  const clearError = (key) =>
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });

  const handleSave = async (statusOverride = null, actionKey = "save") => {
    if (isView) return onClose();
    if (savingRef.current) return;

    const next = {};
    if (!itemDcode) next.item_dcode = "Select a production item.";
    if (!rmIds.length) next.rm = "Select at least one RM item.";
    if (Object.keys(next).length) {
      setErrors(next);
      toast.error(next.item_dcode || next.rm);
      return;
    }
    const unchanged = rmIds.join() === rmIdsOf(editData).join();
    if (isEdit && unchanged && (statusOverride !== true || wasApproved)) {
      toast.info("No changes to save.");
      return;
    }
    if (!sopAckRef.current?.assertAcknowledged()) return;

    savingRef.current = true;
    setActiveSubmit(actionKey);
    setLoading(true);
    try {
      const item_dcode = Number(itemDcode);
      const finalApproved = canApprove
        ? isApprove
          ? statusOverride === true
          : resolveFinalApproved({ formApproved: approved, statusOverride, isEdit, wasApproved })
        : false;

      let res;
      if (isApprove) {
        res = await productionService.update(item_dcode, { approved: finalApproved });
      } else if (isEdit) {
        res = await productionService.update(item_dcode, unchanged ? { approved: finalApproved } : { rm_items: rmIds, approved: finalApproved });
      } else {
        res = await productionService.create({ item_dcode, rm_items: rmIds, approved: finalApproved });
      }
      notify(res, "Saved successfully.");
      onSuccess?.();
      onClose();
    } catch (err) {
      toast.error(err?.message || "Could not save the Item RM mapping. Please try again.");
    } finally {
      savingRef.current = false;
      setActiveSubmit(null);
      setLoading(false);
    }
  };

  const locked = isView || isApprove;
  const showApprovalToggle = isCreate;

  return (
    <Drawer
      isOpen={open}
      onClose={onClose}
      onSubmit={isView ? undefined : () => handleSave(isApprove ? true : null, isApprove ? "approve" : "save")}
      title={TITLES[mode] || TITLES.add}
      description={isApprove ? "Authorize the raw materials mapped to this production (prime) item" : "Raw materials mapped to a production (prime) item"}
      footer={
        <RmStoreDrawerFooter
          onClose={onClose}
          loading={loading}
          readOnly={isView}
          isApprove={isApprove}
          isEdit={isEdit}
          canApprove={canApprove}
          activeSubmit={activeSubmit}
          onSave={handleSave}
        />
      }
      maxWidth="max-w-2xl"
      bodyScrollable
    >
      <div className="space-y-3 pb-6">
        {isView && (
          <div className="flex items-start gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <Eye size={16} className="text-slate-400 mt-0.5 shrink-0" />
            <p className="text-[11px] text-slate-600 font-medium">Read-only view. Use Edit to change the raw materials.</p>
          </div>
        )}
        {isEdit && wasApproved && (
          <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200">
            <AlertCircle size={16} className="text-amber-500 mt-0.5 shrink-0" />
            <p className="text-[11px] text-amber-700 font-medium">
              Saving changes resets this record to <span className="font-bold uppercase">Pending</span>.
            </p>
          </div>
        )}
        {isApprove && (
          <div className="flex items-start gap-2 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
            <Shield size={16} className="text-emerald-600 mt-0.5 shrink-0" />
            <p className="text-[11px] text-emerald-800 font-medium">
              Review the RM, then Approve or Keep Pending.
            </p>
          </div>
        )}

        <SearchableSelect
          label="Production Item"
          required
          value={itemDcode}
          onChange={async (id) => {
            const value = id ? String(id) : "";
            pickRef.current = value;
            setItemDcode(value);
            clearError("item_dcode");
            if (!value || !isCreate) return;
            // New is only for a blank item. If RM is already mapped, block it here (not on save).
            try {
              const res = await productionService.getById(Number(value));
              if (pickRef.current !== value || !res?.data) return;
              pickRef.current = null;
              setItemDcode("");
              setErrors((prev) => ({ ...prev, item_dcode: "RM already mapped." }));
              toast.error("RM already mapped.");
            } catch {
              /* 404 = no RM mapped yet, so New is allowed */
            }
          }}
          disabled={!isCreate}
          error={errors.item_dcode}
          fetchService={(params) => productionErpHelpers.getProductionItemsViews({ ...params, ...PERMS })}
          getByIdService={(id) => productionErpHelpers.getProductionItemViewById(id, PERMS)}
          dataKey="id"
          labelKey="item_code"
          subLabelKey="itemdesc"
          showDuplicateSubLabel
          preserveApiOrder
        />

        <SearchableSelect
          multiple
          showTags
          maxVisibleTags={4}
          label="RM Items (Raw Material)"
          required
          value={rmIds}
          onChange={(ids) => {
            setRmIds((Array.isArray(ids) ? ids : []).map(Number).filter((n) => n > 0));
            clearError("rm");
          }}
          disabled={locked}
          error={errors.rm}
          helperText="Select one or more raw materials. The first one is the primary wire."
          fetchService={(params) => productionErpHelpers.getRmItemsViews({ ...params, ...PERMS })}
          getByIdService={(id) => productionErpHelpers.getRmItemViewById(id, PERMS)}
          dataKey="id"
          labelKey="item_code"
          subLabelKey="itemdesc"
          showDuplicateSubLabel
          preserveApiOrder
        />

        {showApprovalToggle ? (
          <div className={`p-3 rounded-xl border transition-all flex items-center justify-between ${approved ? "bg-emerald-600 border-emerald-700 shadow-sm" : "bg-slate-50 border-slate-200"}`}>
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-lg ${approved ? "bg-white/20 text-white" : "bg-slate-200 text-slate-500"}`}>
                <Shield size={16} />
              </div>
              <div>
                <p className={`text-xs font-bold ${approved ? "text-white" : "text-slate-700"}`}>Approval Status</p>
                <p className={`text-[9px] uppercase font-bold tracking-tight ${approved ? "text-emerald-100" : "text-slate-400"}`}>
                  {approved ? "Final & Locked" : canApprove ? "Draft Mode" : "Draft Mode · no approve permission"}
                </p>
              </div>
            </div>
            <label className={`relative inline-flex items-center ${canApprove ? "cursor-pointer" : "cursor-not-allowed opacity-50"}`}>
              <input type="checkbox" checked={approved} disabled={!canApprove} onChange={(e) => setApproved(e.target.checked)} className="sr-only peer" />
              <div className="w-10 h-5.5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4.5 after:w-4.5 after:transition-all peer-checked:bg-emerald-400" />
            </label>
          </div>
        ) : isView || isApprove || isEdit ? (
          <div className={`p-3 rounded-xl border flex items-center gap-3 ${wasApproved ? "bg-emerald-600 border-emerald-700" : "bg-slate-50 border-slate-200"}`}>
            <div className={`p-2 rounded-lg ${wasApproved ? "bg-white/20 text-white" : "bg-slate-200 text-slate-500"}`}>
              <Shield size={16} />
            </div>
            <div>
              <p className={`text-xs font-bold ${wasApproved ? "text-white" : "text-slate-700"}`}>Approval Status</p>
              <p className={`text-[9px] uppercase font-bold tracking-tight ${wasApproved ? "text-emerald-100" : "text-slate-400"}`}>
                {wasApproved ? "Final & Locked" : isEdit ? "Draft Mode" : "Pending"}
              </p>
            </div>
          </div>
        ) : (
          <div className="p-3 bg-slate-50 rounded-lg border border-dashed border-slate-200 flex items-center gap-2">
            <AlertCircle size={16} className="text-slate-400" />
            <p className="text-[10px] text-slate-500 italic">This entry will require authorization before becoming active.</p>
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
