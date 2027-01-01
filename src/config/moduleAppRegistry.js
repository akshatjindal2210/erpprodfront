/**
 * Permission modules UI.
 * Data: portalModules.data.js (sync with backend/src/config/portalModules.js).
 */
import { APP_GATES, APP_META, MODULES, PORTAL_APP_KEYS, SETTINGS_MODULES } from "./portalModules.data.js";

export { APP_GATES, APP_META, MODULES, PORTAL_APP_KEYS, SETTINGS_MODULES };

export const APP_TYPE_LABELS = Object.fromEntries(
  PORTAL_APP_KEYS.map((key) => [key, APP_META[key].label])
);

export const MODULE_APP_KEY = Object.fromEntries(
  PORTAL_APP_KEYS.flatMap((app) => [
    ...MODULES[app].map((m) => [m.name, app]),
  ])
);

export const APP_ACCESS = Object.fromEntries(
  PORTAL_APP_KEYS.map((id) => [
    id,
    {
      id,
      label: APP_META[id].label,
      hasModulePermissions: APP_META[id].permissions,
    },
  ])
);

const GATE_NAMES = new Set(Object.values(APP_GATES));

export function appType(mod) {
  const fromDb = String(mod?.app_type ?? "").trim().toLowerCase();
  if (PORTAL_APP_KEYS.includes(fromDb)) return fromDb;
  const name = String(mod?.name ?? "").toLowerCase();
  return MODULE_APP_KEY[name] ?? "core";
}

export function isAppGateModule(modOrName) {
  return false;
}

export function isSettingsCoreModule(mod) {
  return SETTINGS_MODULES.includes(String(mod?.name ?? "").toLowerCase());
}

/** DB / API may send boolean, 1/0, or "t"/"f". Missing is_active = active (helper views omit the column). */
export function isModuleActive(mod) {
  if (!mod) return false;
  if (!Object.prototype.hasOwnProperty.call(mod, "is_active")) return true;
  const v = mod.is_active;
  if (v === true || v === 1) return true;
  if (v === false || v === 0 || v == null) return false;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (s === "false" || s === "0" || s === "f" || s === "no" || s === "off") return false;
    return s === "true" || s === "1" || s === "t" || s === "yes" || s === "on";
  }
  return !!v;
}

export function shouldIncludeInUserPermissionForm(mod) {
  return isModuleActive(mod);
}

export function partitionModulesForUserForm(modules = []) {
  const imsModules = [];
  const coreModules = [];
  const taskModules = [];
  const rmStoreModules = [];
  const hrmsModules = [];
  const purchaseModules = [];
  const productionModules = [];
  const engineeringModules = [];
  const crmModules = [];
  const sort = (a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0);
  // Production permissions list = same order as sidebar navRegistry
  const productionNavOrder = new Map((MODULES.production || []).map((m, i) => [m.name, i]));
  const sortProduction = (a, b) => {
    const ai = productionNavOrder.has(a.name) ? productionNavOrder.get(a.name) : 999;
    const bi = productionNavOrder.has(b.name) ? productionNavOrder.get(b.name) : 999;
    return ai - bi || sort(a, b);
  };

  for (const mod of modules) {
    if (!shouldIncludeInUserPermissionForm(mod)) continue;
    const t = appType(mod);
    if (t === "ims") imsModules.push(mod);
    else if (t === "core" && isSettingsCoreModule(mod)) coreModules.push(mod);
    else if (t === "task") taskModules.push(mod);
    else if (t === "rmstore") rmStoreModules.push(mod);
    else if (t === "hrms") hrmsModules.push(mod);
    else if (t === "purchase") purchaseModules.push(mod);
    else if (t === "production") productionModules.push(mod);
    else if (t === "engineering") engineeringModules.push(mod);
    else if (t === "crm") crmModules.push(mod);
  }

  return {
    imsModules: imsModules.sort(sort),
    coreModules: coreModules.sort(sort),
    taskModules: taskModules.sort(sort),
    rmStoreModules: rmStoreModules.sort(sort),
    hrmsModules: hrmsModules.sort(sort),
    purchaseModules: purchaseModules.sort(sort),
    productionModules: productionModules.sort(sortProduction),
    engineeringModules: engineeringModules.sort(sort),
    crmModules: crmModules.sort(sort),
  };
}

