# App Configuration

Page Settings → App Configuration · Permission `app_configuration`

Super admin can open and save. A user needs Admin Console access plus Application Configuration **View** to open the page, and **Edit** to save.

Website tab: **Save** settings ERP mein rakhta hai. **Sync Website** missing tables banata hai, settings site par bhejta hai, published jobs Careers par daalta hai.

## Sample

| Field | Value |
|---|---|
| Root Card qty tolerance (%) | `2` |
| Website DB host | `Hostinger host` |
| User | `test.config` |
| Permission | Admin Console on · Application Configuration View + Edit |

## Page features

Table: Key · Value. Filters: Section Website / Production / HRMS. Search: Key. Table + Card. Page size 100.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open App Configuration as super admin | Sections Website / Production / HRMS show | Pass. Production tab opened as super admin. Save stayed available. |
| 2 | Change Root Card qty tolerance to `2` → Save | Value stays `2` after refresh | |
| 3 | Save Website DB host | Website sync can use the host | |
| 4 | Website mail from name `JFL / HP Fasteners` → Save | Hostinger website_config updated | |
| 5 | Website → Sync Website | Toast says settings synced. Published jobs are on the site | |
| 6 | Drop all website tables → Website → Sync Website | 6 tables exist. Settings copied. Published jobs listed | |
| 7 | Search `tolerance` | Matching key shows | |
| 8 | User Management → open a user → Admin Console | Application Configuration row shows View and Edit | Pass. Row shows View, Add, Edit, Delete, Approve. Form was cancelled and not saved. |
| 9 | Give `test.config` Admin Console + View + Edit → login as that user → open Application Configuration | Page opens. Save is available | Pass. API token for a granted user could list and save. Test user was deleted after. |
| 10 | Same user, View on and Edit off → open the page | Values show. Save, Reset, and Sync Website are hidden | Pass. API list succeeded. Save returned 403. |
| 11 | Same user, View off → open `/settings/app-configuration` | Page is blocked. Sidebar does not show Application Configuration | Pass. API save returned 403 after the permission was removed. |
| 12 | User without Admin Console access opens Admin Console | Admin Console stays closed | |

## Bugs fixed — must not come back

Run these after any User Management, Admin Console nav, or Application Configuration change.

| # | Bug that was fixed | Check again | Pass if |
|---|---|---|---|
| R1 | Application Configuration was super admin only | Login as super admin. Open `/settings/app-configuration` | Page opens. Save is available |
| R2 | `app_configuration` was missing from User Management | Open a user → Admin Console → Allow access | **Application Configuration** row shows View and Edit |
| R3 | Module was not seeded, so a granted user could not save | System Module search `Application Configuration` | Row is Active, app Admin Console |
| R4 | A user with View + Edit still could not save | Grant View + Edit. Open the page and save | Page opens. Save succeeds |
| R5 | View-only user could still save | View on, Edit off. Save | Save is hidden. API save returns 403 |
| R6 | User with no Application Configuration Edit could save | Permission removed. Save | 403. Sidebar does not show Application Configuration |
| R7 | Super admin lost access after the permission change | Super admin opens Application Configuration | Still opens and can save |

## API

Website sync `POST /api/app-config/sync-website` body `{ "permission_module": "app_configuration", "permission_action": "edit" }`

```json
{ "success": true, "message": "Website settings synced. 1 published job synced.", "data": { "count": 1, "hostinger": true } }
```

List `POST /api/app-config/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "root_card_qty_tolerance": "2", "website_db_host": "Hostinger host" } ] }
```
