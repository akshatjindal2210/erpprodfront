# Notifications — Send To "Record User"

Send a module notification to the **user named on the saved entry**, instead of a fixed list.

Examples:
- **Inventory Audit** created by anyone → each **assigned user** gets a message with **their own locations** (Sagar: C3, C5 · Ram: A3, E7).
- **New user** created → a welcome message to **that new user** (WhatsApp works before their first login).
- **Any module** → the creator, approver, requester, etc. of that entry.

Added: 11 Dec 2026 (v5.2.14).

---

## 1. How to use (Settings → Notifications)

1. Open or add a template for the module and trigger (Add / Edit / Approve / Delete).
2. In **Send To**, pick one or more fields in **Record User** (next to **User**), e.g. `assigned_user_id`, `created_by`, `approved_by`, `username`.
   - The list shows the module's table fields. Any other field name (nested too) can be typed: the dropdown offers **"Use field: …"**.
3. Other Send To options and **Conditions** still work as before. A user who matches twice gets the message once.
4. In the message, the usual variables work. Audit templates also get `{{my_locations}}` and `{{my_location_count}}`.

**Example — Inventory Audit (Add + Approve, Record User: `assigned_user_id`)**

```
Hi {{user_name}},
{{actor_name}} created Inventory Audit #{{record_id}} for you.
Your locations ({{my_location_count}}): {{my_locations}}
Date: {{start_date}} to {{end_date}}
```

**Example — Users (Add, Record User: `username`, WhatsApp on)**

```
Hi {{user_name}}, welcome! Your username: {{username}}
```

> An entry saved with **Active** on is logged as **Approve**, not Add. Tick **both Add and Approve** in one template so the message goes either way.

---

## 2. How it works

```
Entry saved → activity log → module notify
  record = log details + record + responseData (merged)
  for each Record User field: collect every value anywhere in the record
      (any depth, lists too; rows with is_active = false are skipped)
  values → active users   (number = user id, text = username or name)
  + users from the other Send To options (no duplicates)
  → one message per user (+ that user's own variables, if the module has them)
```

### Where the field list comes from

| Source | What |
|--------|------|
| Module's main table columns | Every column of the module's table (`record_variables_by_module`). |
| `RECORD_USER_EXTRAS[module].fields` | Fields that are **not** in the main table but are inside the saved record. Example: audit `assigned_user_id` lives in the **locations** table (`ims_audit_locations`), not in `ims_audit_master`, so it is added here. |
| Typed by the user | Any field name, via "Use field: …". |

### Per-user variables

`RECORD_USER_EXTRAS[module].vars(record)` returns `{ [userId]: { …vars } }`, used only for that user.

| Module | Variables | Note |
|--------|-----------|------|
| `audit` (IMS Inventory Audit) | `my_locations`, `my_location_count` | Locations as stored (`4A`). |
| `rm_inventory_audit` (RM Inventory Audit) | same | Shown like the RM screens: stored `3A` → `A3` (`rmLocationLabel`). |

### The saved record must carry the field

The notification only sees what the module logs. Plain columns (`created_by`, `approved_by` …) are usually there.

Nested data must be passed by the controller as `responseData`. That goes to notifications only and is **not** stored in the activity log. Both audit controllers do this:

```js
// audit.controller.js (RM + IMS)
const log = (req, action, entity_id, details, record = null, responseData = null) =>
  logActivity(req, { action, entity: "rm_inventory_audit", entity_id, details, record, responseData });

await log(req, "create", row.audit_id, { start_date, end_date, assignments }, row, data); // data = findAudit() with locations

// Edit / Approve / ACTIVATE (all use /update): fresh audit fetched first, then logged
const data = await findAudit({ audit_id: id });
await log(req, fields.approved === true ? "approve" : "update", id, { updated_fields: fields }, null, data);
```

Passing `responseData` does not change the activity action (create / update / approve) and is not stored in the activity log (checked: log row stays ~250 chars).

---

## 3. Code map

