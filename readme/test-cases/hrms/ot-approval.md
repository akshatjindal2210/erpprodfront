# OT Approval

Page /hrms/dashboard/ot-approval · Permission `hrms_ot_approval`

## Sample

| Field | Value |
|---|---|
| OT | `60 min` |

## Page features

Table: Employee · Date · Minutes · Status. Filters: Status Pending default. Search: Employee. Table + Card. Page size 100. Approve a Pending OT.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Pending OT rows show | |
| 2 | Approve a 60 min OT | Status Approved | |
| 3 | Search employee | Matching row shows | |
| 4 | View-only user | Approve hidden | |

## API

List `POST /api/hrms/ot-approval/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "ot": "60 min" } ] }
```
