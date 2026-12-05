# Permission Dictionary (module CRUD + special)

**UI (Super Admin only):** Quick launch **Ctrl+K → PD** (not in sidebar)  
Path: `/settings/permission-dictionary`

**Code source:** `frontend/src/apps/settings/identity/users/moduleCrudMeaning.js`  
(+ special labels from `specialPermissions.ui.js`)

Users → Permissions grid stays clean (checkboxes only). Meanings live on the dictionary page.

---

## Why

Module flags are always View · Add · Edit · Delete · Approve, but some screens **remap** them (e.g. Sequence **Add** = Start / Complete). Special permissions are extra JSON flags — not the same as Add/Edit.

---

## Remapped modules (summary)

| Module | Add | Edit | Approve | Delete |
|--------|-----|------|---------|--------|
| Invoice Receiving | New (first receive) | Edit after receive | Approve | Clear receiving |
| Sequence | Start · Complete | Hold · Extend · move | Accept/Reject Hold·Extend | Register step back |
| Manpower | New slot | Change | — | Remove segment |
| Table | — | Edit plan line | — | Delete plan line |
| Maintain Job Card | New JC / Accept shortage | Numbered JC | Approve JC | Delete / → Pending |
| Production Entry | New PE | Edit (+ approve on screen) | — | Delete PE |

Full screen path + connected tables: open the dictionary page.

---

## Special permissions

Configured under Users → Edit → app tab → **Special Permissions** (IMS / RM Store / HRMS / Production / Task). Catalogue on the dictionary page **Special** tab / section.

---

## When you change a mapping

1. Update board / API checks in code.
2. Update `MODULE_PERM_DICTIONARY` in `moduleCrudMeaning.js`.
3. Special flag → `specialPermissions.ui.js` + helpers + this dictionary picks it up.
4. One line in version notes if user-facing.
