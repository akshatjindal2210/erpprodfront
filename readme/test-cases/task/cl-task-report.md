# CL Task Report

Page /task CL Task Report · Permission `task_report`

## Sample

| Field | Value |
|---|---|
| Date | `this month` |

## Page features

Table: Person · Score % · Due. Filters: Date. Search: Person. Table + Card. Page size 100.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Person · Score % · Due. Search is visible | |
| 2 | Set Date = this month | Matching rows show | |
| 3 | Search a person from the list | Matching row shows | |
| 4 | Search `zzzz-no-match` | Empty list | |
| 5 | Open one row | Saved details show | |
| 6 | Card view | Same records as table | |
| 7 | Export | File downloads for the current filter | |
| 8 | User without this module | Page blocked | |

## API

List `POST /api/task/reports/daily`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "date": "this month" } ] }
```
