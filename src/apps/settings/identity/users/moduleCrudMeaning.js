/**
 * Permission dictionary — module CRUD meaning + where it connects.
 * Source for Admin Console → Permission Dictionary (Super Admin only).
 *
 * When you remap a screen (e.g. Add → Start), update the entry here +
 * `frontend/readme/module-flow/production/module-crud-meaning.md`.
 */

import { IMS_SPECIAL_PERMS, RMSTORE_SPECIAL_PERMS, HRMS_SPECIAL_PERMS, PRODUCTION_SPECIAL_PERMS, CRM_SPECIAL_PERMS } from "./specialPermissions.ui";
import { APP_META, MODULES } from "@/config/portalModules.data";
import { PORTAL_APP_GROUPS } from "@/config/portalNavRegistry";

/** Standard meaning when a module is not remapped. */
export const DEFAULT_CRUD_FLAGS = {
  view: "View",
  add: "Add",
  edit: "Edit",
  delete: "Delete",
  authorize: "Approve",
};

/** @typedef {{ view?: string, add?: string, edit?: string, delete?: string, authorize?: string }} CrudFlags */

/**
 * @typedef {object} ModulePermEntry
 * @property {string} module          mst_modules.name
 * @property {string} app             portal app key
 * @property {string} label           UI module label
 * @property {string} screen          where user opens it
 * @property {string} [route]         app path (optional)
 * @property {string[]} [connected]   related screens / tables
 * @property {CrudFlags} flags
 * @property {string} [note]
 * @property {string[]} [specialKeys] related special_permissions keys (app.local)
 */

