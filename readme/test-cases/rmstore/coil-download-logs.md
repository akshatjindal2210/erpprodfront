# Coil Download Logs

Page /rmstore Sticker Download Logs · Permission `rm_coil_download_logs`

## Sample

| Field | Value |
|---|---|
| Print | `coil sticker` |

## Page features

Table: Coil · User · Time. Filters: Date. Search: Coil UID. Table + Card. Page size 100.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Coil · User · Time. Search is visible | |
| 2 | Print a coil sticker, then open this page | New download row shows | |
| 3 | Search the Coil UID from that print | Matching row shows | |
| 4 | Search `zzzz-no-match` | Empty list | |
| 5 | Open one row | Saved details show | |
| 6 | Card view | Same records as table | |
| 7 | Export | File downloads for the current filter | |
| 8 | User without this module | Page blocked | |

## API

List `POST /api/rmstore/logs/sticker-downloads/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "print": "coil sticker" } ] }
```
