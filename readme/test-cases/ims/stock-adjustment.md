# Stock Adjustment

Page /ims Stock Adjustment · Permission `stock_adjustment`

## Sample

| Field | Value |
|---|---|
| Box qty | `100 → 90` |

## Page features

Table: SA no · Box · Qty · Status. Filters: Date · Status. Search: SA / box. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows SA no · Box · Qty · Status. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (100 → 90) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Date | Only matching rows | |
| 7 | Search the SA no. from the new row | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | SA Pending → Approve | Status Approved. Qty 90. Box qty 90 | |
| 11 | Delete the test row | Row gone | |
| 12 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/stock-adjustment/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "box_qty": "100 → 90" } ] }
```
