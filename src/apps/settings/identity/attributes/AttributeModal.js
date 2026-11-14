"use client";
import { useState, useEffect, useCallback, useMemo } from "react";
import { Check } from "lucide-react";
import { toast } from "react-toastify";
import { attributeService } from "@/apps/settings/lib/services/attributeService";
import { settingsModuleService } from "@/apps/settings/lib/services/moduleService";
import Drawer from "@/ui/primitives/Drawer";
import { formFieldLabelCls, okInput } from "@/ui/common/Constants";
import UserPermissionsPanel from "@/apps/settings/identity/users/UserPermissionsPanel";
import { partitionModulesForUserForm, sanitizePermissionsPayload, buildInitialPerms, toggleModulePerm, setModulePermDays, applyGlobalModuleDays, toggleAllModulePermField, setAllModulePermissions, clearModulePermissions } from "@/config/moduleAppRegistry";

export default function AttributeModal({ open, onClose, onSuccess, editData, viewOnly = false }) {
  const [loading, setLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [name, setName] = useState("");
  const [record, setRecord] = useState(null);
  const [modules, setModules] = useState([]);
  const [modulesLoading, setModulesLoading] = useState(false);
  const [modulesError, setModulesError] = useState(null);
  const [permissions, setPermissions] = useState({});
  const [activePermTab, setActivePermTab] = useState("core");
  const readOnly = !!viewOnly;

  const loadModules = useCallback(async () => {
    setModulesLoading(true);
    setModulesError(null);
    try {
      const res = await settingsModuleService.getViews({
        page: 1,
        limit: 5000,
        sortBy: "sort_order",
        order: "ASC",
        permission_module: "users",
        permission_action: "view",
      });
      setModules(Array.isArray(res?.data) ? res.data : []);
    } catch (err) {
      const msg = err?.message || "Failed to load modules";
      setModulesError(msg);
      toast.error(msg);
    } finally {
      setModulesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      setRecord(null);
      setName("");
      setPermissions({});
      return;
    }

    setActivePermTab("core");
    loadModules();

    let cancelled = false;
    (async () => {
      if (!editData?.id) {
        setRecord(null);
        setName("");
        return;
      }
      setDetailLoading(true);
      setName(editData.name || "");
      setRecord(editData);
      try {
        const res = await attributeService.getById(editData.id);
        const data = res?.data?.data ?? res?.data ?? res;
        if (cancelled || !data?.id) return;
        setRecord(data);
        setName(data.name || "");
      } catch (err) {
        if (!cancelled) toast.error(err?.message || "Failed to load attribute");
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, editData, loadModules]);

  useEffect(() => {
    if (!open || !modules.length) return;
    const source = record?.permissions ?? editData?.permissions ?? [];
    setPermissions(buildInitialPerms(modules, source));
  }, [open, modules, record, editData]);

  const partitioned = useMemo(() => partitionModulesForUserForm(modules), [modules]);

  const handleSave = async (e) => {
    e?.preventDefault?.();
    if (readOnly) return;
    if (!name.trim()) return toast.error("Attribute name is required");
    setLoading(true);
    try {
      const payload = {
        name: name.trim(),
        permissions: sanitizePermissionsPayload(permissions, modules),
      };
      if (editData?.id) {
        await attributeService.update(editData.id, payload);
        toast.success("Attribute updated successfully");
      } else {
        await attributeService.create(payload);
        toast.success("Attribute created successfully");
      }
      onSuccess?.();
      onClose?.();
    } catch (err) {
      toast.error(err?.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  const title = readOnly ? "View attribute" : editData?.id ? "Edit attribute" : "New attribute";
  const description = readOnly
    ? `ID: ${record?.id ?? editData?.id ?? "—"}`
    : editData?.id
      ? "Update name and module permissions"
      : "Create attribute with module permissions";

  return (
    <Drawer
      isOpen={open}
      onClose={onClose}
      onSubmit={readOnly ? undefined : handleSave}
      title={title}
      description={description}
      headerVariant="form"
      maxWidth="max-w-6xl"
      footer={
        <div className="flex justify-end gap-3 w-full">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 disabled:opacity-50"
          >
            {readOnly ? "Close" : "Cancel"}
          </button>
          {!readOnly ? (
            <button
              type="button"
              onClick={handleSave}
              disabled={loading || detailLoading}
              className="px-5 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg flex items-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loading ? (
                <>
                  <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                  </svg>
                  Saving…
                </>
              ) : (
                <>
                  <Check size={15} />
                  {editData?.id ? "Update" : "Save"}
                </>
              )}
            </button>
          ) : null}
        </div>
      }
    >
      <div className="overflow-y-auto flex-1 space-y-4">
        <div className="space-y-1">
          <label className={formFieldLabelCls}>
            Attribute name {!readOnly ? <span className="text-rose-500">*</span> : null}
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Store Operator, QC Lead..."
            disabled={readOnly || detailLoading}
            className={`${okInput} ${readOnly ? "bg-slate-50 cursor-default" : ""}`}
          />
        </div>

        <div className="space-y-1.5">
          <label className={formFieldLabelCls}>Permissions</label>
          <UserPermissionsPanel
            modulesLoading={modulesLoading || detailLoading}
            modulesError={modulesError}
            onRetryModules={loadModules}
            {...partitioned}
            appAccess={{}}
            showAppAccess={false}
            readOnly={readOnly}
            activePermTab={activePermTab}
            onActivePermTabChange={setActivePermTab}
            onAppAccessToggle={() => {}}
            permissions={permissions}
            onPermissionToggle={(id, field) => {
              if (readOnly) return;
              setPermissions((p) => toggleModulePerm(p, id, field));
            }}
            onPermissionDaysChange={(id, field, v) => {
              if (readOnly) return;
              setPermissions((p) => setModulePermDays(p, id, field, v));
            }}
            onApplyGlobalDays={(pf, df, v, list) => {
              if (readOnly) return;
              setPermissions((p) => applyGlobalModuleDays(p, pf, df, v, list));
            }}
            onToggleAllForField={(field, list) => {
              if (readOnly) return;
              setPermissions((p) => toggleAllModulePermField(p, field, list));
            }}
            onClearAllForList={(list) => {
              if (readOnly) return;
              setPermissions((p) => clearModulePermissions(p, (list || []).map((m) => m.id)));
            }}
            onSelectAllPermissions={(list, on) => {
              if (readOnly) return;
              setPermissions((p) => setAllModulePermissions(p, list, on));
            }}
            userRole="user"
          />
        </div>
      </div>
    </Drawer>
  );
}
