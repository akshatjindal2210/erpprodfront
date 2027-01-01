# Store Out

Page /rmstore Store Out · Permission `rm_out_entry`

## Sample

| Field | Value |
|---|---|
| Coil | `issued coil` |

## Page features

Table: Coil · Qty · Status. Filters: Date. Search: Coil UID. Table + Card. Page size 100. Scan an issued coil.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Coil · Qty · Status. Search is visible | |
| 2 | Scan with empty coil → Save | Error. No new row | |
| 3 | Scan an issued coil → Save | Row shows the coil and qty | |
| 4 | Open the new row | Saved values show | |
| 5 | Filter Date | Only matching rows | |
| 6 | Search the Coil UID | Matching row shows | |
| 7 | Search `zzzz-no-match` | Empty list | |
| 8 | Card view | Same records as table | |
| 9 | View-only user | Scan / Save hidden | |

## API

List `POST /api/rmstore/out-entries/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "coil": "issued coil" } ] }
```
