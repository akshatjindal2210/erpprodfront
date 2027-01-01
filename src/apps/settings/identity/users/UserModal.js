"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Check, Eye, EyeOff, Loader2, CheckCircle2, XCircle, UserCheck, ShieldCheck, X } from "lucide-react";
import { toast } from "react-toastify";
import { userService } from "@/common/auth/services/userService";
import { settingsModuleService } from "@/apps/settings/lib/services/moduleService";
import SelectField from "@/ui/common/forms/SelectField";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";
import CreatableMultiSelect from "@/ui/common/forms/CreatableMultiSelect";
import Drawer from "@/ui/primitives/Drawer";
import OverlayModal from "@/ui/primitives/OverlayModal";
import ModuleSopAcknowledgment from "@/ui/common/system/ModuleSopAcknowledgment";
import { errInput, FieldError, okInput, formFieldLabelCls, ROLE_LABELS, selectCls, TYPES, USER_STATUSES, AUTH_SOURCES, AUTH_SOURCE_LABELS } from "@/ui/common/Constants";
import { focusFirstError } from "@/platform/utils/form/formFocus";
import { partitionModulesForUserForm, resolveAppAccessEnabled, moduleIdsForAppType, sanitizePermissionsPayload, PORTAL_APP_KEYS, clearModulePermissions, buildInitialPerms, toggleModulePerm, setModulePermDays, applyGlobalModuleDays, toggleAllModulePermField, setAllModulePermissions, emptyPermRow } from "@/config/moduleAppRegistry";
import UserPermissionsPanel from "./UserPermissionsPanel";
import SpecialPermCheckboxes from "./SpecialPermCheckboxes";
import { IMS_SPECIAL_PERMS, RMSTORE_SPECIAL_PERMS, HRMS_SPECIAL_PERMS, PRODUCTION_SPECIAL_PERMS, CRM_SPECIAL_PERMS } from "./specialPermissions.ui";
import { departmentService } from "@/apps/settings/lib/services/departmentService";
import { designationService } from "@/apps/settings/lib/services/designationService";
import { attributeService } from "@/apps/settings/lib/services/attributeService";
import { useCanAccess } from "@/platform/hooks/auth/useCanAccess";

const PERM_FLAGS = ["can_view", "can_add", "can_edit", "can_delete", "can_authorize"];
const rowHasPerm = (row) => PERM_FLAGS.some((k) => !!row?.[k]);

/** 0 = unlimited. Prefer unlimited when either side allows it; otherwise take the higher limit. */
const mergeDays = (allowed, a, b) => {
  if (!allowed) return 0;
  const x = Number(a) || 0;
  const y = Number(b) || 0;
  return x === 0 || y === 0 ? 0 : Math.max(x, y);
};

const permKey = (map, id) => Object.keys(map).find((k) => Number(k) === id) ?? id;

/** OR-merge attribute rows into the user permission map. */
function mergeAttrPerms(userPerms = {}, rows = []) {
  const next = { ...userPerms };
  for (const row of rows || []) {
    if (!rowHasPerm(row)) continue;
    const id = Number(row.module_id);
    if (!(id > 0)) continue;
    const key = permKey(next, id);
    const cur = next[key] || emptyPermRow();
    const out = { ...cur };
    for (const f of PERM_FLAGS) out[f] = !!(cur[f] || row[f]);
    out.can_view_days = mergeDays(out.can_view, cur.can_view_days, row.can_view_days);
    out.can_edit_days = mergeDays(out.can_edit, cur.can_edit_days, row.can_edit_days);
    next[key] = out;
  }
  return next;
}

/** Turn off flags from removed attribute rows (then re-merge remaining). */
function clearAttrPerms(userPerms = {}, rows = []) {
  const next = { ...userPerms };
  for (const row of rows || []) {
    if (!rowHasPerm(row)) continue;
    const id = Number(row.module_id);
    if (!(id > 0)) continue;
    const key = permKey(next, id);
    const cur = next[key] || emptyPermRow();
    const out = { ...cur };
    for (const f of PERM_FLAGS) if (row[f]) out[f] = false;
    if (!out.can_view) out.can_view_days = 0;
    if (!out.can_edit) out.can_edit_days = 0;
    next[key] = rowHasPerm(out) ? out : emptyPermRow();
  }
  return next;
}

/** Attribute API may return permissions as array or `{ [moduleId]: flags }` map. */
function normalizeAttrPermRows(raw) {
  if (raw == null) return [];
  let rows = [];
  if (Array.isArray(raw)) {
    rows = raw;
  } else if (typeof raw === "object") {
    rows = Object.entries(raw).map(([moduleId, perms]) => ({
      module_id: Number(moduleId),
      ...(perms && typeof perms === "object" ? perms : {}),
    }));
  }
  return rows.filter((row) => {
    const id = Number(row?.module_id);
    return Number.isFinite(id) && id > 0 && rowHasPerm(row);
  });
}

async function loadAttrPerms(attrs = []) {
  const lists = await Promise.all(
    (attrs || [])
      .filter((a) => a?.id != null)
      .map(async (a) => {
        const res = await attributeService.getById(a.id);
        const data = res?.data?.data ?? res?.data ?? res;
        return normalizeAttrPermRows(data?.permissions);
      })
  );
  return lists.flat();
}

const imsPermDefaults = () => Object.fromEntries(IMS_SPECIAL_PERMS.map((p) => [p.key, false]));
const rmstorePermDefaults = () => Object.fromEntries(RMSTORE_SPECIAL_PERMS.map((p) => [p.key, false]));
const hrmsPermDefaults = () => Object.fromEntries(HRMS_SPECIAL_PERMS.map((p) => [p.key, false]));
const productionPermDefaults = () => Object.fromEntries(PRODUCTION_SPECIAL_PERMS.map((p) => [p.key, false]));
const crmPermDefaults = () => Object.fromEntries(CRM_SPECIAL_PERMS.map((p) => [p.key, false]));

const FIELD_ORDER = ["name", "email", "phone", "username", "auth_source", "usercode", "password", "type", "status", "department_id", "designation_id"];

const emailToUsername = (email) => email.split("@")[0].toLowerCase().replace(/[^a-z0-9_]/g, "_").replace(/_+/g, "_").slice(0, 30);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Exactly 10 digits only (no +91 / country code). Spaces are stripped for validation. */
function normalizePhoneTo10Digits(raw) {
  const d = String(raw ?? "").replace(/\D/g, "");
  return d.length === 10 ? d : null;
}

function isAllSameDigit10(d) {
  return /^(\d)\1{9}$/.test(d);
}

function isFullAscendingOrDescending10(d) {
  let asc = true;
  let desc = true;
  for (let i = 1; i < d.length; i++) {
    const a = d.charCodeAt(i - 1);
    const b = d.charCodeAt(i);
    if (b !== a + 1) asc = false;
    if (b !== a - 1) desc = false;
  }
  return asc || desc;
}

/** null = valid; otherwise error message for the field */
function getPhoneFieldError(raw) {
  const t = String(raw ?? "").trim();
  if (!t) return "Phone number is required";
  const n = normalizePhoneTo10Digits(t);
  if (!n) return "Enter exactly 10 digits (no +91 or country code)";
  if (!/^[6-9]\d{9}$/.test(n)) return "Mobile must start with 6, 7, 8, or 9";
  if (isAllSameDigit10(n)) return "Enter a real mobile number (not repeated digits)";
  if (isFullAscendingOrDescending10(n)) return "Enter a real mobile number (not a simple pattern like 123…)";
  return null;
}

/** Form display: 10 digits only; legacy DB value with leading 91 is trimmed once for editing */
function hydratePhoneForForm(stored) {
  const d = String(stored ?? "").replace(/\D/g, "");
  if (d.length === 10) return d;
  if (d.length === 12 && d.startsWith("91")) return d.slice(2);
  if (d.length < 10) return d;
  return "";
}

