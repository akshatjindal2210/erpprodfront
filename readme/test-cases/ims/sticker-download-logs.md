# Sticker Download Logs

Page /ims Sticker Download Logs · Permission `sticker_download_logs`

## Sample

| Field | Value |
|---|---|
| Print | `box sticker` |

## Page features

Table: Box · User · Time. Filters: Date. Search: Box UID. Table + Card. Page size 100.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Box · User · Time. Search is visible | |
| 2 | Print a box sticker, then open this page | New download row shows | |
| 3 | Search the Box UID from that print | Matching row shows | |
| 4 | Search `zzzz-no-match` | Empty list | |
| 5 | Open one row | Saved details show | |
| 6 | Card view | Same records as table | |
| 7 | Export | File downloads for the current filter | |
| 8 | User without this module | Page blocked | |

## API

List `POST /api/boxes/sticker/management-list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "print": "box sticker" } ] }
```
