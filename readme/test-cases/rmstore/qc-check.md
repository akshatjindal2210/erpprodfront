# QC Check

Page /rmstore QC Check · Permission `rm_qc_check`

## Sample

| Field | Value |
|---|---|
| Result | `Pass` |

## Page features

Table: Coil · Result. Filters: Date · Result. Search: Coil UID. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Coil · Result. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (Pass) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Date | Only matching rows | |
| 7 | Search the Coil UID from the QC row | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | Issue before QC Pass → Issue Request | Blocked. Coil still in store | |
| 11 | Delete the test row | Row gone | |
| 12 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/rmstore/qc-checks/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "result": "Pass" } ] }
```
