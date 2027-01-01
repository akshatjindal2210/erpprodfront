# User Management

Page Settings → Users · Permission `users`

## Sample

| Field | Value |
|---|---|
| Username | `test.hr` |
| Name | `Test HR` |
| App | `HRMS on` |

## Page features

Table: Username · Name · Status · Apps. Filters: Status · App. Search: Username, name. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Username · Name · Status · Apps. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (test.hr, Test HR, HRMS on) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Status | Only matching rows | |
| 7 | Search `test.hr` | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | Username `test.hr` again → Save | Duplicate blocked. One row only | |
| 11 | Job Openings authorize off → Permissions → Save | Saved. `test.hr` cannot Approve jobs | |
| 12 | Deactivate user → Save | Login refused. Status inactive | |
| 13 | Delete the test row | Row gone | |
| 14 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/core/auth/users/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "username": "test.hr", "name": "Test HR", "app": "HRMS on" } ] }
```
