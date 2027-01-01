# Item RM Master

Page /rmstore Item RM Master · Permission `rm_production_master`

## Sample

| Field | Value |
|---|---|
| Item | `prime item` |
| RM | `RM-TEST-01` |

## Page features

Table: Item · RM items · Status. Filters: Status. Search: Item. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Item · RM items · Status. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (prime item, RM-TEST-01) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Status | Only matching rows | |
| 7 | Search `prime item` | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | Delete the test row | Row gone | |
| 11 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/rmstore/production/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "item": "prime item", "rm": "RM-TEST-01" } ] }
```
