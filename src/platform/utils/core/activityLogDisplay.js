import { ROUTES as RM_ROUTES } from "@/apps/rmstore/lib/utils/routes";
import { ROUTES as IMS_ROUTES } from "@/apps/ims/lib/utils/routes";
import { ROUTES as HRMS_ROUTES } from "@/apps/hrms/lib/utils/routes";
import { ROUTES as PURCHASE_ROUTES } from "@/apps/purchase/lib/utils/routes";
import { ROUTES as PRODUCTION_ROUTES } from "@/apps/production/lib/utils/routes";
import { ROUTES as CRM_ROUTES } from "@/apps/crm/lib/utils/routes";

const SKIP_KEYS = new Set([
  "success",
  "action",
  "entity",
  "entity_ref",
  "ref",
  "summary",
  "more",
  "id",
  "created_at",
  "updated_at",
  "deleted_at",
  "created_by",
  "updated_by",
  "deleted_by",
  "password",
  "token",
]);

function parsePayload(data) {
  if (!data) return null;
  if (typeof data === "string") {
    try {
      return JSON.parse(data);
    } catch {
      return { raw: data };
    }
  }
  return data;
}

function normalizeQtyForMinus(info) {
  if (!info || typeof info !== "object") return info;
  const type = String(info.Type || info.type || info["Entry type"] || info.entry_type || "").toLowerCase();
  const qtyKey = info.Qty != null ? "Qty" : info.qty != null ? "qty" : null;
  if (!qtyKey || type !== "minus") return info;

  const q = Number(info[qtyKey]);
  if (!Number.isFinite(q)) return info;
  return { ...info, [qtyKey]: String(Math.abs(q)) };
}

function normalizeLegacyStockAdjustment(data) {
  if (!data || typeof data !== "object") return data;
  const out = { ...data };

  if (out.info) out.info = normalizeQtyForMinus(out.info);
  if (out.more) out.more = normalizeQtyForMinus(out.more);

  for (const key of ["details", "delete_context", "update_context", "approval_context", "created_fields", "record"]) {
    if (out[key] && typeof out[key] === "object") {
      const block = { ...out[key] };
      if (String(block.entry_type || block.Type || "").toLowerCase() === "minus" && block.qty != null) {
        const q = Number(block.qty);
        if (Number.isFinite(q)) block.qty = Math.abs(q);
      }
      if (block.Qty != null && String(block.Type || block.entry_type || "").toLowerCase() === "minus") {
        const q = Number(block.Qty);
        if (Number.isFinite(q)) block.Qty = Math.abs(q);
      }
      out[key] = block;
    }
  }

  return out;
}

function renderBlock(block) {
  if (!block || typeof block !== "object") return null;
  const entries = Object.entries(block).filter(([key]) => !SKIP_KEYS.has(key));
  return entries.length ? entries : null;
}

/** Main details — short summary (Type, Qty, Packing, etc.). */
export function getActivityLogSections(data) {
  const payload = normalizeLegacyStockAdjustment(parsePayload(data));
  if (!payload || typeof payload !== "object") return [];

  if (payload.info && typeof payload.info === "object" && Object.keys(payload.info).length) {
    return [{ title: "Summary", data: payload.info, kind: "fields" }];
  }

  const legacyKeys = [
    "deleted_record",
    "created_record",
    "updated_record",
    "approved_record",
    "record",
    "details",
    "delete_context",
    "update_context",
    "approval_context",
    "created_fields",
    "body",
    "meta",
  ];

  const sections = [];
  for (const key of legacyKeys) {
    const value = payload[key];
    if (value == null || typeof value !== "object" || !Object.keys(value).length) continue;
    sections.push({ title: "Summary", data: normalizeQtyForMinus(value), kind: "fields" });
    break;
  }

  if (!sections.length) {
    const fallback = {};
    for (const [key, value] of Object.entries(payload)) {
      if (SKIP_KEYS.has(key)) continue;
      fallback[key] = value;
    }
    if (Object.keys(fallback).length) {
      sections.push({ title: "Summary", data: fallback, kind: "fields" });
    }
  }

  return sections;
}

