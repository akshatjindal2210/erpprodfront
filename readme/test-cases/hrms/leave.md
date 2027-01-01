# Leave

Page /hrms/dashboard/leave · Permission `hrms_leave`

## Sample

| Field | Value |
|---|---|
| Employee | `E9001` |
| From | `2027-01-05` |
| To | `2027-01-06` |
| Type | `Casual` |

## Page features

Table: Employee · From · To · Type · Status. Filters: Date · Status. Search: Employee. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Employee · From · To · Type · Status. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (E9001, 2027-01-05, 2027-01-06, Casual) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Date | Only matching rows | |
| 7 | Search `E9001` | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | Same employee overlapping dates → Apply | Overlap blocked. No second row | |
| 11 | Delete a Pending leave row | Row gone | |
| 12 | Apply Sample again → Approve remark `OK` | Status Approved | |
| 13 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/hrms/leave/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "employee": "E9001", "from": "2027-01-05", "to": "2027-01-06", "type": "Casual" } ] }
```
