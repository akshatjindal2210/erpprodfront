# Finish Process Master

Page /engineering Finish Process Master · Permission `eng_finish_process_master`

## Sample

| Field | Value |
|---|---|
| Item | `same prime item` |

## Page features

Table: Item · Finish stages. Filters: Status. Search: Item. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Item · Finish stages. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (same prime item) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Status | Only matching rows | |
| 7 | Search `same prime item` | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | Finish form → Open | No RM picker. RM shown from prime | |
| 11 | Delete the test row | Row gone | |
| 12 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/engineering/finish-process-master/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "item": "same prime item" } ] }
```
