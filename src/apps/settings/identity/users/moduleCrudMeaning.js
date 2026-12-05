/**
 * Permission dictionary — module CRUD meaning + where it connects.
 * Source for Admin Console → Permission Dictionary (Super Admin only).
 *
 * When you remap a screen (e.g. Add → Start), update the entry here +
 * `frontend/readme/module-flow/production/module-crud-meaning.md`.
 */

import { IMS_SPECIAL_PERMS, RMSTORE_SPECIAL_PERMS, HRMS_SPECIAL_PERMS, PRODUCTION_SPECIAL_PERMS } from "./specialPermissions.ui";
import { APP_META, MODULES } from "@/config/portalModules.data";
import { PORTAL_APP_GROUPS } from "@/config/portalNavRegistry";

/** Standard meaning when a module is not remapped. */
export const DEFAULT_CRUD_FLAGS = {
  view: "Open / list the screen",
  add: "Create new record",
  edit: "Change existing record",
  delete: "Delete / remove record",
  authorize: "Approve / authorize",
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
    module: "invoice_receiving",
    app: "ims",
    label: "Invoice Receiving",
    screen: "IMS → Invoice Receiving (Pending / Register)",
    route: "/ims/dashboard/invoice-receiving",
    connected: ["Gate Entry (OUT)", "documents / receiving attachments"],
    flags: {
      view: "Open Pending / Register list",
      add: "New — first receive (Pending)",
      edit: "Edit file / remarks (after receive)",
      delete: "Clear receiving → return to Pending",
      authorize: "Approve received bill",
    },
    note: "Add and Edit are separate. Add alone must not show the Edit action.",
  },
  {
    module: "production_sequence",
    app: "production",
    label: "Production Sequence",
    screen: "Production → Planning → Sequence (Board)",
    route: "/production/dashboard/production-planning/board",
    connected: ["prod_plan", "prod_plan_log", "Maintain Job Card", "Manpower"],
    flags: {
      view: "Open Board",
      add: "Start · Complete",
      edit: "Hold · Extend · move / reorder",
      delete: "Register Delete = step back one stage",
      authorize: "Accept / Reject Hold·Extend (+ Approve on save)",
    },
    note: "FIFO required; prior stage must be Complete. Only Super Admin may skip the PE quantity gate.",
  },
  {
    module: "production_manpower",
    app: "production",
    label: "Production Manpower",
    screen: "Production → Planning → Manpower",
    route: "/production/dashboard/production-planning/calendar",
    connected: ["prod_plan_mp", "Sequence", "special: calendar_mp_today"],
    flags: {
      view: "Open calendar",
      add: "New manpower slot",
      edit: "Change manpower",
      delete: "Remove segment",
      authorize: "— not used",
    },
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
    flags: {
      view: "View plan lines",
      add: "— not used (create JC on Maintain Job Card)",
      edit: "Edit plan line",
      delete: "Delete plan line",
      authorize: "— not used",
    },
    note: "New JC and Approve are handled on Maintain Job Card and Sequence.",
  },
  {
    module: "production_job_card",
    app: "production",
    label: "Maintain Job Card",
    screen: "Production → Maintain Job Card",
    route: "/production/dashboard/job-card",
    connected: ["prod_jc", "prod_plan", "ims_shortage", "Sequence", "special: jc_create_duplicate"],
    flags: {
      view: "Open list / drawer",
      add: "New JC / Accept stub",
      edit: "Change numbered JC",
      delete: "Delete / Cancelled → Pending",
      authorize: "Approve JC (appears on Board)",
    },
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
    flags: {
      view: "Open PE list",
      add: "New PE",
      edit: "Edit PE (approval included here)",
      delete: "Delete PE",
      authorize: "— not used (approve via Edit)",
    },
    note: "Authorize may be granted on the user, but PE has no separate Approve button.",
    specialKeys: ["production.pe_completed_jc"],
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
  "hrms.gate_pass_supervisor": "HRMS → Gate Pass",
  "production.jc_create_duplicate": "Production → Maintain Job Card",
  "production.calendar_mp_today": "Production → Manpower",
  "production.pe_completed_jc": "Production → Production Entry",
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
