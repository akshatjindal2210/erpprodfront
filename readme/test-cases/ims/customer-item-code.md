# Customer Item Code

Page /ims Customer Item Code · Permission `customer_item_code`

## Sample

| Field | Value |
|---|---|
| Customer | `TEST-CUST` |
| Item | `FG-TEST-01` |
| Customer code | `C-M8` |

## Page features

Table: Customer · Item · Customer code. Filters: Customer. Search: Code. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Customer · Item · Customer code. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (TEST-CUST, FG-TEST-01, C-M8) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Customer | Only matching rows | |
| 7 | Search `C-M8` | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | Delete the test row | Row gone | |
| 11 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/master/party-rates/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "customer": "TEST-CUST", "item": "FG-TEST-01", "customer_code": "C-M8" } ] }
```