/** @type {ModulePermEntry[]} */
export const MODULE_PERM_DICTIONARY = [
  {
    module: "product_master",
    app: "ims",
    label: "Product Master",
    screen: "IMS → Masters → Product Master",
    route: "/ims/dashboard/master/product-master",
    connected: ["ERP item master"],
    flags: { view: "View", add: "— not used", edit: "— not used", delete: "— not used", authorize: "— not used" },
    note: "Read-only list. Add / Edit / Delete / Approve are not built.",
  },
  {
    module: "purchase_master",
    app: "purchase",
    label: "Product Master",
    screen: "Purchase → Masters → Product Master",
    route: "/purchase/dashboard/master",
    connected: ["ERP item master"],
    flags: { view: "View", add: "— not used", edit: "— not used", delete: "— not used", authorize: "— not used" },
    note: "Read-only list. Add / Edit / Delete / Approve are not built.",
  },
  {
    module: "purchase_rm_shortage",
    app: "purchase",
    label: "RM Shortage",
    screen: "Purchase → RM Shortage",
    route: "/purchase/dashboard/rm-shortage",
    connected: ["pur_rm_shortage", "Maintain Job Card Accept"],
    flags: { view: "View", add: "— not used", edit: "— not used", delete: "Delete after Accept or Reject", authorize: "Accept / Reject" },
    note: "Rows come from Production Accept. Add and Edit are not used. Delete removes the row from the table after Accept or Reject.",
  },
  {
    module: "production_master",
    app: "production",
    label: "Product Master",
    screen: "Production → Masters → Product Master",
    route: "/production/dashboard/master",
    connected: ["ERP item master"],
    flags: { view: "View", add: "— not used", edit: "— not used", delete: "— not used", authorize: "— not used" },
    note: "Read-only list. Add / Edit / Delete / Approve are not built.",
  },
  {
    module: "customer_master",
    app: "ims",
    label: "Customer Master",
    screen: "IMS → Masters → Customer Master",
    route: "/ims/dashboard/master/customer-master",
    connected: ["CRM Customer Master", "ERP cust"],
    flags: { view: "View", add: "— not used", edit: "— not used", delete: "— not used", authorize: "— not used" },
    note: "Read-only list. Same data as CRM Customer Master.",
  },
  {
    module: "customer_item_code",
    app: "ims",
    label: "Customer Item Code",
    screen: "IMS → Masters → Customer Item Code",
    route: "/ims/dashboard/master/customer-item-code",
    connected: ["CRM Customer Item Code", "ERP custcode"],
    flags: { view: "View", add: "— not used", edit: "— not used", delete: "— not used", authorize: "— not used" },
    note: "Read-only list. Same data as CRM Customer Item Code.",
  },
  {
    module: "schedule_planning",
    app: "ims",
    label: "Schedule Planning",
    screen: "IMS → Schedule Planning",
    route: "/ims/dashboard/schedule-planning",
    connected: ["CRM Schedule Planning", "ims_schedule_plan"],
    flags: { view: "View", add: "Plan / Reject / Complete", edit: "— not used", delete: "Delete", authorize: "Hold / Ready / Shortage" },
    note: "Same schedule rows as CRM Schedule Planning. Edit is not used.",
  },
  {
    module: "crm_customer_master",
    app: "crm",
    label: "Customer Master",
    screen: "CRM → Masters → Customer Master",
    route: "/crm/dashboard/master/customer-master",
    connected: ["IMS Customer Master", "ERP cust"],
    flags: { view: "View", add: "— not used", edit: "— not used", delete: "— not used", authorize: "— not used" },
    note: "Read-only list. Same data as IMS Customer Master.",
  },
  {
    module: "crm_customer_item_code",
    app: "crm",
    label: "Customer Item Code",
    screen: "CRM → Masters → Customer Item Code",
    route: "/crm/dashboard/master/customer-item-code",
    connected: ["IMS Customer Item Code", "ERP custcode"],
    flags: { view: "View", add: "— not used", edit: "— not used", delete: "— not used", authorize: "— not used" },
    note: "Read-only list. Same data as IMS Customer Item Code.",
  },
  {
    module: "crm_contact_master",
    app: "crm",
    label: "Contact Master",
    screen: "CRM → Masters → Contact Master",
    route: "/crm/dashboard/master/contact-master",
    connected: ["crm_contact_master", "crm_contact_master_history"],
    flags: { view: "View", add: "Add", edit: "Edit", delete: "Hard delete", authorize: "— not used" },
    note: "CRM contacts. Approval is not used. Delete removes the row. Company update is admin and super admin only. Special All Sales Contacts shows every salesperson; off shows only this user's CRM person.",
    specialKeys: ["crm.all_sales_contacts"],
  },
  {
    module: "crm_schedule_planning",
    app: "crm",
    label: "Schedule Planning",
    screen: "CRM → Schedule Planning",
    route: "/crm/dashboard/schedule-planning",
    connected: ["IMS Schedule Planning", "ims_schedule_plan"],
    flags: { view: "View", add: "Plan / Reject / Complete", edit: "— not used", delete: "Delete", authorize: "Hold / Ready / Shortage" },
    note: "Same schedule rows as IMS Schedule Planning.",
  },
  {
    module: "crm_activity_logs",
    app: "crm",
    label: "Activity Logs",
    screen: "CRM → Logs → Activity Logs",
    route: "/crm/dashboard/logs",
    connected: ["mst_activity_logs"],
    flags: { view: "View", add: "— not used", edit: "— not used", delete: "— not used", authorize: "— not used" },
    note: "Read-only CRM activity. Same page as other apps.",
  },
  {
    module: "production_sequence",
    app: "production",
    label: "Production Sequence",
    screen: "Production → Planning → Sequence (Board)",
    route: "/production/dashboard/production-planning/board",
    connected: ["prod_plan", "prod_plan_log", "Maintain Job Card", "Manpower"],
    flags: { ...DEFAULT_CRUD_FLAGS },
    note: "FIFO required; prior stage must be Complete. Only Super Admin may skip the PE quantity gate.",
  },
  {
    module: "production_manpower",
    app: "production",
    label: "Production Manpower",
    screen: "Production → Planning → Manpower",
    route: "/production/dashboard/production-planning/calendar",
    connected: ["prod_plan_mp", "Sequence", "special: calendar_mp_today"],
    flags: { ...DEFAULT_CRUD_FLAGS, authorize: "— not used" },
    note: "Today / running shift requires special Calendar MP Today (or Super Admin).",
    specialKeys: ["production.calendar_mp_today"],
  },
  {
    module: "production_table",
    app: "production",
    label: "Production Table",
    screen: "Production → Planning → Table",
    route: "/production/dashboard/production-planning/table",
    connected: ["prod_plan", "Maintain Job Card", "Sequence"],
    flags: { ...DEFAULT_CRUD_FLAGS, add: "— not used", authorize: "— not used" },
    note: "New JC and Approve are handled on Maintain Job Card and Sequence.",
  },
  {
    module: "production_job_card",
    app: "production",
    label: "Maintain Job Card",
    screen: "Production → Maintain Job Card",
    route: "/production/dashboard/job-card",
    connected: ["prod_jc", "prod_plan", "ims_shortage", "Sequence", "special: jc_create_duplicate"],
    flags: { ...DEFAULT_CRUD_FLAGS },
    note: "Duplicate / Force New requires special JC Duplicate (or Super Admin).",
    specialKeys: ["production.jc_create_duplicate"],
  },
  {
    module: "production_entry",
    app: "production",
    label: "Production Entry",
    screen: "Production → Production Entry",
    route: "/production/dashboard/production-entry",
    connected: ["prod_entry", "bins", "special: pe_completed_jc"],
    flags: { ...DEFAULT_CRUD_FLAGS, authorize: "— not used" },
    note: "Add = running JC only. Special pe_completed_jc = running + last completed (green). Authorize may be granted, but PE has no separate Approve button.",
    specialKeys: ["production.pe_completed_jc"],
  },
  {
    module: "app_configuration",
    app: "core",
    label: "Application Configuration",
    screen: "Admin Console → Application Configuration",
    route: "/settings/app-configuration",
    connected: ["ims_app_config", "Website Sync"],
    flags: {
      view: "Open and read settings",
      add: "— not used",
      edit: "Save settings, shortcuts, and Website Sync",
      delete: "— not used",
      authorize: "— not used",
    },
    note: "Super admin always has access. A user needs Admin Console access and Application Configuration View to open the page. Edit is required to save.",
  },
];

