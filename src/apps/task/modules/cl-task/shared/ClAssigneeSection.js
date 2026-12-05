"use client";

import SearchableSelect from "../../../lib/ui/common/SearchableSelect";
import { ROLE_LABELS, TYPES } from "@/ui/common/Constants";
import { ClFormLabel, ClFormHint } from "./clTaskFormUi";
import { filterAudienceUsers, resolveAssigneeUsers } from "./clTaskAssignee";

const ROLE_OPTIONS = [
  { id: "", name: "All" },
  ...TYPES.map((id) => ({ id, name: ROLE_LABELS[id] || id })),
];

/**
 * Assign step — same filters as Send To, applied together.
 * Department, designation, attribute, role, then a direct user pick.
 */
export default function ClAssigneeSection({
  form,
  errors,
  departments = [],
  designations = [],
  users = [],
  attributes = [],
  isClone = false,
  onChange,
}) {
  const designationOptions = [
    { id: "", name: "All" },
    ...designations.filter((d) => d?.id != null && d.id !== ""),
  ];
  const selectedDesignationId =
    (form.designation_ids || [])[0] != null && (form.designation_ids || [])[0] !== ""
      ? String(form.designation_ids[0])
      : form.designation_id
        ? String(form.designation_id)
        : "";

  const audience = {
    departmentId: form.department_id,
    designationIds: form.designation_ids,
    assignedAttributeIds: form.assigned_attribute_ids,
    roleType: form.role_type,
    users,
  };
  const personOptions = filterAudienceUsers(audience);
  const allowedIds = new Set(personOptions.map((u) => String(u.id)));
  const selectedUserIds = (form.assigned_user_ids || []).filter((id) => allowedIds.has(String(id)));

  const matchPreview = resolveAssigneeUsers({
    ...audience,
    assignedUserIds: selectedUserIds,
  });
  const matchCount = matchPreview?.users?.length ?? 0;
  const hasAnyFilter =
    !!form.department_id ||
    !!(form.designation_ids || []).filter(Boolean).length ||
    !!(form.assigned_attribute_ids || []).length ||
    !!form.role_type ||
    selectedUserIds.length > 0;

  const patch = (next) => {
    const merged = { ...form, ...next };
    const stillAllowed = new Set(
      filterAudienceUsers({
        departmentId: merged.department_id,
        designationIds: merged.designation_ids,
        assignedAttributeIds: merged.assigned_attribute_ids,
        roleType: merged.role_type,
        users,
      }).map((u) => String(u.id)),
    );
    const userIds = (next.assigned_user_ids != null ? next.assigned_user_ids : form.assigned_user_ids || [])
      .map(String)
      .filter((id) => stillAllowed.has(id));
    onChange({
      ...next,
      assigned_user_ids: userIds,
      person_id: userIds[0] || "",
    });
  };

  return (
    <div className="space-y-3">
      <div>
        <ClFormLabel required>Assign by</ClFormLabel>
        <ClFormHint>Fill any combination. Direct user pick limits the list to those people.</ClFormHint>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <SearchableSelect
          label="Department"
          options={[{ id: "", name: "All" }, ...departments]}
          value={form.department_id || ""}
          onChange={(id) => patch({ department_id: id || "" })}
          placeholder="All"
          clearable
          error={errors.department_id}
        />
        <SearchableSelect
          label="Designation"
          options={designationOptions}
          value={selectedDesignationId}
          onChange={(id) => {
            const sid = id != null && id !== "" ? String(id) : "";
            patch({ designation_id: sid, designation_ids: sid ? [sid] : [] });
          }}
          placeholder="All"
          clearable
          error={errors.designation_ids || errors.designation_id}
        />
        <SearchableSelect
          label="Attribute"
          options={attributes}
          value={(form.assigned_attribute_ids || []).map(String)}
          onChange={(val) => {
            const ids = Array.isArray(val)
              ? val.map(Number).filter((n) => Number.isFinite(n) && n > 0)
              : [];
            patch({ assigned_attribute_ids: ids });
          }}
          placeholder="All"
          isMulti
          compactMulti
          clearable
          error={errors.assigned_attribute_ids}
        />
        <SearchableSelect
          label="Role / Type"
          options={ROLE_OPTIONS}
          value={form.role_type || ""}
          onChange={(id) => patch({ role_type: id || "" })}
          placeholder="All"
          clearable
          error={errors.role_type}
        />
        <div className="sm:col-span-2">
          <SearchableSelect
            label="User"
            options={personOptions}
            value={selectedUserIds}
            onChange={(val) => {
              const ids = Array.isArray(val) ? val.map(String) : [];
              patch({ assigned_user_ids: ids, person_id: ids[0] || "" });
            }}
            placeholder={isClone ? "Select user(s)" : "All matching users"}
            isMulti
            compactMulti
            clearable
            error={errors.person_id || errors.assigned_user_ids}
          />
        </div>
      </div>

      {hasAnyFilter ? (
        <p className={`text-xs font-medium ml-1 ${matchCount ? "text-indigo-600" : "text-amber-600"}`}>
          {matchCount
            ? `1 CL Task · ${matchCount} assignee${matchCount === 1 ? "" : "s"}.`
            : matchPreview?.error || "No matching active users."}
        </p>
      ) : null}
    </div>
  );
}
