# Tasks

Page /task Tasks · Permission `tasks (app_task)`

## Sample

| Field | Value |
|---|---|
| Title | `Check CNC coolant` |
| Assignee | `task user` |

## Page features

Table: Title · Assignee · Due · Status. Filters: Date · Status · Assignee. Search: Title. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Title · Assignee · Due · Status. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (Check CNC coolant, task user) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Date | Only matching rows | |
| 7 | Search `Check CNC coolant` | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | `coolant.pdf` on chat → Open task → attach | File opens. Chat file row | |
| 11 | Delete the test row | Row gone | |
| 12 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/task/tasks`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "title": "Check CNC coolant", "assignee": "task user" } ] }
```
