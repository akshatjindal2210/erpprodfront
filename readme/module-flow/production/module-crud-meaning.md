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
| IMS / Purchase / Production Product Master | — | — | — | — |
| IMS Customer Master | — | — | — | — |
| IMS Customer Item Code | — | — | — | — |
| IMS Schedule Planning | Plan / Reject / Complete | — | Hold / Ready / Shortage | Delete |
| CRM Customer Master | — | — | — | — |
| CRM Customer Item Code | — | — | — | — |
| CRM Contact Master | Add | Edit | — | Hard delete |
| CRM Schedule Planning | Plan / Reject / Complete | — | Hold / Ready / Shortage | Delete |
| CRM Activity Logs | — | — | — | — |
| Purchase RM Shortage | — | — | Accept / Reject | Delete after Accept or Reject |

If a screen does not have Add / Edit / Delete / Approve, that flag is **Off** on the dictionary and hidden on the user form. Product Master and Customer Master / Item Code use **View** only.

Full screen path + connected tables: open the dictionary page.

---

## Special permissions

Configured under Users → Edit → app tab → **Special Permissions** (IMS / RM Store / HRMS / Production / Task). Catalogue on the dictionary page **Special** tab / section.

---

## When you change a mapping

1. Update board / API checks in code.
2. Update `MODULE_PERM_FLAGS` in `frontend/src/config/moduleAppRegistry.js`. Short names are in the comment there.
3. Update `MODULE_PERM_DICTIONARY` in `moduleCrudMeaning.js`.
4. Special flag → `specialPermissions.ui.js` + helpers + this dictionary picks it up.
5. One line in version notes if user-facing.
