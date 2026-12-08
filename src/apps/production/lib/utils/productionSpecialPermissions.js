function parseSpecialPermissions(raw) {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return raw;
}

export function parseProductionSpecialPermissions(user) {
  return parseSpecialPermissions(user?.special_permissions)?.production || {};
}

export function isProductionSuperAdmin(user, authRole = null) {
  const type = String(user?.type || "").toLowerCase();
  const role = String(authRole ?? user?.role ?? "").toLowerCase();
  return type === "super_admin" || role === "super_admin";
}

export function canCreateDuplicateJc(user, authRole = null) {
  if (isProductionSuperAdmin(user, authRole)) return true;
  const perms = parseProductionSpecialPermissions(user);
  return Boolean(perms?.jc_create_duplicate || perms?.jc_force_new);
}

export function canForceNewJc(user, authRole = null) {
  if (isProductionSuperAdmin(user, authRole)) return true;
  const perms = parseProductionSpecialPermissions(user);
  return Boolean(perms?.jc_create_duplicate || perms?.jc_force_new);
}

/** Special: edit/delete calendar MP on today (+ running shift). Super admin always. */
export function canEditCalendarMpToday(user, authRole = null) {
  if (isProductionSuperAdmin(user, authRole)) return true;
  const perms = parseProductionSpecialPermissions(user);
  return Boolean(perms?.calendar_mp_today);
}

/**
 * Special: last completed JC on Production Entry (green).
 * Normal Add = running only. This special = running + last completed. Super admin always.
 */
export function canPeCompletedJc(user, authRole = null) {
  if (isProductionSuperAdmin(user, authRole)) return true;
  const perms = parseProductionSpecialPermissions(user);
  return Boolean(perms?.pe_completed_jc);
}

/**
 * Calendar MP mutate by date:
 *   · super_admin → past + today + future
 *   · calendar_mp_today → today + future
 *   · others → future only
 */
export function canMutateCalendarMpDate(user, authRole, dateYmd, todayYmd) {
  if (isProductionSuperAdmin(user, authRole)) return true;
  const day = String(dateYmd || "").slice(0, 10);
  const today = String(todayYmd || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return false;
  if (day > today) return true;
  if (day === today) return canEditCalendarMpToday(user, authRole);
  return false;
}
