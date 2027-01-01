# Live Attendance

Page `/hrms/dashboard/attendance-live` · Permission `super admin`

## Sample

| Field | Value |
|---|---|
| User | `super admin` |

## Page features

Table: Employee · Last punch · Status. Filters: Day Start. Search: Employee. Table + Card. Page size 100.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Employee · Last punch · Status. Search is visible | |
| 2 | Set Day Start = today | Matching rows show | |
| 3 | Search an employee from the list | Matching row shows | |
| 4 | Search `zzzz-no-match` | Empty list | |
| 5 | Open one row | Saved details show | |
| 6 | Card view | Same records as table | |
| 7 | Export | File downloads for the current filter | |
| 8 | User without this module | Page blocked | |
| 9 | Normal user opens Live Attendance | Blocked | |

## API

List `POST /api/hrms/attendance-live/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "user": "super admin" } ] }
```
