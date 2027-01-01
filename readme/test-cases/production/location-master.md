# Production Location Master

Page /production Location Master · Permission `production_location_master`

## Sample

| Field | Value |
|---|---|
| Location | `PR-L1` |

## Page features

Table: Location. Filters: Status. Search: Location. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Location. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (PR-L1) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Status | Only matching rows | |
| 7 | Search `PR-L1` | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | Delete the test row | Row gone | |
| 11 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/production/locations/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "location": "PR-L1" } ] }
```
