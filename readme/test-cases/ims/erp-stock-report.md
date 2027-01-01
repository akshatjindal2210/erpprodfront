# ERP Stock Report

Page /ims ERP Stock Report · Permission `erp_stock_report`

## Sample

| Field | Value |
|---|---|
| Date | `today` |

## Page features

Table: Item · ERP qty · IMS qty. Filters: Date. Search: Item. Table + Card. Page size 100.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Item · ERP qty · IMS qty. Search is visible | |
| 2 | Set Date = today | Matching rows show | |
| 3 | Search an item from the list | Matching row shows | |
| 4 | Search `zzzz-no-match` | Empty list | |
| 5 | Open one row | Saved details show | |
| 6 | Card view | Same records as table | |
| 7 | Export | File downloads for the current filter | |
| 8 | User without this module | Page blocked | |

## API

List `POST /api/erp-stock-report/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "date": "today" } ] }
```