/**
 * Permission flags on the user form and Permission Dictionary.
 * Put the short name on a module in MODULE_PERM_FLAGS.
 *
 * VIEW                  = View
 * VIEW_ADD              = View, Add
 * VIEW_EDIT             = View, Edit
 * VIEW_AUTHORIZE        = View, Approve
 * VIEW_ADD_EDIT         = View, Add, Edit
 * VIEW_ADD_DELETE       = View, Add, Delete
 * VIEW_DELETE_AUTHORIZE = View, Delete, Approve
 * NO_EDIT               = View, Add, Delete, Approve. Edit is not used.
 * NO_AUTHORIZE          = View, Add, Edit, Delete. Approve is not used.
 *
 * Full CRUD: do not list the module. All five flags stay.
 * Full CRUD can also be:
 * ["can_view", "can_add", "can_edit", "can_delete", "can_authorize"]
 *
 * These names do not exist: NO_VIEW, EDIT, NO_ADD, NO_DELETE.
 * If a new action is built later, change that module line here.
 * Example: product_master: VIEW  ->  product_master: VIEW_ADD
 */
const VIEW = ["can_view"];
const VIEW_EDIT = ["can_view", "can_edit"];
const VIEW_AUTHORIZE = ["can_view", "can_authorize"];
const VIEW_ADD = ["can_view", "can_add"];
const NO_AUTHORIZE = ["can_view", "can_add", "can_edit", "can_delete"];
const NO_EDIT = ["can_view", "can_add", "can_delete", "can_authorize"];
const VIEW_ADD_DELETE = ["can_view", "can_add", "can_delete"];
const VIEW_DELETE_AUTHORIZE = ["can_view", "can_delete", "can_authorize"];
const VIEW_ADD_EDIT = ["can_view", "can_add", "can_edit"];

/**
 * Flags the page/API actually use. Modules not listed keep all five flags.
 * Keep CRM_MODULE_PERM_FLAGS as the CRM subset for older imports.
 */
export const MODULE_PERM_FLAGS = {
  product_master: VIEW,
  customer_master: VIEW,
  customer_item_code: VIEW,
  boxes: VIEW,
  inventory_report: VIEW,
  erp_stock_report: VIEW,
  activity_logs: VIEW,
  box_transaction_logs: VIEW,
  sticker_download_logs: VIEW,
  packing_entry: NO_AUTHORIZE,
  manage_tray: NO_AUTHORIZE,
  gate_entry: NO_AUTHORIZE,
  schedule_planning: NO_EDIT,
  crm_customer_master: VIEW,
  crm_customer_item_code: VIEW,
  crm_contact_master: NO_AUTHORIZE,
  crm_schedule_planning: NO_EDIT,
  crm_activity_logs: VIEW,
  purchase_master: VIEW,
  purchase_rm_shortage: ["can_view", "can_delete", "can_authorize"],
  purchase_activity_logs: VIEW,
  production_master: VIEW,
  production_entry: NO_AUTHORIZE,
  production_tooling: VIEW_DELETE_AUTHORIZE,
  production_bin_manage: NO_AUTHORIZE,
  production_activity_logs: VIEW,
  rm_product_master: VIEW,
  rm_coils: VIEW,
  rm_inventory_report: VIEW,
  rm_activity_logs: VIEW,
  rm_coil_transaction_logs: VIEW,
  rm_coil_download_logs: VIEW,
  rm_mrn_portal: NO_EDIT,
  rm_rejection: NO_EDIT,
  hrms_employee: VIEW_ADD,
  hrms_attendance_log: VIEW_ADD_DELETE,
  hrms_ot_approval: VIEW_AUTHORIZE,
  hrms_job_application: NO_AUTHORIZE,
  hrms_activity_logs: VIEW,
  cl_task: VIEW,
  task_report: VIEW_EDIT,
  holiday: NO_AUTHORIZE,
  category: NO_AUTHORIZE,
  red_ticket: NO_AUTHORIZE,
  users: NO_AUTHORIZE,
  modules: VIEW_ADD_EDIT,
  departments: NO_AUTHORIZE,
  designations: NO_AUTHORIZE,
  app_configuration: VIEW_EDIT,
};

export const CRM_MODULE_PERM_FLAGS = {
  crm_customer_master: MODULE_PERM_FLAGS.crm_customer_master,
  crm_customer_item_code: MODULE_PERM_FLAGS.crm_customer_item_code,
  crm_contact_master: MODULE_PERM_FLAGS.crm_contact_master,
  crm_schedule_planning: MODULE_PERM_FLAGS.crm_schedule_planning,
  crm_activity_logs: MODULE_PERM_FLAGS.crm_activity_logs,
};

