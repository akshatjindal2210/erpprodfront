/**
 * CL Task assignee helpers.
 * One master stores department / designation / person / attribute scope.
 * Backend resolves people when spawning Due instances (not at create time as N masters).
 */

/** User is assignable when status is missing or explicitly active. */
export function isActiveTaskUser(user) {
  if (!user) return false;
  const status = String(user.status ?? user.user_status ?? "").toLowerCase();
  if (!status) return true;
  return status === "active";
}

function userDeptId(user) {
  return user?.department?.id ?? user?.department_id ?? null;
}

function userDesigId(user) {
  return user?.designation?.id ?? user?.designation_id ?? null;
}

function userAttrIds(user) {
  if (!Array.isArray(user?.attribute_ids)) return [];
  return user.attribute_ids.map(Number).filter((n) => Number.isFinite(n) && n > 0);
}

function userRole(user) {
  return String(user?.type || user?.role || "").toLowerCase();
}

function uniqueUsers(list) {
  const seen = new Set();
  const unique = [];
  for (const u of list) {
    const id = String(u.id);
    if (seen.has(id)) continue;
    seen.add(id);
    unique.push(u);
  }
  return unique;
}

/** Active users matching every filter that is filled. Empty filters are ignored. */
export function filterAudienceUsers({
  departmentId,
  designationIds = [],
  assignedAttributeIds = [],
  roleType = "",
  users = [],
}) {
  const desigSet = new Set((designationIds || []).map(String).filter(Boolean));
  const attrSet = new Set((assignedAttributeIds || []).map(Number).filter((n) => Number.isFinite(n) && n > 0));
  const role = String(roleType || "").toLowerCase();
  return users.filter(isActiveTaskUser).filter((u) => {
    if (departmentId && Number(userDeptId(u)) !== Number(departmentId)) return false;
    if (desigSet.size && !desigSet.has(String(userDesigId(u) ?? ""))) return false;
    if (attrSet.size && !userAttrIds(u).some((id) => attrSet.has(id))) return false;
    if (role && userRole(u) !== role) return false;
    return true;
  });
}

/**
 * Resolve assignees. Direct users win. Otherwise every filled filter is applied together.
 * @returns {{ users: object[], error?: string }}
 */
export function resolveAssigneeUsers({
  departmentId,
  designationIds = [],
  assignedUserIds = [],
  assignedAttributeIds = [],
  roleType = "",
  users = [],
}) {
  const picked = [...new Set((assignedUserIds || []).map(String).filter(Boolean))];
  const hasDept = !!departmentId;
  const hasDesig = (designationIds || []).some(Boolean);
  const hasAttr = (assignedAttributeIds || []).some((id) => Number(id) > 0);
  const hasRole = !!roleType;
  const pool = filterAudienceUsers({
    departmentId,
    designationIds,
    assignedAttributeIds,
    roleType,
    users,
  });

  if (picked.length) {
    const matched = uniqueUsers(pool.filter((u) => picked.includes(String(u.id))));
    if (!matched.length) {
      return { users: [], error: "No active users match the selected person(s)" };
    }
    return { users: matched };
  }

  if (!hasDept && !hasDesig && !hasAttr && !hasRole) {
    return { users: [], error: "Select department, designation, attribute, role, or a user" };
  }

  const matched = uniqueUsers(pool);
  if (!matched.length) {
    return { users: [], error: "No active users match this selection" };
  }
  return { users: matched };
}

/** Per-person fields to append onto existing CL create/update FormData keys. */
export function personAssignmentFields(user, fallbackDepartmentId = "") {
  const deptId = userDeptId(user) ?? fallbackDepartmentId;
  const desigId = userDesigId(user);
  return {
    person_id: String(user.id),
    department_id: deptId != null && deptId !== "" ? String(deptId) : "",
    designation_id: desigId != null && desigId !== "" ? String(desigId) : "",
  };
}