const EMPTY_FORM = {
  name: "",
  username: "",
  email: "",
  phone: "",
  password: "",
  status: "active",
  type: "user",
  auth_source: "local",
  usercode: "",
  department_id: "",
  designation_id: "",
  attributes: [],
  special_permissions: {
    ims: imsPermDefaults(),
    task: {
      verification_user_id: "",
    },
    rmstore: rmstorePermDefaults(),
    hrms: hrmsPermDefaults(),
    production: productionPermDefaults(),
    crm: crmPermDefaults(),
  },
};

function masterListFromApi(res) {
  const body = res?.data ?? res;
  // Paginated shape: { data: { page, limit, total, data: [...] } }
  if (Array.isArray(body?.data?.data)) return body.data.data;
  if (Array.isArray(body?.data)) return body.data;
  if (Array.isArray(body)) return body;
  return [];
}

const imsRowKey = (row) => `${String(row.username || "").toLowerCase()}_${row.ims_usercode ?? row.usercode ?? ""}`;

function normalizeAuthSource(raw) {
  const s = String(raw ?? "").trim().toLowerCase();
  return s === "erp" ? "erp" : "local";
}

/** List row or API payload → form snapshot (same rules as GET-by-id hydration) */
function normalizedUserPayload(user) {
  if (!user) return null;
  let snapAuth = normalizeAuthSource(user.auth_source);
  let snapUc = user.usercode != null && String(user.usercode).trim() !== "" ? String(user.usercode) : "";
  if (snapAuth === "erp" && !snapUc) {
    snapAuth = "local";
    snapUc = "";
  }
  const form = {
    name: user.name || "",
    username: user.username || "",
    email: user.email || "",
    phone: hydratePhoneForForm(user.phone),
    status: user.status || "active",
    type: user.type || "user",
    auth_source: snapAuth,
    usercode: snapUc,
    password: "",
    department_id: user.department_id ?? user.department?.id ?? "",
    designation_id: user.designation_id ?? user.designation?.id ?? "",
    attributes: Array.isArray(user.attributes)
      ? user.attributes.map((a) => ({ id: a.id, name: a.name }))
      : [],
    special_permissions: (() => {
      const raw = typeof user.special_permissions === "string"
        ? (() => { try { return JSON.parse(user.special_permissions); } catch { return {}; } })()
        : (user.special_permissions ?? {});
      return {
        ims: {
          ...imsPermDefaults(),
          ...(raw.ims || {}),
        },
        task: {
          verification_user_id: (() => {
            const rawId = raw?.task?.verification_user_id;
            if (rawId == null || rawId === "") return "";
            // User cannot be their own CL verification person
            if (user?.id != null && Number(rawId) === Number(user.id)) return "";
            return String(rawId);
          })(),
        },
        rmstore: {
          ...rmstorePermDefaults(),
          ...(raw.rmstore || {}),
        },
        hrms: {
          ...hrmsPermDefaults(),
          ...(raw.hrms || {}),
        },
        production: {
          ...productionPermDefaults(),
          ...(raw.production || {}),
        },
        crm: {
          ...crmPermDefaults(),
          ...(raw.crm || {}),
        },
      };
    })(),
  };
  const snapshot = { auth: snapAuth, usercode: snapUc };
  let erpPickKey = "";
  if (snapAuth === "erp" && snapUc !== "") {
    erpPickKey = imsRowKey({ username: user.username ?? "", ims_usercode: user.usercode, usercode: user.usercode });
  }
  return { snapshot, form, erpPickKey };
}

// ─── Reusable debounced duplicate check hook ──────────────────────
// status: "idle" | "checking" | "taken" | "available"
function useDuplicateCheck(fetchFn, delay = 600) {
  const [status, setStatus]   = useState("idle");
  const timerRef              = useRef(null);
  const controllerRef         = useRef(null);
  const seqRef                = useRef(0);

  const check = useCallback((value) => {
    // Cancel previous pending debounce + in-flight request
    clearTimeout(timerRef.current);
    controllerRef.current?.abort();

    if (!value?.trim()) { setStatus("idle"); return; }

    const seq = ++seqRef.current;
    setStatus("checking");

    timerRef.current = setTimeout(async () => {
      controllerRef.current = new AbortController();
      try {
        const taken = await fetchFn(value, controllerRef.current.signal);
        if (seq !== seqRef.current) return;
        setStatus(taken ? "taken" : "available");
      } catch (err) {
        if (seq !== seqRef.current) return;
        // AbortError means a newer check started — ignore silently
        if (err.name !== "AbortError") setStatus("idle");
      }
    }, delay);
  }, [fetchFn, delay]);

  const reset = useCallback(() => {
    clearTimeout(timerRef.current);
    controllerRef.current?.abort();
    setStatus("idle");
  }, []);

  // Cleanup on unmount
  useEffect(() => () => {
    clearTimeout(timerRef.current);
    controllerRef.current?.abort();
  }, []);

  return { status, check, reset };
}

// ─── Inline status indicator shown below field ────────────────────
function FieldStatus({ status }) {
  if (status === "checking")  return <span className="flex items-center gap-1 text-[11px] text-slate-400 mt-0.5"><Loader2 size={10} className="animate-spin" />Checking…</span>;
  if (status === "taken")     return <span className="flex items-center gap-1 text-[11px] text-rose-500 mt-0.5"><XCircle size={10} />Already taken</span>;
  if (status === "available") return <span className="flex items-center gap-1 text-[11px] text-emerald-500 mt-0.5"><CheckCircle2 size={10} />Available</span>;
  return null;
}

