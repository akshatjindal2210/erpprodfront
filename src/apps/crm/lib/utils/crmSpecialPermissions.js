function parseSpecialPermissions(user) {
  if (!user?.special_permissions) return {};
  if (typeof user.special_permissions === "string") {
    try {
      return JSON.parse(user.special_permissions);
    } catch {
      return {};
    }
  }
  return user.special_permissions;
}

function userRole(user, role) {
  return String(role || user?.type || user?.role || "").toLowerCase().trim();
}

export function isCrmAdminUser(user, role) {
  const value = userRole(user, role);
  return value === "super_admin" || value === "super admin" || value === "admin";
}

export function isSalesDepartmentUser(user) {
  const dept = user?.department;
  const name = String((typeof dept === "object" && dept != null ? dept.name : dept) || user?.department_name || "")
    .trim()
    .toLowerCase();
  return name === "sales" || name.includes("sales");
}

export function salesKey(value) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function crmNameMatchesUser(user, name) {
  const value = salesKey(name);
  if (!value) return false;
  return [user?.name, user?.username, user?.display_name]
    .map(salesKey)
    .filter(Boolean)
    .some((key) => key === value);
}

export function isCrmPersonUser(user, salesPersonNames) {
  return (salesPersonNames || []).some((name) => crmNameMatchesUser(user, name));
}

export function canUpdateContactCompany(user, role, contact) {
  if (isCrmAdminUser(user, role)) return true;
  return crmNameMatchesUser(user, contact?.spname);
}

/** True: see every salesperson row. Off: sales department or CRM person sees only own. Other users see all. Admin always true. */
export function canViewAllSalesContacts(user, role, salesPersonNames) {
  if (isCrmAdminUser(user, role)) return true;
  if (parseSpecialPermissions(user)?.crm?.all_sales_contacts) return true;
  if (isSalesDepartmentUser(user)) return false;
  if (salesPersonNames && isCrmPersonUser(user, salesPersonNames)) return false;
  return true;
}