/** Where-used only for PD page — do not change specialPermissions.ui.js labels/desc. */
const SPECIAL_USE = {
  "ims.inventory_out": "IMS → Store Out",
  "ims.inventory_approve": "IMS → Store Out (inventory-out)",
  "ims.direct_forwarding_note": "IMS → Forwarding Note → New",
  "ims.manage_forwarding_bill": "IMS → Forwarding Note → Item-wise",
  "ims.packing_deviation": "IMS → Packing Entry",
  "rmstore.type_spec_values": "RM Store → Spec Master",
  "rmstore.issue_rm_mapped": "RM Store → Issue Request",
  "rmstore.in_process_rejection": "RM Store → In-Process Request",
  "rmstore.qc_extra_spec": "RM Store → QC Check",
  "hrms.gate_pass_supervisor": "HRMS → Gate Pass",
  "production.jc_create_duplicate": "Production → Maintain Job Card",
  "production.calendar_mp_today": "Production → Manpower",
  "production.pe_completed_jc": "Production → Production Entry",
  "crm.all_sales_contacts": "CRM → Contact Master",
  "task.verification_user_id": "Task → CL assign",
};

/** label + desc = same as Users Special Permissions UI */
function mapSpecialItems(appPrefix, list) {
  return list.map((p) => {
    const key = `${appPrefix}.${p.key}`;
    return {
      key,
      label: p.label,
      desc: p.desc,
      use: SPECIAL_USE[key] || "",
    };
  });
}

/** Special permissions grouped for the dictionary page. */
export const SPECIAL_PERM_DICTIONARY = [
  {
    app: "ims",
    appLabel: "IMS",
    where: "Users → Edit → IMS → Special Permissions",
    items: mapSpecialItems("ims", IMS_SPECIAL_PERMS),
  },
  {
    app: "rmstore",
    appLabel: "RM Store",
    where: "Users → Edit → RM Store → Special Permissions",
    items: mapSpecialItems("rmstore", RMSTORE_SPECIAL_PERMS),
  },
  {
    app: "hrms",
    appLabel: "HRMS",
    where: "Users → Edit → HRMS → Special Permissions",
    items: mapSpecialItems("hrms", HRMS_SPECIAL_PERMS),
  },
  {
    app: "production",
    appLabel: "Production",
    where: "Users → Edit → Production → Special Permissions",
    items: mapSpecialItems("production", PRODUCTION_SPECIAL_PERMS),
  },
  {
    app: "crm",
    appLabel: "CRM",
    where: "Users → Edit → CRM → Special Permissions",
    items: mapSpecialItems("crm", CRM_SPECIAL_PERMS),
  },
  {
    app: "task",
    appLabel: "Task",
    where: "Users → Edit → Task → Special Permissions",
    items: [
      {
        key: "task.verification_user_id",
        label: "CL Verification Person",
        desc: "Default person who verifies this user's CL tasks. Cannot be the same as this user.",
        use: SPECIAL_USE["task.verification_user_id"],
      },
    ],
  },
];

export const DICTIONARY_APP_TABS = [
  { id: "all", label: "All apps" },
  { id: "production", label: "Production" },
  { id: "ims", label: "IMS" },
  { id: "rmstore", label: "RM Store" },
  { id: "hrms", label: "HRMS" },
  { id: "task", label: "Task" },
  { id: "purchase", label: "Purchase" },
  { id: "engineering", label: "Engineering" },
  { id: "crm", label: "CRM" },
  { id: "core", label: "Admin" },
  { id: "special", label: "Special only" },
];