export default function UserModal({ open, onClose, onSuccess, editUser }) {
  const isProvisioning = !!editUser && String(editUser.id ?? "").startsWith("pending_");
  const isDbUpdate = !!editUser && !isProvisioning;
  /** Match Users modal mode — backend helpers allow view | add | edit | authorize on module `users`. */
  const formHelperPermissionAction = isDbUpdate ? "edit" : "add";
  const canAccess = useCanAccess();
  const canEditUserForm = canAccess("users", formHelperPermissionAction).allowed;
  /** IMS directory synced rows already live in app DB — title must stay “Edit”, even if `id` is oddly shaped */
  const showEditTitle =
    !!editUser &&
    !String(editUser.id ?? "").startsWith("pending_") &&
    (Number.isFinite(Number(editUser.id)) || editUser.is_synced === true);

  const [form, setForm]               = useState(EMPTY_FORM);
  const [errors, setErrors]           = useState({});
  const [loading, setLoading]         = useState(false);
  const [showPass, setShowPass]       = useState(false);
  const [usernameEdited, setUsernameEdited] = useState(false);
  const [modules, setModules]         = useState([]);
  const [modulesLoading, setModulesLoading] = useState(false);
  const [modulesError, setModulesError] = useState(null);
  const [permissions, setPermissions] = useState({});
  const [appAccess, setAppAccess]     = useState({ core: false, ims: false, task: false });
  const [activePermTab, setActivePermTab] = useState("core");
  /** GET /users/:id in flight — form still visible (seeded from table row) */
  const [detailSyncing, setDetailSyncing] = useState(false);
  const [imsOptions, setImsOptions] = useState([]);
  const [imsLoading, setImsLoading] = useState(false);
  const [erpPickKey, setErpPickKey] = useState("");
  /** Snapshot from DB when Edit opened — distinguishes real IMS-linked ERP vs stray `erp` rows */
  const [editSnapshot, setEditSnapshot] = useState(null);
  /** Confirm dialog state when selecting an attribute that has permissions. */
  const [attrPrompt, setAttrPrompt] = useState(null);
  const [attrBusy, setAttrBusy] = useState(false);
  const freshUserForPermsRef = useRef(null);
  /** Until true, PUT must not send `permissions` — list rows have none; GET-by-id failures would wipe DB perms. */
  const serverProfileSyncedRef = useRef(false);
  const modulesRef = useRef(modules);
  const sopAckRef = useRef(null);
  const formRef = useRef(null);

  const focusFormErrors = (nextErrors) => {
    focusFirstError(nextErrors, FIELD_ORDER, (key) =>
      formRef.current?.querySelector(`[data-field="${key}"]`)
    );
  };
  modulesRef.current = modules;

  const {
    imsModules,
    coreModules,
    taskModules,
    rmStoreModules,
    hrmsModules,
    purchaseModules,
    productionModules,
    engineeringModules,
    crmModules,
  } = useMemo(() => partitionModulesForUserForm(modules), [modules]);

  const syncAppAccessFromPermissions = useCallback(
    (permSource = []) => {
      const next = Object.fromEntries(
        PORTAL_APP_KEYS.map((key) => [key, resolveAppAccessEnabled(key, permSource)])
      );
      setAppAccess(next);
      // On prefill, land on the first app the user actually has access to
      // (otherwise editing an IMS-only user opens on Admin Console and looks empty).
      const firstEnabled = PORTAL_APP_KEYS.find((k) => next[k]);
      if (firstEnabled) setActivePermTab(firstEnabled);
    },
    []
  );

  // ── Separate duplicate checkers (no shared state = no race condition) ─
  const checkUsernameFn = useCallback(async (value, signal) => {
    const needle = String(value ?? "").trim();
    if (!needle) return false;

    const res = await userService.getAll(
      {
        filters: { username: needle },
        permission_module: "users",
        permission_action: "view",
      },
      { signal }
    );
    const list = res.data?.data ?? res.data ?? [];
    if (!Array.isArray(list)) return false;
    const needleLower = needle.toLowerCase();
    return list.some((u) => {
      const uname = String(u.username ?? "").trim().toLowerCase();
      if (uname !== needleLower) return false;
      if (!isDbUpdate) return true;
      return Number(u.id) !== Number(editUser?.id);
    });
  }, [isDbUpdate, editUser?.id]);

  const checkPhoneFn = useCallback(async (value, signal) => {
    const res  = await userService.getAll({ 
      filters: { phone: value },
      permission_module: "users",
      permission_action: "view"
    }, { signal });
    const list = res.data?.data ?? res.data ?? [];
    if (!Array.isArray(list)) return false;
    return list.some((u) => (isDbUpdate ? u.id !== editUser?.id : true));
  }, [isDbUpdate, editUser?.id]);

  const usernameCheck = useDuplicateCheck(checkUsernameFn);
  const phoneCheck    = useDuplicateCheck(checkPhoneFn);

  useEffect(() => {
    if (!open) {
      setModules([]);
      return;
    }
    setErrors({});
    setShowPass(false);
    setErpPickKey("");
    usernameCheck.reset();
    phoneCheck.reset();

    // Always clear permission state on (re)open so a previous edit session can't
    // leak stale permissions/toggles into the next user. Prefill repopulates from server.
    setPermissions({});
    setAppAccess(Object.fromEntries(PORTAL_APP_KEYS.map(k => [k, false])));
    setActivePermTab(PORTAL_APP_KEYS[0] || "core");
    setImsOptions([]);
    setAttrPrompt(null);
    setAttrBusy(false);
    freshUserForPermsRef.current = null;
    serverProfileSyncedRef.current = false;

    if (!editUser) {
      setForm(EMPTY_FORM);
      setUsernameEdited(false);
      setModulesError(null);
      setEditSnapshot(null);
      setDetailSyncing(false);
    }
  }, [open, editUser]);

  // ── IMS directory picker: only Edit + ERP accounts (ERP users opened from ERP list use provisioning, no picker)
  useEffect(() => {
    if (!open || isProvisioning) return;
    if (!isDbUpdate || !editSnapshot) return;

    const authNorm = normalizeAuthSource(form.auth_source);
    if (authNorm !== "erp") return;

    const lockedErpLinked = normalizeAuthSource(editSnapshot.auth) === "erp" && String(editSnapshot.usercode ?? "").trim() !== "";
    const switchedFromApp = normalizeAuthSource(editSnapshot.auth) === "local" && authNorm === "erp";
    if (!(lockedErpLinked || switchedFromApp)) return;

    const load = async () => {
      setImsLoading(true);
      try {
        const res = await userService.getImsUsers({});
        const list = Array.isArray(res.data) ? res.data : [];
        const cur = Number(form.usercode);
        const pickList = list.filter((r) => {
          if (!r.is_synced) return true;
          const rc = Number(r.usercode ?? r.ims_usercode);
          return Number.isFinite(cur) && Number.isFinite(rc) && rc === cur;
        });
        setImsOptions(pickList);
      } catch (err) {
        toast.error(err?.message || "Failed to load IMS user directory");
      } finally {
        setImsLoading(false);
      }
    };
    load();
  }, [open, isProvisioning, isDbUpdate, editSnapshot, form.auth_source, form.usercode]);

  // ── Department / Designation searchable dropdowns (server-side search) ──
  const fetchDepartments = useCallback(
    (params) =>
      departmentService
        .getViews({ ...params, permission_module: "users", permission_action: formHelperPermissionAction })
        .then((res) => ({ data: masterListFromApi(res) })),
    [formHelperPermissionAction]
  );
  const fetchDepartmentById = useCallback(
    (id) => departmentService.getById(id).then((res) => ({ data: res?.data?.data ?? res?.data ?? null })),
    []
  );
  const fetchDesignations = useCallback(
    (params) =>
      designationService
        .getViews({ ...params, permission_module: "users", permission_action: formHelperPermissionAction })
        .then((res) => ({ data: masterListFromApi(res) })),
    [formHelperPermissionAction]
  );
  const fetchDesignationById = useCallback(
    (id) => designationService.getById(id).then((res) => ({ data: res?.data?.data ?? res?.data ?? null })),
    []
  );

  const fetchAttributes = useCallback(
    (params) =>
      attributeService
        .getViews({ ...params, permission_module: "users", permission_action: formHelperPermissionAction })
        .then((res) => ({ data: masterListFromApi(res) })),
    [formHelperPermissionAction]
  );

  const enableAppsFromPerms = useCallback((permMap) => {
    setAppAccess((prev) => {
      const next = { ...prev };
      for (const m of modulesRef.current || []) {
        if (permMap[m.id]?.can_view && PORTAL_APP_KEYS.includes(m.app_type)) {
          next[m.app_type] = true;
        }
      }
      return next;
    });
  }, []);

  const onAttributesChange = useCallback(async (next) => {
    const selected = Array.isArray(next) ? next : [];
    const prev = form.attributes || [];
    const sameId = (a, b) => Number(a?.id) === Number(b?.id);
    const added = selected.filter((a) => a?.id != null && !prev.some((p) => sameId(p, a)));
    const removed = prev.filter((a) => a?.id != null && !selected.some((s) => sameId(s, a)));

    if (!added.length && !removed.length) {
      setForm((f) => ({ ...f, attributes: selected }));
      return;
    }

    setAttrBusy(true);
    try {
      if (removed.length && !added.length) {
        const [removedPerms, keepPerms] = await Promise.all([loadAttrPerms(removed), loadAttrPerms(selected)]);
        if (!removedPerms.some(rowHasPerm)) {
          setForm((f) => ({ ...f, attributes: selected }));
          return;
        }
        setAttrPrompt({
          mode: "remove",
          name: removed.map((a) => a.name).filter(Boolean).join(", ") || "Attribute",
          next: selected,
          removedPerms,
          keepPerms,
          count: removedPerms.filter(rowHasPerm).length,
        });
        return;
      }

      if (!added.length) {
        setForm((f) => ({ ...f, attributes: selected }));
        return;
      }

      const focus = added[0];
      const perms = await loadAttrPerms([focus]);
      if (!perms.some(rowHasPerm)) {
        setForm((f) => ({ ...f, attributes: selected }));
        return;
      }
      setAttrPrompt({
        mode: "apply",
        name: focus.name,
        next: selected,
        perms,
        count: perms.filter(rowHasPerm).length,
      });
    } catch (err) {
      toast.error(err?.message || "Could not load attribute permissions.");
    } finally {
      setAttrBusy(false);
    }
  }, [form.attributes]);

  // Apply popup → Cancel keeps the attribute on the user, just without its permissions.
  // Remove popup → Cancel keeps the attribute selected (unchanged).
  const dismissAttrPrompt = useCallback(() => {
    if (attrPrompt?.mode === "apply") setForm((f) => ({ ...f, attributes: attrPrompt.next }));
    setAttrPrompt(null);
  }, [attrPrompt]);

  const confirmAttrPrompt = useCallback(async () => {
    if (!attrPrompt) return;

    // Remove: clear that attribute's flags, then re-apply remaining attributes.
    if (attrPrompt.mode === "remove") {
      const nextPerms = mergeAttrPerms(
        clearAttrPerms(permissions, attrPrompt.removedPerms),
        attrPrompt.keepPerms
      );
      setForm((f) => ({ ...f, attributes: attrPrompt.next }));
      setPermissions(nextPerms);
      enableAppsFromPerms(nextPerms);
      setAttrPrompt(null);
      return;
    }

    // Apply: ADD this attribute's modules/apps onto existing user rights.
    // Do not wipe other apps (e.g. Office→Production ON, keep IMS/settings already given).
    const toMerge = normalizeAttrPermRows(attrPrompt.perms);
    if (!toMerge.length) {
      toast.warning(`"${attrPrompt.name}" has no module permissions saved. Edit the attribute and tick modules first.`);
      setAttrPrompt(null);
      return;
    }
    const nextPerms = mergeAttrPerms(permissions, toMerge);
    setForm((f) => ({ ...f, attributes: attrPrompt.next }));
    setPermissions(nextPerms);
    enableAppsFromPerms(nextPerms);
    toast.success(`Added ${toMerge.length} module permission${toMerge.length === 1 ? "" : "s"} from attribute. Other apps unchanged. Save user to keep.`);
    setAttrPrompt(null);
  }, [attrPrompt, permissions, enableAppsFromPerms]);

  /** Close the confirm dialog first; only then close the drawer. */
  const handleDrawerClose = useCallback(() => {
    if (attrPrompt) {
      dismissAttrPrompt();
      return;
    }
    onClose?.();
  }, [attrPrompt, dismissAttrPrompt, onClose]);

  const fetchTaskUsers = useCallback(
    (params) =>
      userService
        .getViews({
          permission_module: "tasks",
          permission_action: "view",
          ...params,
        })
        .then((res) => {
          const list = Array.isArray(res?.data)
            ? res.data
            : (Array.isArray(res?.data?.data) ? res.data.data : []);
          const selfId = isDbUpdate ? Number(editUser?.id) : null;
          const filtered =
            Number.isFinite(selfId) && selfId > 0
              ? list.filter((u) => Number(u?.id) !== selfId)
              : list;
          // Keep page-size based hasMore working in SearchableSelect
          return { data: filtered };
        }),
    [isDbUpdate, editUser?.id],
  );
  const fetchTaskUserById = useCallback(
    (id) => {
      const selfId = isDbUpdate ? Number(editUser?.id) : null;
      if (Number.isFinite(selfId) && selfId > 0 && Number(id) === selfId) {
        return Promise.resolve({ data: null });
      }
      return userService
        .getViews({
          permission_module: "tasks",
          permission_action: "view",
          id,
        })
        .then((res) => ({ data: res?.data ?? null }));
    },
    [isDbUpdate, editUser?.id],
  );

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
      const list = res?.data ?? [];
      setModules(Array.isArray(list) ? list : []);
    } catch (err) {
      const msg = err?.message || "Failed to load modules";
      setModulesError(msg);
      toast.error(msg);
    } finally {
      setModulesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    loadModules();
  }, [open, loadModules]);

  useEffect(() => {
    if (!open) return;
    if (editUser?.id != null && !isProvisioning) return;
    if (modules.length === 0) return;
    setPermissions((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      return buildInitialPerms(modules);
    });
  }, [open, editUser, modules, isProvisioning]);

  useEffect(() => {
    if (!open || modules.length === 0) return;
    if (!isProvisioning) return;

    setForm({
      name: editUser.name || "",
      username: editUser.username || "",
      email: editUser.email || "",
      phone: hydratePhoneForForm(editUser.phone),
      password: "",
      status: editUser.status || "inactive",
      type: editUser.type || "user",
      auth_source: "erp",
      usercode: String(editUser.ims_usercode ?? editUser.usercode ?? ""),
      attributes: [],
    });
    setUsernameEdited(true);
    setErpPickKey(imsRowKey(editUser));
    const perms = buildInitialPerms(modules);
    setPermissions(perms);
    syncAppAccessFromPermissions(
      Object.entries(perms).map(([id, p]) => ({
        module_id: Number(id),
        module_name: modules.find((m) => m.id === Number(id))?.name,
        ...p,
      }))
    );
  }, [open, isProvisioning, editUser?.id, modules, syncAppAccessFromPermissions]);

  useEffect(() => {
    if (!open || !editUser?.id || isProvisioning) return;

    let cancelled = false;
    serverProfileSyncedRef.current = false;
    const payload = normalizedUserPayload(editUser);
    if (payload) {
      setEditSnapshot(payload.snapshot);
      setForm({ ...payload.form, password: "" });
      setUsernameEdited(true);
      setErpPickKey(payload.erpPickKey);
      setImsOptions([]);

      // Seed initial permissions from the list row (if any) while waiting for getById.
      // This ensures the UI isn't totally blank during the network round-trip.
      if (modulesRef.current.length > 0 && editUser.permissions) {
        const built = buildInitialPerms(modulesRef.current, editUser.permissions);
        setPermissions(built);
        if (editUser.app_access) {
          setAppAccess(editUser.app_access);
          const firstEnabled = PORTAL_APP_KEYS.find((k) => editUser.app_access[k]);
          if (firstEnabled) setActivePermTab(firstEnabled);
        } else {
          syncAppAccessFromPermissions(editUser.permissions);
        }
      }
    }

    const applyServerUser = (user) => {
      const p = normalizedUserPayload(user);
      if (!p) return;
      setEditSnapshot(p.snapshot);
      setForm({ ...p.form, password: "" });
      setUsernameEdited(true);
      setErpPickKey(p.erpPickKey);
      freshUserForPermsRef.current = user;
      if (modulesRef.current.length > 0) {
        const built = buildInitialPerms(modulesRef.current, user.permissions);
        setPermissions(built);
        if (user.app_access) {
          setAppAccess(user.app_access);
          const firstEnabled = PORTAL_APP_KEYS.find((k) => user.app_access[k]);
          if (firstEnabled) setActivePermTab(firstEnabled);
        } else {
          syncAppAccessFromPermissions(user.permissions);
        }
        freshUserForPermsRef.current = null;
      }
      serverProfileSyncedRef.current = true;
    };

    const run = async () => {
      setDetailSyncing(true);
      try {
        const res = await userService.getById(editUser.id);
        if (cancelled) return;
        const user = res.data?.data ?? res.data;
        applyServerUser(user);
      } catch (err) {
        if (!cancelled) toast.error(err?.message || "Failed to load user data");
      } finally {
        if (!cancelled) setDetailSyncing(false);
      }
    };

    run();
    return () => {
      cancelled = true;
      setDetailSyncing(false);
    };
  }, [open, editUser?.id, isProvisioning]);

  useEffect(() => {
    if (!open || modules.length === 0) return;
    const u = freshUserForPermsRef.current;
    if (!u) return;
    setPermissions(buildInitialPerms(modules, u.permissions));
    if (u.app_access) {
      setAppAccess(u.app_access);
      const firstEnabled = PORTAL_APP_KEYS.find((k) => u.app_access[k]);
      if (firstEnabled) setActivePermTab(firstEnabled);
    } else {
      syncAppAccessFromPermissions(u.permissions);
    }
    freshUserForPermsRef.current = null;
  }, [open, modules, syncAppAccessFromPermissions]);

  // ── Generic field setter ──────────────────────────────────────────
  const set = (k) => (e) => {
    let val = e.target.value;
    if (k === "email") val = val.toLowerCase();
    if (k === "phone") val = val.replace(/\D/g, "").slice(0, 10);

    setForm((prev) => {
      const next = { ...prev, [k]: val };
      if (k === "type" && (val === "super_admin" || val === "admin")) {
        next.department_id = "";
        next.designation_id = "";
      }
      if (k === "email" && !usernameEdited && !isDbUpdate && !isProvisioning) {
        next.username = emailToUsername(val);
        // Duplicate check runs on username field / save — not while typing email (avoids false "taken" on prefixes like "sagar" → "sagarshrama").
      }
      return next;
    });

    if (errors[k]) setErrors((prev) => ({ ...prev, [k]: "" }));

    // Trigger duplicate checks — skip if value unchanged in edit mode
    if (k === "phone") {
      const norm = normalizePhoneTo10Digits(val);
      const editNorm =
        normalizePhoneTo10Digits(hydratePhoneForForm(editUser?.phone)) ||
        normalizePhoneTo10Digits(String(editUser?.phone ?? "").replace(/\D/g, ""));
      if (isDbUpdate && norm && editNorm && norm === editNorm) {
        phoneCheck.reset();
        return;
      }
      const fmtErr = getPhoneFieldError(val);
      if (!fmtErr && norm) phoneCheck.check(norm);
      else phoneCheck.reset();
    }
    if (k === "username") {
      if (isDbUpdate && val === editUser?.username) { usernameCheck.reset(); return; }
      usernameCheck.check(val);
    }
  };

  const handleUsernameChange = (e) => {
    setUsernameEdited(true);
    set("username")(e);
  };

  const handleAuthSourceChange = (e) => {
    const val = e.target.value;
    setForm((prev) => ({
      ...prev,
      auth_source: val,
      ...(val === "local" ? { usercode: "" } : {}),
    }));
    if (val === "local") setErpPickKey("");
    if (errors.auth_source) setErrors((prev) => ({ ...prev, auth_source: "" }));
  };

  const handleErpPickChange = (e) => {
    const key = e.target.value;
    setErpPickKey(key);
    const row = imsOptions.find((r) => imsRowKey(r) === key);
    if (row) {
      setForm((prev) => ({
        ...prev,
        auth_source: "erp",
        username: row.username || prev.username,
        usercode: String(row.ims_usercode ?? row.usercode ?? ""),
      }));
      setUsernameEdited(true);
      usernameCheck.reset();
    }
  };

  // ── Permission helpers (shared with Attributes drawer) ────────────
  const handlePermissionToggle = (moduleId, field) =>
    setPermissions((prev) => toggleModulePerm(prev, moduleId, field));

  const handlePermissionDaysChange = (moduleId, dayField, rawValue) =>
    setPermissions((prev) => setModulePermDays(prev, moduleId, dayField, rawValue));

  const applyGlobalDaysForList = (permField, dayField, rawValue, moduleList) =>
    setPermissions((prev) => applyGlobalModuleDays(prev, permField, dayField, rawValue, moduleList));

  const toggleAllForField = (field, moduleList) =>
    setPermissions((prev) => toggleAllModulePermField(prev, field, moduleList?.length ? moduleList : modules));

  const handleAppAccessToggle = (appKey, enabled) => {
    setAppAccess((prev) => ({ ...prev, [appKey]: enabled }));
  };

  // ── Validate ──────────────────────────────────────────────────────
  const validate = () => {
    const e = {};
    const imsLike = normalizeAuthSource(form.auth_source) === "erp";
    if (!form.name.trim()) e.name = "Full name is required";
    if (!form.username.trim()) e.username = "Username is required";
    if (form.email.trim() && !EMAIL_RE.test(form.email)) e.email = "Enter a valid email address";

    if (!form.phone.trim()) e.phone = "Phone number is required";
    else {
      const pe = getPhoneFieldError(form.phone);
      if (pe) e.phone = pe;
    }

    if (!isDbUpdate && normalizeAuthSource(form.auth_source) === "local" && !form.password.trim()) {
      e.password = "Password is required for App sign-in";
    }

    if (imsLike && !isProvisioning && !String(form.usercode || "").trim()) {
      e.usercode = isDbUpdate ? "Pick an IMS user" : "IMS user code required";
    }

    if (form.type === "user" || form.type === "executive_assistant") {
      if (form.department_id === "" || form.department_id == null) {
        e.department_id = "Please select a department";
      }
      if (form.designation_id === "" || form.designation_id == null) {
        e.designation_id = "Please select a designation";
      }
    }

    return e;
  };

  // ── Submit ────────────────────────────────────────────────────────
  const handleSave = async () => {
    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      toast.error("Please fix the errors before saving");
      focusFormErrors(validationErrors);
      return;
    }

    const trimmedUsername = form.username.trim();

    // Block submit if check still in progress
    if (usernameCheck.status === "checking" || phoneCheck.status === "checking") {
      toast.warning("Please wait, checking for duplicates…");
      return;
    }
    // Block submit if duplicate found (re-check server so stale "taken" from typing "sagar" → "sagarshrama" cannot block save)
    let usernameTaken = usernameCheck.status === "taken";
    if (!usernameTaken && trimmedUsername) {
      try {
        usernameTaken = await checkUsernameFn(trimmedUsername);
      } catch {
        /* network — server will validate on save */
      }
    }
    if (usernameTaken) {
      const dup = { username: "This username is already taken" };
      setErrors((p) => ({ ...p, ...dup }));
      usernameCheck.check(trimmedUsername);
      toast.error("Please resolve duplicate username");
      focusFormErrors(dup);
      return;
    }
    if (phoneCheck.status === "taken") {
      const dup = { phone: "This phone number is already in use" };
      setErrors((p) => ({ ...p, ...dup }));
      toast.error("Please resolve duplicate phone number");
      focusFormErrors(dup);
      return;
    }

    if (!sopAckRef.current?.assertAcknowledged()) return;

    const phoneNorm = normalizePhoneTo10Digits(form.phone);
    if (!phoneNorm) {
      const pe = { phone: "Phone number is required" };
      setErrors((p) => ({ ...p, ...pe }));
      toast.error("Phone number is required");
      focusFormErrors(pe);
      return;
    }
    if (!trimmedUsername) {
      const ue = { username: "Username is required" };
      setErrors((p) => ({ ...p, ...ue }));
      toast.error("Username is required");
      focusFormErrors(ue);
      return;
    }

    setLoading(true);
    try {
      const payload = { ...form };
      const emailTrim = form.email.trim();
      payload.email = emailTrim ? emailTrim.toLowerCase() : null;
      payload.phone = phoneNorm;
      payload.username = trimmedUsername;

      if (!isDbUpdate || serverProfileSyncedRef.current) {
        payload.permissions = sanitizePermissionsPayload(permissions, modules);
        // Persist every portal app toggle so Allow-access OFF is never lost / re-inferred
        payload.app_access = Object.fromEntries(
          PORTAL_APP_KEYS.map((k) => [k, !!appAccess?.[k]])
        );
      } else if (isDbUpdate) {
        setLoading(false);
        toast.warning("User details are still loading. Please wait a moment and save again.");
        return;
      }
      if (normalizeAuthSource(form.auth_source) === "local") {
        delete payload.usercode;
      } else if (String(form.usercode || "").trim()) {
        payload.usercode = Number(form.usercode);
      }
      if (isDbUpdate && !payload.password?.trim()) delete payload.password;
      if (!isDbUpdate && !payload.password?.trim()) delete payload.password;

      payload.department_id =
        payload.department_id === "" || payload.department_id == null
          ? null
          : Number(payload.department_id);
      payload.designation_id =
        payload.designation_id === "" || payload.designation_id == null
          ? null
          : Number(payload.designation_id);
      if (!Number.isFinite(payload.department_id)) payload.department_id = null;
      if (!Number.isFinite(payload.designation_id)) payload.designation_id = null;

      payload.attributes = (form.attributes || []).map((a) => (a.id ? { id: a.id } : { name: a.name }));

      const verifierRaw = payload.special_permissions?.task?.verification_user_id;
      let verifierNum = verifierRaw === "" || verifierRaw == null ? null : Number(verifierRaw);
      // Editing Ram → Ram cannot be selected as their own CL Verification Person
      if (
        isDbUpdate &&
        Number.isFinite(verifierNum) &&
        Number(verifierNum) === Number(editUser?.id)
      ) {
        verifierNum = null;
        toast.info("CL Verification Person cannot be the same user");
      }
      payload.special_permissions = {
        ...(payload.special_permissions || {}),
        ims: {
          ...imsPermDefaults(),
          ...(payload.special_permissions?.ims || {}),
        },
        task: {
          verification_user_id: Number.isFinite(verifierNum) && verifierNum > 0 ? verifierNum : null,
        },
        rmstore: {
          ...rmstorePermDefaults(),
          ...(payload.special_permissions?.rmstore || {}),
        },
        hrms: {
          ...hrmsPermDefaults(),
          ...(payload.special_permissions?.hrms || {}),
        },
        production: {
          ...productionPermDefaults(),
          ...(payload.special_permissions?.production || {}),
        },
        crm: {
          ...crmPermDefaults(),
          ...(payload.special_permissions?.crm || {}),
        },
      };

      if (isDbUpdate) {
        console.log("Updating user payload:", payload);
        await userService.update(editUser.id, payload);
        toast.success("User updated successfully");
      } else {
        console.log("Creating user payload:", payload);
        await userService.create(payload);
        toast.success("User created successfully");
      }
      onSuccess();
      onClose();
    } catch (err) {
      // `api()` throws Error with server `message` (not Axios `err.response`)
      const msg = (typeof err?.message === "string" && err.message.trim()) ? err.message.trim() : (err?.payload?.message || "");
      const lower = msg.toLowerCase();
      if (lower.includes("phone")) {
        setErrors((p) => ({ ...p, phone: msg }));
        toast.error(msg);
      } else if (lower.includes("username")) {
        setErrors((p) => ({ ...p, username: msg }));
        toast.error(msg);
      } else if (lower.includes("email")) {
        setErrors((p) => ({ ...p, email: msg }));
        toast.error(msg);
      } else toast.error(msg || "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  const clearAllForModuleList = useCallback((moduleList) => {
    setPermissions((prev) =>
      clearModulePermissions(
        prev,
        moduleList.map((m) => m.id)
      )
    );
  }, []);

  const setAllPermissionsForList = useCallback(
    (moduleList, enabled) => setPermissions((prev) => setAllModulePermissions(prev, moduleList, enabled)),
    []
  );

  const isBusy =
    loading ||
    detailSyncing ||
    imsLoading ||
    usernameCheck.status === "checking" ||
    phoneCheck.status === "checking" ||
    modulesLoading;

  const authNorm = normalizeAuthSource(form.auth_source);
  const imsDirectoryMode = authNorm === "erp";

  const lockedErpProfile =
    isDbUpdate &&
    !!editSnapshot &&
    normalizeAuthSource(editSnapshot.auth) === "erp" &&
    String(editSnapshot.usercode ?? "").trim() !== "";

  const switchedFromAppToErp = !!editSnapshot && normalizeAuthSource(editSnapshot.auth) === "local" && imsDirectoryMode;

  const showErpDirectoryRow = isDbUpdate && imsDirectoryMode && (lockedErpProfile || switchedFromAppToErp);

  const usernameLocked = isProvisioning;
  const showLocalPassword = authNorm === "local";

  const isPlainAdd = !isDbUpdate && !isProvisioning;
  /** App row (not IMS-linked ERP) — editable sign-in, optional password unless switched to ERP */
  const isEditLocal = isDbUpdate && !lockedErpProfile;
  const signInLocked = !isProvisioning && (isPlainAdd || lockedErpProfile);

  return (
    <>
    <Drawer
      isOpen={open}
      onClose={handleDrawerClose}
      onSubmit={handleSave}
      title={isDbUpdate ? "Edit user" : "New user"}
      description={isDbUpdate ? "Update profile and access permissions" : "Create an application user account"}
      headerVariant="form"
      maxWidth="max-w-6xl"
      footer={
        <div className="flex justify-end gap-3 w-full">
          <button onClick={handleDrawerClose} disabled={loading}
            className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 disabled:opacity-50">
            Cancel
          </button>
          <button onClick={handleSave} disabled={isBusy}
            className="px-5 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg flex items-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed">
            {loading ? (
              <>
                <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                </svg>
                Saving…
              </>
            ) : (
              <><Check size={15} />Save</>
            )}
          </button>
        </div>
      }
    >
      <div ref={formRef} className="overflow-y-auto flex-1 space-y-3">
        {isDbUpdate && detailSyncing ? (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Loader2 size={12} className="animate-spin shrink-0" />
            <span>Syncing from server…</span>
          </div>
        ) : null}

        <section className="space-y-3">
          <div className="space-y-3">
          <div className="flex flex-col gap-3">
            {/* Row 1 · four fields · mobile 1 col → sm 2 → lg 4 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className={formFieldLabelCls}>
                  Full name <span className="text-rose-500">*</span>
                </label>
                <input data-field="name" value={form.name} onChange={set("name")} placeholder="Full name" className={errors.name ? errInput : okInput} />
                <FieldError msg={errors.name} />
              </div>

              <div className="space-y-1">
                <label className={formFieldLabelCls}>
                  Email <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <input data-field="email" type="text" value={form.email} onChange={set("email")} placeholder="john@example.com" className={errors.email ? errInput : okInput} autoComplete="off" />
                <FieldError msg={errors.email} />
              </div>

              <div className="space-y-1">
                <label className={formFieldLabelCls}>
                  Phone <span className="text-rose-500">*</span>
                </label>
                <input
                  data-field="phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  value={form.phone}
                  onChange={set("phone")}
                  placeholder="10-digit mobile"
                  maxLength={10}
                  className={errors.phone || phoneCheck.status === "taken" ? errInput : okInput}
                />
                {errors.phone
                  ? <FieldError msg={errors.phone} />
                  : <FieldStatus status={phoneCheck.status} />
                }
              </div>

              <div className="space-y-1">
                <label className={formFieldLabelCls}>
                  Username <span className="text-rose-500">*</span>
                </label>
                <input
                  data-field="username"
                  value={form.username}
                  onChange={handleUsernameChange}
                  readOnly={usernameLocked}
                  placeholder="auto_from_email"
                  className={`${errors.username || usernameCheck.status === "taken" ? errInput : okInput} ${usernameLocked ? "bg-slate-50" : ""}`}
                />
                {errors.username
                  ? <FieldError msg={errors.username} />
                  : !usernameEdited && form.email
                    ? <p className="text-[11px] text-slate-400 mt-0.5">From email</p>
                    : <FieldStatus status={usernameCheck.status} />
                }
              </div>
            </div>

            {isProvisioning ? (
              /* Case · ERP from directory — row 2: Sign-in, Role, Status + empty 4th slot (lg) for alignment */
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <SelectField
                    dataField="auth_source"
                    label="Sign-in"
                    required
                    value={form.auth_source}
                    onChange={handleAuthSourceChange}
                    options={
                      AUTH_SOURCES.includes(form.auth_source) ? AUTH_SOURCES : [...AUTH_SOURCES, form.auth_source]
                    }
                    labelMap={{
                      ...AUTH_SOURCE_LABELS,
                      ...(form.auth_source && !AUTH_SOURCE_LABELS[form.auth_source] ? { [form.auth_source]: form.auth_source } : {}),
                    }}
                    error={errors.auth_source}
                    selectCls={selectCls}
                    labelClassName={formFieldLabelCls}
                    disabled
                  />
                </div>

                <div className="space-y-1">
                  <SelectField dataField="type" label="Role" required value={form.type} onChange={set("type")} options={TYPES} labelMap={ROLE_LABELS} error={errors.type} selectCls={selectCls}
                    labelClassName={formFieldLabelCls} />
                </div>

                <div className="space-y-1">
                  <SelectField dataField="status" label="Status" required options={USER_STATUSES} value={form.status} onChange={set("status")} error={errors.status} selectCls={selectCls}
                    labelClassName={formFieldLabelCls} />
                </div>

                <div className="hidden lg:block min-h-0 pointer-events-none" aria-hidden="true" />
              </div>
            ) : showErpDirectoryRow ? (
              /* ERP row: 4 cells on lg — switch flow = IMS | Sign-in | Role | Status; else Sign-in | Role | Status | (spacer) */
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {switchedFromAppToErp ? (
                  <div className="space-y-1" data-field="usercode">
                    <label className={formFieldLabelCls}>
                      IMS user <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <select
                        value={erpPickKey}
                        onChange={handleErpPickChange}
                        disabled={imsLoading}
                        className={`${errors.usercode ? errInput : selectCls} pr-9`}
                        aria-busy={imsLoading}
                      >
                        <option value="">{imsLoading ? "Loading directory…" : "Select IMS user to link"}</option>
                        {imsOptions.map((row) => {
                          const key = imsRowKey(row);
                          const code = row.ims_usercode ?? row.usercode ?? "";
                          return (
                            <option key={key} value={key}>
                              {(row.username || "") + (code !== "" && code != null ? ` (${code})` : "")}
                            </option>
                          );
                        })}
                      </select>
                      {imsLoading ? (
                        <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-slate-400 pointer-events-none" />
                      ) : null}
                    </div>
                    <FieldError msg={errors.usercode} />
                  </div>
                ) : null}

                <div className="space-y-1">
                  <SelectField
                    dataField="auth_source"
                    label="Sign-in"
                    required
                    value={form.auth_source}
                    onChange={handleAuthSourceChange}
                    options={
                      AUTH_SOURCES.includes(form.auth_source) ? AUTH_SOURCES : [...AUTH_SOURCES, form.auth_source]
                    }
                    labelMap={{
                      ...AUTH_SOURCE_LABELS,
                      ...(form.auth_source && !AUTH_SOURCE_LABELS[form.auth_source] ? { [form.auth_source]: form.auth_source } : {}),
                    }}
                    error={errors.auth_source}
                    selectCls={selectCls}
                    labelClassName={formFieldLabelCls}
                    disabled={signInLocked}
                  />
                </div>

                <div className="space-y-1">
                  <SelectField dataField="type" label="Role" required value={form.type} onChange={set("type")} options={TYPES} labelMap={ROLE_LABELS} error={errors.type} selectCls={selectCls}
                    labelClassName={formFieldLabelCls} />
                </div>

                <div className="space-y-1">
                  <SelectField dataField="status" label="Status" required options={USER_STATUSES} value={form.status} onChange={set("status")} error={errors.status} selectCls={selectCls}
                    labelClassName={formFieldLabelCls} />
                </div>

                {!switchedFromAppToErp ? (
                  <div className="hidden lg:block min-h-0 pointer-events-none" aria-hidden="true" />
                ) : null}
              </div>
            ) : (
              /* Row 2 · sign-in · password · role · status */
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <SelectField
                    dataField="auth_source"
                    label="Sign-in"
                    required
                    value={form.auth_source}
                    onChange={handleAuthSourceChange}
                    options={
                      isPlainAdd
                        ? AUTH_SOURCES.filter((s) => s === "local")
                        : AUTH_SOURCES.includes(form.auth_source) ? AUTH_SOURCES : [...AUTH_SOURCES, form.auth_source]
                    }
                    labelMap={{
                      ...AUTH_SOURCE_LABELS,
                      ...(form.auth_source && !AUTH_SOURCE_LABELS[form.auth_source] ? { [form.auth_source]: form.auth_source } : {}),
                    }}
                    error={errors.auth_source}
                    selectCls={selectCls}
                    labelClassName={formFieldLabelCls}
                    disabled={signInLocked}
                  />
                </div>

                {showLocalPassword && (isPlainAdd || isEditLocal) ? (
                  <div className="space-y-1">
                    <label className={formFieldLabelCls}>
                      Password{" "}
                      {isPlainAdd ? (
                        <span className="text-rose-500">*</span>
                      ) : (
                        <span className="text-slate-400 font-normal">(optional)</span>
                      )}
                    </label>
                    <div className="relative">
                      <input
                        data-field="password"
                        type={showPass ? "text" : "password"}
                        value={form.password}
                        onChange={set("password")}
                        placeholder={isEditLocal ? "Leave blank to keep current password" : "Enter password"}
                        className={`${errors.password ? errInput : okInput} pr-11`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass((v) => !v)}
                        className="absolute inset-y-0 right-3 flex items-center text-slate-400"
                      >
                        {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                    <FieldError msg={errors.password} />
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className={formFieldLabelCls}>
                      {imsDirectoryMode ? "App password" : "Password"}
                    </label>
                    <input
                      readOnly
                      value="—"
                      className={`${okInput} bg-slate-50 text-slate-400 text-sm cursor-default`}
                      tabIndex={-1}
                      aria-label={imsDirectoryMode ? "No app password for ERP — IMS authenticates" : "Password not applicable"}
                    />
                    {imsDirectoryMode ? (
                      <p className="text-[10px] text-slate-500">IMS validates credentials; this row is linked by username and IMS code only.</p>
                    ) : null}
                  </div>
                )}

                <div className="space-y-1">
                  <SelectField dataField="type" label="Role" required value={form.type} onChange={set("type")} options={TYPES} labelMap={ROLE_LABELS} error={errors.type} selectCls={selectCls}
                    labelClassName={formFieldLabelCls} />
                </div>

                <div className="space-y-1">
                  <SelectField dataField="status" label="Status" required options={USER_STATUSES} value={form.status} onChange={set("status")} error={errors.status} selectCls={selectCls}
                    labelClassName={formFieldLabelCls} />
                </div>
              </div>
            )}
          </div>

          {!(form.type === "super_admin" || form.type === "admin") && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1" data-field="department_id">
                <label className={formFieldLabelCls}>
                  Department {(form.type === "user" || form.type === "executive_assistant") && <span className="text-rose-500">*</span>}
                </label>
                <SearchableSelect
                  value={form.department_id ?? ""}
                  onChange={(id) => set("department_id")({ target: { value: id ?? "" } })}
                  fetchService={fetchDepartments}
                  getByIdService={fetchDepartmentById}
                  placeholder="Search department"
                  error={errors.department_id}
                  heightClass="h-10"
                  disabled={!canEditUserForm}
                />
              </div>
              <div className="space-y-1" data-field="designation_id">
                <label className={formFieldLabelCls}>
                  Designation {(form.type === "user" || form.type === "executive_assistant") && <span className="text-rose-500">*</span>}
                </label>
                <SearchableSelect
                  value={form.designation_id ?? ""}
                  onChange={(id) => set("designation_id")({ target: { value: id ?? "" } })}
                  fetchService={fetchDesignations}
                  getByIdService={fetchDesignationById}
                  placeholder="Search designation"
                  error={errors.designation_id}
                  heightClass="h-10"
                  disabled={!canEditUserForm}
                />
              </div>
              <div className="space-y-1">
                <label className={formFieldLabelCls}>
                  Attributes <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <CreatableMultiSelect
                  dataField="attributes"
                  value={form.attributes}
                  onChange={onAttributesChange}
                  fetchService={fetchAttributes}
                  placeholder="Search attributes..."
                  disabled={!canEditUserForm || attrBusy || !!attrPrompt}
                />
              </div>
            </div>
          )}

          {form.type === "admin" && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className={formFieldLabelCls}>
                  Attributes <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <CreatableMultiSelect
                  dataField="attributes"
                  value={form.attributes}
                  onChange={onAttributesChange}
                  fetchService={fetchAttributes}
                  placeholder="Search attributes..."
                  disabled={!canEditUserForm || attrBusy || !!attrPrompt}
                />
              </div>
            </div>
          )}

          
          </div>

          <div className="pt-3">
            <UserPermissionsPanel
              modulesLoading={modulesLoading}
              modulesError={modulesError}
              onRetryModules={loadModules}
              coreModules={coreModules}
              imsModules={imsModules}
              taskModules={taskModules}
              rmStoreModules={rmStoreModules}
              hrmsModules={hrmsModules}
              purchaseModules={purchaseModules}
              productionModules={productionModules}
              engineeringModules={engineeringModules}
              crmModules={crmModules}
              appAccess={appAccess}
              activePermTab={activePermTab}
              onActivePermTabChange={setActivePermTab}
              onAppAccessToggle={handleAppAccessToggle}
              permissions={permissions}
              onPermissionToggle={handlePermissionToggle}
              onPermissionDaysChange={handlePermissionDaysChange}
              onApplyGlobalDays={applyGlobalDaysForList}
              onToggleAllForField={toggleAllForField}
              onClearAllForList={clearAllForModuleList}
              onSelectAllPermissions={setAllPermissionsForList}
              userRole={form.type}
              imsSpecialPermissionsSection={
                <div className="space-y-3">
                  <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                    Special Permissions
                  </h3>
                  <SpecialPermCheckboxes
                    items={IMS_SPECIAL_PERMS}
                    checkedOf={(key) => form.special_permissions?.ims?.[key]}
                    onToggle={(key, checked) =>
                      setForm((prev) => ({
                        ...prev,
                        special_permissions: {
                          ...prev.special_permissions,
                          ims: { ...prev.special_permissions?.ims, [key]: checked },
                        },
                      }))
                    }
                  />
                </div>
              }
              taskSpecialPermissionsSection={
                <div className="space-y-3">
                  <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                    Special Permissions
                  </h3>
                  <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                    <div className="px-3 py-3 space-y-1.5">
                      <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                        CL Verification Person
                      </label>
                      <p className="text-[11px] font-medium text-slate-500 leading-snug">
                        Default person who verifies this user&apos;s CL tasks. Cannot be the same as this user.
                      </p>
                      <SearchableSelect
                        key={`cl-verifier-${isDbUpdate ? editUser?.id : "new"}`}
                        value={form.special_permissions?.task?.verification_user_id || ""}
                        onChange={(id) => {
                          if (
                            isDbUpdate &&
                            id != null &&
                            Number(id) === Number(editUser?.id)
                          ) {
                            toast.info("CL Verification Person cannot be the same user");
                            return;
                          }
                          setForm((prev) => ({
                            ...prev,
                            special_permissions: {
                              ...prev.special_permissions,
                              task: {
                                ...prev.special_permissions?.task,
                                verification_user_id: id ? String(id) : "",
                              },
                            },
                          }));
                        }}
                        fetchService={fetchTaskUsers}
                        getByIdService={fetchTaskUserById}
                        placeholder="Search task users…"
                        heightClass="h-10"
                      />
                    </div>
                  </div>
                </div>
              }
              rmstoreSpecialPermissionsSection={
                <div className="space-y-3">
                  <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                    RM Store Special Permissions
                  </h3>
                  <SpecialPermCheckboxes
                    items={RMSTORE_SPECIAL_PERMS}
                    checkedOf={(key) => form.special_permissions?.rmstore?.[key]}
                    onToggle={(key, checked) =>
                      setForm((prev) => ({
                        ...prev,
                        special_permissions: {
                          ...prev.special_permissions,
                          rmstore: { ...prev.special_permissions?.rmstore, [key]: checked },
                        },
                      }))
                    }
                  />
                </div>
              }
              hrmsSpecialPermissionsSection={
                <div className="space-y-3">
                  <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                    Special Permissions
                  </h3>
                  <SpecialPermCheckboxes
                    items={HRMS_SPECIAL_PERMS}
                    checkedOf={(key) => form.special_permissions?.hrms?.[key]}
                    onToggle={(key, checked) =>
                      setForm((prev) => ({
                        ...prev,
                        special_permissions: {
                          ...prev.special_permissions,
                          hrms: { ...prev.special_permissions?.hrms, [key]: checked },
                        },
                      }))
                    }
                  />
                </div>
              }
              crmSpecialPermissionsSection={
                <div className="space-y-3">
                  <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                    CRM Special Permissions
                  </h3>
                  <SpecialPermCheckboxes
                    items={CRM_SPECIAL_PERMS}
                    checkedOf={(key) => form.special_permissions?.crm?.[key]}
                    onToggle={(key, checked) =>
                      setForm((prev) => ({
                        ...prev,
                        special_permissions: {
                          ...prev.special_permissions,
                          crm: { ...prev.special_permissions?.crm, [key]: checked },
                        },
                      }))
                    }
                  />
                </div>
              }
              productionSpecialPermissionsSection={
                <div className="space-y-3">
                  <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                    Production Special Permissions
                  </h3>
                  <SpecialPermCheckboxes
                    items={PRODUCTION_SPECIAL_PERMS}
                    checkedOf={(key) => form.special_permissions?.production?.[key]}
                    onToggle={(key, checked) =>
                      setForm((prev) => ({
                        ...prev,
                        special_permissions: {
                          ...prev.special_permissions,
                          production: { ...prev.special_permissions?.production, [key]: checked },
                        },
                      }))
                    }
                  />
                </div>
              }
            />
          </div>
        </section>

          <ModuleSopAcknowledgment
            ref={sopAckRef}
            key={`${open}-${isDbUpdate ? "edit" : "add"}`}
            moduleSlug="users"
            permissionType={isDbUpdate ? "edit" : "add"}
            isOpen={open}
          />
      </div>
    </Drawer>

    {attrPrompt ? (
      <OverlayModal open zIndex={1200} onBackdropClick={dismissAttrPrompt}>
        <div className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${attrPrompt.mode === "remove" ? "bg-rose-50 border-rose-100" : "bg-indigo-50 border-indigo-100"}`}>
                <ShieldCheck size={14} className={attrPrompt.mode === "remove" ? "text-rose-600" : "text-indigo-600"} />
              </div>
              <h3 className="text-sm font-semibold text-slate-800 truncate">
                {attrPrompt.mode === "remove" ? "Remove permissions?" : "Apply permissions?"}
              </h3>
            </div>
            <button
              type="button"
              onClick={dismissAttrPrompt}
              className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100"
              aria-label="Close"
            >
              <X size={16} />
            </button>
          </div>
          <div className="px-5 py-4 space-y-2">
            <p className="text-sm text-slate-700 leading-relaxed">
              <span className="font-semibold text-slate-900">{attrPrompt.name}</span>
              {" "}
              {attrPrompt.mode === "remove"
                ? `has ${attrPrompt.count} module permission${attrPrompt.count === 1 ? "" : "s"}. Remove them?`
                : `includes ${attrPrompt.count} module permission${attrPrompt.count === 1 ? "" : "s"}. Apply them?`}
            </p>
            <p className="text-xs text-slate-500 leading-snug">
              {attrPrompt.mode === "remove"
                ? "Clears this attribute, then re-applies remaining ones. Cancel keeps it selected."
                : "Apply turns on this attribute’s modules/apps (other apps stay). Cancel adds the attribute without its permissions."}
            </p>
          </div>
          <div className="px-5 py-4 border-t border-slate-100 flex justify-end gap-3">
            <button
              type="button"
              onClick={dismissAttrPrompt}
              className="px-4 py-2 text-sm font-medium text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmAttrPrompt}
              className={`px-4 py-2 text-sm font-medium text-white rounded-xl ${attrPrompt.mode === "remove" ? "bg-rose-600 hover:bg-rose-700" : "bg-indigo-600 hover:bg-indigo-700"}`}
            >
              {attrPrompt.mode === "remove" ? "Remove" : "Apply"}
            </button>
          </div>
        </div>
      </OverlayModal>
    ) : null}
    </>
  );
}