| File | Role |
|------|------|
| `backend/src/apps/core/notifications/templates/moduleNotify.service.js` | `RECORD_USER_EXTRAS`, `rmLocationLabel`, `auditLocationVars`, `collectFieldValues`, `resolveRecordUsers`; merging into recipients in `deliverTemplate`; merged record passed from `dispatchModuleEvent`. |
| `backend/src/apps/core/notifications/templates/notificationTemplate.model.js` | `record_users` in `AUDIENCE_KEYS` and `normalizeAudience`. |
| `backend/src/apps/core/notifications/templates/notificationTemplate.controller.js` | Options API returns `record_user_fields_by_module` and `record_user_var_modules`. |
| `backend/src/apps/rmstore/modules/inventory-audit/controllers/audit.controller.js` | Create and Edit / Approve pass the full audit as `responseData`. |
| `backend/src/apps/ims/modules/audit/controllers/audit.controller.js` | Same. |
| `frontend/src/apps/settings/notifications/NotificationTemplateModal.js` | "Record User" dropdown (with "Use field: …"), `{{my_locations}}` chips, saved audience. |
| `frontend/src/apps/settings/notifications/moduleTemplateConfig.js` | `record_users` in the audience; list summary "Record User: …". |

**Storage:** `audience.record_users = { all: false, ids: ["assigned_user_id", …] }` in the existing `audience` JSONB of `mst_notification_templates`. There is no migration. Old templates have no `record_users`, so they are unchanged.

---

## 4. Add another module

| Need | What to do |
|------|------------|
| The user field is a column of the module's table | Nothing. It appears in the list automatically. |
| The user field is nested (a child table / list) | Add `{ fields: ["…"] }` for the module in `RECORD_USER_EXTRAS`, and make sure the controller logs the full record as `responseData`. |
| Each user should see their own data | Add `vars: (record) => ({ [userId]: { … } })` in `RECORD_USER_EXTRAS`. |

---

## 5. Troubleshooting

| Symptom (Notifications → Logs) | Cause | Fix |
|--------------------------------|-------|-----|
| `No recipients matched audience` | The chosen field is not in the logged data for that module. | Pass the full record as `responseData` in that module's controller (one line, like the audit). |
| Message went to the Add template but not on save | The entry was saved with **Active** on, so it was logged as **Approve**. | Tick Add + Approve in the template. |
| Wrong person got it | A non-user field was picked (e.g. `qty` = 5 → user id 5), or two users share a name. | Pick user fields only. Prefer id or `username` over name. |
| Nothing changes after a code change | The backend was not restarted, or an editor saved an old copy of a controller. | Restart the backend; reload the file in the editor before saving. |
| Bell shows it, but no phone popup | The user's browser is not registered for push. | The user opens the app once and allows notifications. |

---

## 6. Tests (11 Dec 2026)

Read-only test script: every INSERT / UPDATE / DELETE is blocked and web push is disabled. It runs the real code with real users and audits; only the template is fake.

**Result: 31 passed, 0 failed.**

| # | Case | Result |
|---|------|--------|
| 1 | Options: RM and IMS audit offer `assigned_user_id`; users offer `username`; var modules = both audits | ✅ |
| 2 | Model: `record_users` kept; counts as a recipient; static audience = 0 users; old audience valid | ✅ |
| 3 | RM audit #19: every assigned user gets it (users 3, 5) | ✅ |
| 4 | RM audit: locations shown like the screen (`B1, E3` / `C1, B6`) | ✅ |
| 5 | RM audit: each user gets only their own locations | ✅ |
| 6 | IMS audit #10: assigned user gets it, locations as stored | ✅ |
| 7 | `created_by` (name text) → that user | ✅ |
| 8 | Users / Add: `username` from log details → the new user | ✅ |
| 9 | Field not on the record → nobody, logged as skipped | ✅ |
| 10 | Record user also picked directly → one message, keeps own locations | ✅ |
| 11 | Inactive location row skipped | ✅ |
| 12 | Old template (Users only) → same as before | ✅ |
| 13 | Condition not matched → nothing sent; matched → sent | ✅ |
| 14 | Controller path (`logActivity` → notify) reaches the assigned users | ✅ |
| 15 | Edit / Approve path (`log(…, null, data)`): activity action kept (UPDATE / APPROVE), assigned users get it, activity log does not store the locations | ✅ |
| 16 | RM and IMS audit controllers pass the full audit on create **and** edit / approve | ✅ |

Also checked:
- `next build` passes; no new lint errors in the notification files.
- Live check: the bell showed "Inventory Audit — Approved" for Sagar Sharma after the audit fix.

---

## 7. Limits (by design)

- Text values match **username** or **name** (case-insensitive). Numbers match the **user id**.
- Only active, not-deleted users receive messages.
- With only Record User set, the form's user count shows **0**, because the people are known only when the entry is saved.
- The field list shows modules whose main table is known (59 of 84 today). Other fields can be typed.