export function moduleAllowsPermField(moduleName, field) {
  const flags = MODULE_PERM_FLAGS[String(moduleName || "").toLowerCase()];
  if (!flags) return true;
  return flags.includes(field);
}

function permFor(permissions, moduleName) {
  if (!Array.isArray(permissions)) return null;
  const key = String(moduleName).toLowerCase();
  return permissions.find((p) => String(p.module_name ?? "").toLowerCase() === key);
}

export function resolveAppAccessEnabled(appId, permissions = []) {
  if (appId === "core") {
    return SETTINGS_MODULES.some((name) => !!permFor(permissions, name)?.can_view);
  }

  return permissions.some((p) => {
    if (!p?.can_view) return false;
    const t = String(p.module_app_type ?? "").trim().toLowerCase();
    return t === appId;
  });
}

/** DB / socket may send true/false, 1/0, or "t"/"f" strings. */
export function normalizeAppAccessFlag(value) {
  if (value === true || value === 1) return true;
  if (value === false || value === 0 || value == null) return false;
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    if (v === "false" || v === "0" || v === "f" || v === "no" || v === "off") return false;
    return v === "true" || v === "1" || v === "t" || v === "yes" || v === "on";
  }
  return !!value;
}

export function normalizeAppAccess(appAccess = {}) {
  const out = {};
  for (const [key, val] of Object.entries(appAccess || {})) {
    out[key] = normalizeAppAccessFlag(val);
  }
  return out;
}

export function userHasAppAccess(appId, role, permissions = [], appAccess = {}) {
  if (role?.toLowerCase() === "super_admin") return true;

  const normalized = normalizeAppAccess(appAccess);
  const hasStoredAppAccess = Object.keys(normalized).length > 0;

  // User has rows in mst_user_app_access — app toggle is source of truth (not module fallback).
  if (hasStoredAppAccess) {
    return normalizeAppAccessFlag(normalized[appId]);
  }

  return resolveAppAccessEnabled(appId, permissions);
}

export function emptyPermRow() {
  return {
    can_view: false,
    can_view_days: 0,
    can_add: false,
    can_edit: false,
    can_edit_days: 0,
    can_delete: false,
    can_authorize: false,
  };
}

/** Build moduleId → permission row map for User / Attribute forms. */
export function buildInitialPerms(modules = [], existingPermissions = []) {
  const perms = {};
  (modules || [])
    .filter((mod) => shouldIncludeInUserPermissionForm(mod) || isAppGateModule(mod))
    .forEach((mod) => {
      const existing = (existingPermissions || []).find(
        (p) =>
          Number(p.module_id) === Number(mod.id) ||
          String(p.module_name ?? "").toLowerCase() === String(mod.name ?? "").toLowerCase()
      );
      perms[mod.id] = {
        can_view: existing?.can_view ?? false,
        can_view_days: existing?.can_view_days ?? 0,
        can_add: existing?.can_add ?? false,
        can_edit: existing?.can_edit ?? false,
        can_edit_days: existing?.can_edit_days ?? 0,
        can_delete: existing?.can_delete ?? false,
        can_authorize: existing?.can_authorize ?? false,
      };
    });
  return perms;
}

function clampDays(rawValue) {
  if (rawValue === "" || rawValue == null) return 0;
  return Math.min(3650, Math.max(0, Number(rawValue) || 0));
}

/** Toggle one flag; turning off can_view clears child actions (User form behavior). */
export function toggleModulePerm(prev, moduleId, field) {
  const current = prev[moduleId] || emptyPermRow();
  const on = !current[field];
  const next = { ...current, [field]: on };
  if (field === "can_view" && !on) {
    next.can_add = false;
    next.can_edit = false;
    next.can_delete = false;
    next.can_authorize = false;
    next.can_view_days = 0;
    next.can_edit_days = 0;
  }
  if (field === "can_edit" && !on) next.can_edit_days = 0;
  return { ...prev, [moduleId]: next };
}

export function setModulePermDays(prev, moduleId, dayField, rawValue) {
  return {
    ...prev,
    [moduleId]: { ...(prev[moduleId] || emptyPermRow()), [dayField]: clampDays(rawValue) },
  };
}