/** Extra details — shown only when user expands (box ids, remarks, etc.). */
export function getActivityLogMoreSections(data) {
  const payload = normalizeLegacyStockAdjustment(parsePayload(data));
  if (!payload?.more || typeof payload.more !== "object" || !Object.keys(payload.more).length) {
    return [];
  }
  return [{ title: "More details", data: payload.more, kind: "fields" }];
}

export function hasActivityLogDetails(data) {
  const payload = parsePayload(data);
  if (!payload || typeof payload !== "object") return false;
  if (payload.info && Object.keys(payload.info).length) return true;
  if (payload.more && Object.keys(payload.more).length) return true;
  return getActivityLogSections(data).length > 0;
}

const ACTION_LABELS = {
  CREATE: "Create",
  CREATE_DRAFT: "Draft",
  CREATE_APPROVE: "Create + Approve",
  CREATE_SUBMIT: "Create + Submit",
  UPDATE: "Update",
  UPDATE_REVERT: "Update + Pending",
  EDIT: "Edit",
  PRINT: "Print",
  DELETE: "Delete",
  APPROVE: "Approve",
  APPROVE_PASS: "Approve Pass",
  APPROVE_FAIL: "Approve Fail",
  UNAPPROVE: "Unapprove",
  SUBMIT: "Submit",
  RESUBMIT: "Resubmit",
  MODIFY: "Update",
  LOCK: "Lock",
  UNLOCK: "Unlock",
  GENERATE: "Generate",
  SAVE_DRAFT: "Save Draft",
  REJECT: "Reject",
  UNDO: "Delete",
  GENERATE_STORE_OUT: "Gen Store Out",
  ASSIGN: "Assign",
  REASSIGN: "Reassign",
  RECEIVE: "Receive",
  TRANSFER: "Transfer",
  RELIEVE: "Relieve",
  LOCATION: "Location",
  HANDOVER: "Handover",
  COMPLETE: "Complete",
};

const ACTION_BADGE_CLASS = {
  CREATE: "bg-indigo-50 text-indigo-600 border-indigo-100",
  CREATE_DRAFT: "bg-indigo-50 text-indigo-600 border-indigo-100",
  CREATE_APPROVE: "bg-emerald-50 text-emerald-600 border-emerald-100",
  CREATE_SUBMIT: "bg-amber-50 text-amber-700 border-amber-100",
  UPDATE: "bg-blue-50 text-blue-600 border-blue-100",
  UPDATE_REVERT: "bg-amber-50 text-amber-700 border-amber-100",
  EDIT: "bg-blue-50 text-blue-600 border-blue-100",
  MODIFY: "bg-blue-50 text-blue-600 border-blue-100",
  PRINT: "bg-violet-50 text-violet-700 border-violet-100",
  DELETE: "bg-rose-50 text-rose-600 border-rose-100",
  APPROVE: "bg-emerald-50 text-emerald-600 border-emerald-100",
  APPROVE_PASS: "bg-emerald-50 text-emerald-600 border-emerald-100",
  APPROVE_FAIL: "bg-rose-50 text-rose-600 border-rose-100",
  UNAPPROVE: "bg-amber-50 text-amber-700 border-amber-100",
  SUBMIT: "bg-amber-50 text-amber-700 border-amber-100",
  RESUBMIT: "bg-amber-50 text-amber-700 border-amber-100",
  REJECT: "bg-rose-50 text-rose-600 border-rose-100",
  UNDO: "bg-rose-50 text-rose-600 border-rose-100",
  GENERATE: "bg-violet-50 text-violet-700 border-violet-100",
  ASSIGN: "bg-indigo-50 text-indigo-600 border-indigo-100",
  TRANSFER: "bg-blue-50 text-blue-600 border-blue-100",
  RELIEVE: "bg-amber-50 text-amber-700 border-amber-100",
  LOCATION: "bg-sky-50 text-sky-700 border-sky-100",
  HANDOVER: "bg-violet-50 text-violet-700 border-violet-100",
  COMPLETE: "bg-emerald-50 text-emerald-600 border-emerald-100",
};

