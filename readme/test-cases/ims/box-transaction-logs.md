# Box Transaction Logs

Page /ims Box Transaction Logs · Permission `box_transaction_logs`

## Sample

| Field | Value |
|---|---|
| Action | `Store In / Out` |

## Page features

Table: Box · Action · Qty · Time. Filters: Date. Search: Box UID. Table + Card. Page size 100.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Box · Action · Qty · Time. Search is visible | |
| 2 | Do the Sample action, then open this page | New log row shows the action | |
| 3 | Search the Box UID from the new log | Matching row shows | |
| 4 | Search `zzzz-no-match` | Empty list | |
| 5 | Open one row | Saved details show | |
| 6 | Card view | Same records as table | |
| 7 | Export | File downloads for the current filter | |
| 8 | User without this module | Page blocked | |

## API

List `POST /api/box-transaction-logs/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "action": "Store In / Out" } ] }
```
