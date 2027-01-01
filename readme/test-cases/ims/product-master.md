# Product Master

Page /ims Product Master · Permission `product_master`

## Sample

| Field | Value |
|---|---|
| Item code | `FG-TEST-01` |
| Name | `Hex Bolt M8` |

## Page features

Table: Item code · Name. Filters: Date · Status. Search: Item code, name. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Item code · Name. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (FG-TEST-01, Hex Bolt M8) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Date | Only matching rows | |
| 7 | Search `FG-TEST-01` | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | Item code `FG-TEST-01` again → Save | Duplicate blocked. One row | |
| 11 | Delete the test row | Row gone | |
| 12 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/master/items/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "item_code": "FG-TEST-01", "name": "Hex Bolt M8" } ] }
```
