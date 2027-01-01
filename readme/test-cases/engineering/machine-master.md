# Machine Master

Page /engineering Machine Master · Permission `eng_machine_master`

## Sample

| Field | Value |
|---|---|
| Machine | `CNC-01` |
| Process | `CNC Turning` |

## Page features

Table: Machine · Process · Status. Filters: Status. Search: Machine. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Machine · Process · Status. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (CNC-01, CNC Turning) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Status | Only matching rows | |
| 7 | Search `CNC-01` | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | Machine PDF → Upload → Save | File opens. Document stored | |
| 11 | Machine QR → Scan | Machine opens. Same machine code | |
| 12 | Delete the test row | Row gone | |
| 13 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/engineering/machine-master/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "machine": "CNC-01", "process": "CNC Turning" } ] }
```
