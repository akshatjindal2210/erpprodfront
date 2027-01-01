# Inventory Report

Page /ims Inventory Report · Permission `inventory_report`

## Sample

| Field | Value |
|---|---|
| Location | `FG-A1` |

## Page features

Table: Item · Location · Qty. Filters: Date · Location. Search: Item. Table + Card. Page size 100.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Item · Location · Qty. Search is visible | |
| 2 | Filter Location from Sample | Only that location shows | |
| 3 | Search an item from the list | Matching row shows | |
| 4 | Search `zzzz-no-match` | Empty list | |
| 5 | Open one row | Saved details show | |
| 6 | Card view | Same records as table | |
| 7 | Export | File downloads for the current filter | |
| 8 | User without this module | Page blocked | |

## API

List `POST /api/inventory-report/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "location": "FG-A1" } ] }
```