export function applyGlobalModuleDays(prev, permField, dayField, rawValue, moduleList = []) {
  const num = clampDays(rawValue);
  const updated = { ...prev };
  for (const m of moduleList) {
    if (!moduleAllowsPermField(m.name, permField)) continue;
    if (!updated[m.id]?.[permField]) continue;
    updated[m.id] = { ...updated[m.id], [dayField]: num };
  }
  return updated;
}

export function toggleAllModulePermField(prev, field, moduleList = []) {
  const eligible = moduleList.filter((m) => moduleAllowsPermField(m.name, field));
  const allOn = eligible.length > 0 && eligible.every((m) => prev[m.id]?.[field]);
  const nextState = !allOn;
  const updated = { ...prev };
  for (const m of eligible) {
    updated[m.id] = { ...(updated[m.id] || emptyPermRow()), [field]: nextState };
    if (field === "can_view" && !nextState) {
      updated[m.id] = {
        ...updated[m.id],
        can_add: false,
        can_edit: false,
        can_delete: false,
        can_authorize: false,
        can_view_days: 0,
        can_edit_days: 0,
      };
    }
  }
  return updated;
}

export function setAllModulePermissions(prev, moduleList = [], enabled) {
  const updated = { ...prev };
  for (const m of moduleList) {
    const cur = updated[m.id] || emptyPermRow();
    updated[m.id] = {
      ...cur,
      can_view: enabled && moduleAllowsPermField(m.name, "can_view"),
      can_add: enabled && moduleAllowsPermField(m.name, "can_add"),
      can_edit: enabled && moduleAllowsPermField(m.name, "can_edit"),
      can_delete: enabled && moduleAllowsPermField(m.name, "can_delete"),
      can_authorize: enabled && moduleAllowsPermField(m.name, "can_authorize"),
      ...(enabled ? {} : { can_view_days: 0, can_edit_days: 0 }),
    };
  }
  return updated;
}

export function clearModulePermissions(prev, moduleIds = []) {
  const updated = { ...prev };
  const empty = emptyPermRow();
  for (const id of moduleIds) {
    if (updated[id]) updated[id] = { ...updated[id], ...empty };
  }
  return updated;
}

export function setAppGatePermission(prev, moduleId, enabled) {
  if (!moduleId) return prev;
  const row = prev[moduleId] || emptyPermRow();
  return {
    ...prev,
    [moduleId]: {
      ...row,
      can_view: enabled,
      ...(enabled
        ? {}
        : {
            can_add: false,
            can_edit: false,
            can_delete: false,
            can_authorize: false,
            can_view_days: 0,
            can_edit_days: 0,
          }),
    },
  };
}

export function moduleIdsForAppType(modules, appTypeKey) {
  const key = String(appTypeKey ?? "core").toLowerCase();
  if (!PORTAL_APP_KEYS.includes(key)) return [];
  if (key === "core") {
    return modules.filter((m) => isSettingsCoreModule(m)).map((m) => m.id);
  }
  return modules
    .filter((m) => appType(m) === key)
    .map((m) => m.id);
}

export function getModulesForAppKey(
  appKey,
  { imsModules = [], coreModules = [], taskModules = [], rmStoreModules = [], hrmsModules = [], purchaseModules = [], productionModules = [], engineeringModules = [], crmModules = [] } = {}
) {
  if (appKey === "ims") return imsModules;
  if (appKey === "core") return coreModules;
  if (appKey === "task") return taskModules;
  if (appKey === "rmstore") return rmStoreModules;
  if (appKey === "hrms") return hrmsModules;
  if (appKey === "purchase") return purchaseModules;
  if (appKey === "production") return productionModules;
  if (appKey === "engineering") return engineeringModules;
  if (appKey === "crm") return crmModules;
  return [];
}

export function sanitizePermissionsPayload(permissions, modules = []) {
  if (!permissions || typeof permissions !== "object" || Array.isArray(permissions)) {
    return permissions;
  }
  const activeIds = new Set(
    (Array.isArray(modules) ? modules : [])
      .filter(shouldIncludeInUserPermissionForm)
      .map((m) => Number(m.id))
      .filter(Number.isFinite)
  );
  if (!activeIds.size) return permissions;

  const out = {};
  for (const [id, row] of Object.entries(permissions)) {
    const mid = Number(id);
    if (activeIds.has(mid)) out[id] = row;
  }
  return out;
}