const REMAP_BY_MODULE = Object.fromEntries(MODULE_PERM_DICTIONARY.map((e) => [e.module, e]));

/**
 * Full catalogue: every portal module + remapped details when present.
 * @returns {ModulePermEntry[]}
 */
export function buildFullModuleDictionary() {
  const out = [];
  for (const [app, list] of Object.entries(MODULES || {})) {
    for (const m of list || []) {
      const slug = String(m.name || "").trim();
      if (!slug) continue;
      const remap = REMAP_BY_MODULE[slug];
      if (remap) {
        out.push({ ...remap, remapped: true });
      } else {
        out.push({
          module: slug,
          app,
          label: m.label || slug,
          screen: `${APP_META[app]?.label || app} → ${m.label || slug}`,
          connected: [],
          flags: { ...DEFAULT_CRUD_FLAGS },
          note: "Standard CRUD — flags mean create / change / delete / approve as labelled.",
          remapped: false,
        });
      }
    }
  }
  // Remapped entries whose slug is missing from MODULES (should not happen)
  for (const e of MODULE_PERM_DICTIONARY) {
    if (!out.some((x) => x.module === e.module)) out.push({ ...e, remapped: true });
  }
  return out;
}

/**
 * Merge static dictionary + live DB modules + nav usage.
 * @param {object[]} dbModules rows from modules list API
 * @param {Set<string>} navSlugs lowercase module names in sidebars
 */
export function mergeDictionaryWithLive(dbModules = [], navSlugs = new Set()) {
  const byName = new Map();
  for (const row of dbModules || []) {
    const name = String(row?.name ?? "")
      .trim()
      .toLowerCase();
    if (!name) continue;
    byName.set(name, row);
  }

  const base = buildFullModuleDictionary();
  const seen = new Set();

  const enriched = base.map((e) => {
    const key = String(e.module).toLowerCase();
    seen.add(key);
    const db = byName.get(key);
    const dbActive = db
      ? db.is_active === true || db.is_active === 1 || String(db.is_active ?? "") === "1"
      : null; // null = not in DB
    const inNav = navSlugs.has(key);
    let usage = "active";
    if (dbActive === false) usage = "inactive";
    else if (dbActive === null) usage = "missing_db";
    else if (!inNav) usage = "not_in_nav";

    return {
      ...e,
      label: e.label || db?.label || e.module,
      dbId: db?.id ?? null,
      dbActive,
      inNav,
      usage,
      usageLabel:
        usage === "active"
          ? "Active · in sidebar"
          : usage === "inactive"
            ? "Inactive in database"
            : usage === "not_in_nav"
              ? "Active in database · not in sidebar"
              : "In portal catalogue · missing from database",
    };
  });

  // DB-only rows not in portal MODULES (orphan / legacy)
  for (const [name, db] of byName) {
    if (seen.has(name)) continue;
    // skip app-gate rows like app_ims if present
    if (name.startsWith("app_")) continue;
    const app = String(db.app_type || "core")
      .trim()
      .toLowerCase();
    const dbActive =
      db.is_active === true || db.is_active === 1 || String(db.is_active ?? "") === "1";
    enriched.push({
      module: name,
      app,
      label: db.label || name,
      screen: `${APP_META[app]?.label || app} → ${db.label || name}`,
      connected: [],
      flags: { ...DEFAULT_CRUD_FLAGS },
      note: "Present in the database but not in the portal MODULES seed — likely legacy or unused.",
      remapped: false,
      dbId: db.id,
      dbActive,
      inNav: navSlugs.has(name),
      usage: dbActive ? (navSlugs.has(name) ? "orphan_portal" : "orphan_unused") : "inactive",
      usageLabel: !dbActive
        ? "Inactive · database only (not in portal seed)"
        : navSlugs.has(name)
          ? "In database and sidebar · missing portal seed"
          : "Database only · not in portal seed",
    });
  }

  return enriched;
}

/** Sidebar module slugs — for On / Unused. */
function walkNav(items, out) {
  for (const item of items || []) {
    if (item?.module) out.add(String(item.module).trim().toLowerCase());
    if (item?.subItems?.length) walkNav(item.subItems, out);
  }
}

let _navCache = null;
export function getNavModuleSlugs() {
  if (!_navCache) {
    const out = new Set();
    for (const g of PORTAL_APP_GROUPS || []) walkNav(g.registry, out);
    _navCache = out;
  }
  return _navCache;
}
