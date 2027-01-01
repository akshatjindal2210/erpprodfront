# Production Entry

Page /production Production Entry · Permission `production_entry`

## Sample

| Field | Value |
|---|---|
| OK qty | `100` |
| JC | `14381` |

## Page features

Table: Date · JC · Machine · OK qty. Filters: Date · Machine. Search: JC. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Date · JC · Machine · OK qty. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (100, 14381) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Date | Only matching rows | |
| 7 | Search `14381` | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | START + RM coil before Remarks → Select coil → Save | Coil listed. `coildocnos` saved | |
| 11 | Print Root Card → Select entry → Print Root Card | Root Card print | |
| 12 | OK 100 → 80 → Edit | Tray −20. Qty 80 | |
| 13 | Delete the test row | Row gone | |
| 14 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/production/entry/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "ok_qty": "100", "jc": "14381" } ] }
```
