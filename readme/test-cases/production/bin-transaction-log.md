# Bin Transaction Log

Page /production Bin Transaction Log · Permission `production_bin_manage`

## Sample

| Field | Value |
|---|---|
| Action | `Relieve` |

## Page features

Table: Bin · RC · Action · Qty. Filters: Date. Search: Bin / RC. Table + Card. Page size 100.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Bin · RC · Action · Qty. Search is visible | |
| 2 | Do the Sample action, then open this page | New log row shows the action | |
| 3 | Search the Bin or RC from the new log | Matching row shows | |
| 4 | Search `zzzz-no-match` | Empty list | |
| 5 | Open one row | Saved details show | |
| 6 | Card view | Same records as table | |
| 7 | Export | File downloads for the current filter | |
| 8 | User without this module | Page blocked | |

## API

List `POST /api/production/bin-manage/tx-log`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "action": "Relieve" } ] }
```