const MODULE_LABELS = {
  qc_hold_material: "QC Hold Material",
  rm_product_master: "RM Product Master",
  stock_adjustment: "Stock Adjustment",
  out_entry: "Out Entry",
  inventory_inwards: "Inventory Inward",
  forwarding_note_master: "Forwarding Note",
  packing_standard: "Packing Standard",
  location_master: "Location Master",
  tray_master: "Tray Master",
  manage_tray: "Manage Tray",
  boxes: "Boxes",
  box_table: "Boxes",
  change_override_customer: "Customer Override",
  ims_box_override_request: "Customer Override",
  activity_logs: "Activity Logs",
  audit: "Audit",
  hrms_attendance: "Daily Attendance",
  hrms_attendance_log: "Attendance Log",
  hrms_ot_approval: "OT Approval",
  hrms_employee: "Employee Master",
  hrms_job_opening: "Job Openings",
  hrms_job_application: "Job Applications",
  hrms_gate_pass: "Gate Pass",
  hrms_leave: "Leave",
  hrms_loan: "Loan",
  hrms_deduction: "Deduction",
  hrms_activity_logs: "Activity Logs",
  purchase_master: "Product Master",
  purchase_shortage: "Shortage",
  purchase_bop_shortage: "BOP Shortage",
  purchase_rm_shortage: "RM Shortage",
  purchase_activity_logs: "Activity Logs",
  production_master: "Product Master",
  production_location_master: "Production Location",
  production_shortage: "Shortage",
  production_job_card: "Maintain Job Card",
  production_sequence: "Production Sequence",
  production_table: "Production Table",
  production_manpower: "Production Manpower",
  production_entry: "Production Entry",
  entry: "Production Entry",
  production_bin_manage: "Material Handling",
  production_tooling: "Tooling",
  production_activity_logs: "Activity Logs",
  rm_mrn_portal: "MRN Portal",
  rm_inventory_inwards: "Store In",
  rm_qc_check: "QC Check",
  rm_issue_request: "Issue Request",
  rm_in_process_request: "In-Process Request",
  rm_out_entry: "Store Out",
  rm_rejection: "RM Rejection",
  rm_stock_adjustment: "Stock Adjustment",
  rm_production_master: "Production Master",
  rm_spec_master: "RM Spec Master",
  rm_store_location_master: "Store Location",
  rm_coils: "Coils",
  rm_inventory_report: "RM Inventory",
  rm_activity_logs: "Activity Logs",
  rm_coil_transaction_logs: "Coil Transaction Logs",
  rm_coil_download_logs: "Sticker Download Logs",
  crm_customer_master: "Customer Master",
  crm_customer_item_code: "Customer Item Code",
  crm_contact_master: "Contact Master",
  crm_schedule_planning: "Schedule Planning",
  crm_activity_logs: "Activity Logs",
};

export function formatActivityLogActionLabel(action) {
  const key = String(action || "").trim().toUpperCase();
  if (!key) return "—";
  return ACTION_LABELS[key] || key.replace(/_/g, " ");
}

export function getActivityLogActionBadgeClass(action) {
  const key = String(action || "").trim().toUpperCase();
  return ACTION_BADGE_CLASS[key] || "bg-slate-50 text-slate-600 border-slate-100";
}

