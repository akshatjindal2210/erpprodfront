# CL Task Master

Page /task CL Task Master · Permission `cl_task_master`

## Sample

| Field | Value |
|---|---|
| Title | `Daily 5S` |
| Lines | `3` |

## Page features

Table: Title · Checklist · Assignee. Filters: Status. Search: Title. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Title · Checklist · Assignee. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (Daily 5S, 3) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Status | Only matching rows | |
| 7 | Search `Daily 5S` | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | Master attachment PDF → Attach → Save | File opens. Document stored | |
| 11 | Delete the test row | Row gone | |
| 12 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/task/cl-tasks/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "title": "Daily 5S", "lines": "3" } ] }
```
