# Departments

Page Settings → Departments · Permission `departments`

## Sample

| Field | Value |
|---|---|
| Name | `Production` |

## Page features

Table: Name · Status. Filters: Status. Search: Department name. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Name · Status. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (Production) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Status | Only matching rows | |
| 7 | Search `Production` | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | Department used by a job / employee → Delete | Blocked with message. Row stays | |
| 11 | Delete the test row | Row gone | |
| 12 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/core/auth/departments/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "name": "Production" } ] }
```