export function formatActivityLogModuleLabel(module) {
  const key = String(module || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (!key) return "—";
  return MODULE_LABELS[key] || key.replace(/_/g, " ");
}

/** Event chip from log_data.info.Event (e.g. Partial submit awaiting approval). */
export function getActivityLogEventLabel(data) {
  const payload = parsePayload(data);
  const event = payload?.info?.Event ?? payload?.info?.event ?? null;
  if (event == null || String(event).trim() === "") return null;
  return String(event).trim();
}

function formatObjectRef(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const ref =
    value.coil_no_uid ??
    value.box_uid ??
    value.box_no_uid ??
    value.uid ??
    value.id;
  if (ref != null && String(ref).trim() !== "") return String(ref).trim();
  return null;
}

export function formatActivityLogValue(value) {
  if (value === true) return "Yes";
  if (value === false) return "No";
  if (value == null || value === "") return "—";
  if (Array.isArray(value)) {
    if (!value.length) return "—";
    const parts = value
      .map((item) => {
        if (item == null || item === "") return null;
        if (typeof item === "object") return formatObjectRef(item);
        const text = String(item).trim();
        return text && text !== "[object Object]" ? text : null;
      })
      .filter(Boolean);
    if (parts.length) return parts.join(", ");
    return `${value.length} item(s)`;
  }
  if (typeof value === "object") {
    if (value.from !== undefined || value.to !== undefined) {
      return `${formatActivityLogValue(value.from)} → ${formatActivityLogValue(value.to)}`;
    }
    return formatObjectRef(value) || "—";
  }
  const text = String(value);
  return text === "[object Object]" ? "—" : text;
}

export function isCrmHiddenActivityLogKey(key) {
  const compact = String(key || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
  return compact === "code" || compact.endsWith("code");
}

export function shouldHideCrmActivityLogCodes(appType, row) {
  if (String(appType || "").toLowerCase() === "crm") return true;
  if (String(row?.app_type || "").toLowerCase() === "crm") return true;
  const moduleKey = String(row?.module || row?.entity || "")
    .trim()
    .toLowerCase();
  return moduleKey.startsWith("crm_");
}

export function isCrmContactHiddenActivityLogKey(key) {
  const compact = String(key || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
  return compact === "type" || compact === "typechange";
}

export function filterCrmActivityLogFields(data, hideCodes, hideContactType = false) {
  if ((!hideCodes && !hideContactType) || !data || typeof data !== "object" || Array.isArray(data)) return data;
  const out = {};
  for (const [key, value] of Object.entries(data)) {
    if (hideCodes && isCrmHiddenActivityLogKey(key)) continue;
    if (hideContactType && isCrmContactHiddenActivityLogKey(key)) continue;
    out[key] = value;
  }
  return out;
}

/** Module/Entity REF: entity_id, else log_data.ref. */
export function resolveActivityLogRef(row) {
  const direct = row?.entity_id;
  if (direct != null && String(direct).trim() !== "") return String(direct).trim();
  const payload = parsePayload(row?.log_data);
  const ref = payload?.ref;
  if (ref != null && String(ref).trim() !== "") return String(ref).trim();
  return null;
}

export function renderActivityLogFields(data) {
  return renderBlock(data);
}

// ─── Activity log REF → module list page (navigation only, no URL params) ───

const TASK_BASE = "/task/dashboard";

function normalizeActivityModuleKey(module) {
  return String(module ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

const RMSTORE_MODULE_ROUTES = {
  rm_production_master: RM_ROUTES.RM_PRODUCTION_MASTER,
  rm_product_master: RM_ROUTES.RM_PRODUCT_MASTER,
  rm_spec_master: RM_ROUTES.RM_SPEC_MASTER,
  rm_store_location_master: RM_ROUTES.RM_STORE_LOCATION_MASTER,
  rm_mrn_portal: RM_ROUTES.RM_MRN_PORTAL,
  mrn_portal: RM_ROUTES.RM_MRN_PORTAL,
  rm_coils: RM_ROUTES.RM_COIL_TABLE,
  rm_inventory_inwards: RM_ROUTES.RM_STORE_IN,
  inventory_inward: RM_ROUTES.RM_STORE_IN,
  inventory_inwards: RM_ROUTES.RM_STORE_IN,
  rm_qc_check: RM_ROUTES.RM_QC_CHECK,
  qc_check: RM_ROUTES.RM_QC_CHECK,
  rm_rejection: RM_ROUTES.RM_REJECTION,
  rm_out_entry: RM_ROUTES.RM_STORE_OUT,
  out_entry: RM_ROUTES.RM_STORE_OUT,
  rm_issue_request: RM_ROUTES.RM_ISSUE_REQUEST,
  issue_request: RM_ROUTES.RM_ISSUE_REQUEST,
  rm_in_process_request: RM_ROUTES.RM_IN_PROCESS_REQUEST,
  in_process_request: RM_ROUTES.RM_IN_PROCESS_REQUEST,
  rm_stock_adjustment: RM_ROUTES.RM_STOCK_ADJUSTMENT,
  stock_adjustment: RM_ROUTES.RM_STOCK_ADJUSTMENT,
  rm_inventory_report: RM_ROUTES.RM_INVENTORY_REPORT,
};

const IMS_MODULE_ROUTES = {
  product_master: IMS_ROUTES.PRODUCT_MASTER,
  customer_master: IMS_ROUTES.CUSTOMER_MASTER,
  customer_item_code: IMS_ROUTES.CUSTOMER_ITEM_CODE,
  packing_standard: IMS_ROUTES.PACKING_STANDARD,
  packing_entry: IMS_ROUTES.PACKING_ENTRY,
  location_master: IMS_ROUTES.LOCATION_MASTER,
  tray_master: IMS_ROUTES.TRAY_MASTER,
  manage_tray: IMS_ROUTES.MANAGE_TRAY,
  boxes: IMS_ROUTES.BOX_TABLE,
  box: IMS_ROUTES.BOX_TABLE,
  inventory_inwards: IMS_ROUTES.INVENTORY_INWARD,
  inventory_inward: IMS_ROUTES.INVENTORY_INWARD,
  forwarding_note_master: IMS_ROUTES.FORWARDING_NOTE,
  out_entry: IMS_ROUTES.OUT_ENTRY,
  ims_out_entry: IMS_ROUTES.OUT_ENTRY,
  stock_adjustment: IMS_ROUTES.STOCK_ADJUSTMENT,
  ims_stock_adjustment: IMS_ROUTES.STOCK_ADJUSTMENT,
  change_override_customer: IMS_ROUTES.STICKER_OVERRIDE,
  qc_hold_material: IMS_ROUTES.QC_HOLD_MATERIAL,
  schedule_planning: IMS_ROUTES.SCHEDULE_PLANNING,
  inventory_report: IMS_ROUTES.ANALYTICS,
  erp_stock_report: IMS_ROUTES.ERP_STOCK_REPORT,
  audit: IMS_ROUTES.AUDIT,
};

const TASK_MODULE_ROUTES = {
  cl_task_master: `${TASK_BASE}/cl-task`,
  cl_task: `${TASK_BASE}/cl-tasks`,
  cl_tasks: `${TASK_BASE}/cl-tasks`,
  cl_task_verification: `${TASK_BASE}/cl-task/verification`,
  task_report: `${TASK_BASE}/cl-task/report`,
  red_ticket: `${TASK_BASE}/red-ticket`,
  category: `${TASK_BASE}/category`,
  holiday: `${TASK_BASE}/holidays`,
  holidays: `${TASK_BASE}/holidays`,
  tasks: `${TASK_BASE}/tasks`,
  recurring_task: `${TASK_BASE}/recurring-task`,
};

const HRMS_MODULE_ROUTES = {
  hrms_attendance: HRMS_ROUTES.HRMS_ATTENDANCE,
  hrms_attendance_log: HRMS_ROUTES.HRMS_ATTENDANCE_LOG,
  hrms_ot_approval: HRMS_ROUTES.HRMS_OT_APPROVAL,
  hrms_employee: HRMS_ROUTES.HRMS_EMPLOYEES,
  hrms_job_opening: HRMS_ROUTES.HRMS_JOB_OPENINGS,
  hrms_job_application: HRMS_ROUTES.HRMS_JOB_APPLICATIONS,
  hrms_gate_pass: HRMS_ROUTES.HRMS_GATE_PASS,
  hrms_leave: HRMS_ROUTES.HRMS_LEAVE,
  hrms_loan: HRMS_ROUTES.HRMS_LOAN,
  hrms_deduction: HRMS_ROUTES.HRMS_DEDUCTION,
  hrms_activity_logs: HRMS_ROUTES.HRMS_ACTIVITY_LOGS,
};

const PURCHASE_MODULE_ROUTES = {
  purchase_master: PURCHASE_ROUTES.PURCHASE_MASTER,
  purchase_shortage: PURCHASE_ROUTES.PURCHASE_SHORTAGE,
  purchase_bop_shortage: PURCHASE_ROUTES.PURCHASE_BOP_SHORTAGE,
  purchase_rm_shortage: PURCHASE_ROUTES.PURCHASE_RM_SHORTAGE,
  purchase_activity_logs: PURCHASE_ROUTES.PURCHASE_ACTIVITY_LOGS,
};

const PRODUCTION_MODULE_ROUTES = {
  production_master: PRODUCTION_ROUTES.PRODUCTION_MASTER,
  production_location_master: PRODUCTION_ROUTES.PRODUCTION_LOCATION_MASTER,
  production_shortage: PRODUCTION_ROUTES.PRODUCTION_JOB_CARD,
  production_job_card: PRODUCTION_ROUTES.PRODUCTION_JOB_CARD,
  production_sequence: PRODUCTION_ROUTES.PRODUCTION_JOB_CARD_BOARD,
  production_table: PRODUCTION_ROUTES.PRODUCTION_PLANNING_TABLE,
  production_manpower: PRODUCTION_ROUTES.PRODUCTION_JOB_CARD_CALENDAR,
  production_entry: PRODUCTION_ROUTES.PRODUCTION_ENTRY,
  entry: PRODUCTION_ROUTES.PRODUCTION_ENTRY,
  production_bin_manage: PRODUCTION_ROUTES.PRODUCTION_BIN_MANAGE,
  production_tooling: PRODUCTION_ROUTES.PRODUCTION_TOOLING,
  production_activity_logs: PRODUCTION_ROUTES.PRODUCTION_ACTIVITY_LOGS,
};

const CRM_MODULE_ROUTES = {
  crm_customer_master: CRM_ROUTES.CRM_CUSTOMER_MASTER,
  crm_customer_item_code: CRM_ROUTES.CRM_CUSTOMER_ITEM_CODE,
  crm_contact_master: CRM_ROUTES.CRM_CONTACT_MASTER,
  crm_schedule_planning: CRM_ROUTES.CRM_SCHEDULE_PLANNING,
  crm_activity_logs: CRM_ROUTES.CRM_ACTIVITY_LOGS,
};

function moduleRouteMap(appType) {
  const app = String(appType ?? "").trim().toLowerCase();
  if (app === "rmstore") return RMSTORE_MODULE_ROUTES;
  if (app === "ims") return IMS_MODULE_ROUTES;
  if (app === "task") return TASK_MODULE_ROUTES;
  if (app === "hrms") return HRMS_MODULE_ROUTES;
  if (app === "purchase") return PURCHASE_MODULE_ROUTES;
  if (app === "production") return PRODUCTION_MODULE_ROUTES;
  if (app === "crm") return CRM_MODULE_ROUTES;
  return null;
}

export function resolveActivityLogEntityHref(appType, module) {
  const key = normalizeActivityModuleKey(module);
  return moduleRouteMap(appType)?.[key] ?? null;
}
