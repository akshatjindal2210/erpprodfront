# Process Master

Page /engineering Process Master · Permission `eng_process_master`

## Sample

| Field | Value |
|---|---|
| Process | `CNC Turning` |
| RM wire | `On` |

## Page features

Table: Process · Stage · RM wire. Filters: Status. Search: Process name. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Process · Stage · RM wire. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (CNC Turning, On) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Status | Only matching rows | |
| 7 | Search `CNC Turning` | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | RM wire On → Off → Save | Root Card hides RM Coil after JC+machine. Flag off | |
| 11 | Delete the test row | Row gone | |
| 12 | View-only user | No New / Edit / Delete | |
| 13 | Edit Rolling OPTIONS | Inhouse ON. Jobwork OFF | |
| 14 | Edit HEAT TREATMENT OPTIONS | Inhouse OFF. Jobwork ON | |
| 15 | Inhouse OFF process on New Job Card | M/C shows —. No Select machine | |

## API

List `POST /api/engineering/process-master/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "process": "CNC Turning", "rm_wire": "On" } ] }
```
