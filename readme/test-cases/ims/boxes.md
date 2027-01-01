# Boxes

Page /ims Boxes · Permission `boxes`

## Sample

| Field | Value |
|---|---|
| Item | `FG-TEST-01` |
| Qty | `100` |

## Page features

Table: Box UID · Item · Qty · Location. Filters: Date · Location · Status. Search: Box UID, item. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Box UID · Item · Qty · Location. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (FG-TEST-01, 100) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Date | Only matching rows | |
| 7 | Search `FG-TEST-01` | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | Print sticker → Print | Print dialog. Sticker Download Logs row | |
| 11 | Delete the test row | Row gone | |
| 12 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/boxes/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "item": "FG-TEST-01", "qty": "100" } ] }
```
