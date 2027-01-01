# Attendance Log

Page /hrms/dashboard/attendance-log · Permission `hrms_attendance_log`

## Sample

| Field | Value |
|---|---|
| Employee | `E9001` |
| Date | `today` |

## Page features

Table: Employee · Punch · Time. Filters: Date. Search: Employee. Table + Card. Page size 100.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Employee · Punch · Time. Search is visible | |
| 2 | Save Daily Attendance for `E9001`, then open this page | Punch row for E9001 shows | |
| 3 | Search `E9001` | Matching row shows | |
| 4 | Search `zzzz-no-match` | Empty list | |
| 5 | Open one row | Saved details show | |
| 6 | Card view | Same records as table | |
| 7 | Export | File downloads for the current filter | |
| 8 | User without this module | Page blocked | |

## API

List `POST /api/hrms/attendance-log/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "employee": "E9001", "date": "today" } ] }
```
