# Holiday

Page /task Holiday · Permission `holiday`

## Sample

| Field | Value |
|---|---|
| Date | `2027-01-26` |
| Name | `Republic Day` |

## Page features

Table: Date · Name. Filters: Year. Search: Name. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Date · Name. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (2027-01-26, Republic Day) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Year | Only matching rows | |
| 7 | Search `Republic Day` | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | Import holiday list → Import | Rows added. CL due skips holiday | |
| 11 | Delete the test row | Row gone | |
| 12 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/task/holidays/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "date": "2027-01-26", "name": "Republic Day" } ] }
```
