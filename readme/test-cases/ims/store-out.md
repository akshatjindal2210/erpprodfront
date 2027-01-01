# Store Out

Page /ims Store Out · Permission `out_entry`

## Sample

| Field | Value |
|---|---|
| FN | `approved FN` |
| Box | `reserved box` |

## Page features

Table: FN · Box · Qty. Filters: Date. Search: Box / FN. Table + Card. Page size 100. Scan the reserved box against the approved FN.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows FN · Box · Qty. Search is visible | |
| 2 | Scan with no FN → Save | Error. No new row | |
| 3 | Select approved FN → scan reserved box → Save | Row shows FN, box, qty | |
| 4 | Scan a box that is not on the FN → Save | Refused. Stock unchanged | |
| 5 | Open the new row | Saved values show | |
| 6 | Filter Date | Only matching rows | |
| 7 | Search the FN no. | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | View-only user | Scan / Save hidden | |

## API

List `POST /api/out-entries/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "fn": "approved FN", "box": "reserved box" } ] }
```
