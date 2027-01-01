# Deduction

Page /hrms/dashboard/loan-deduction · Permission `hrms_deduction / loan`

## Sample

| Field | Value |
|---|---|
| Month | `current YYYY-MM` |
| Amount | `1000` |

## Page features

Table: Employee · Month · Amount · Status. Filters: Month · Status. Search: Employee. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Employee · Month · Amount · Status. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (current YYYY-MM, 1000) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Month | Only matching rows | |
| 7 | Search the employee from the new row | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | Delete the test row | Row gone | |
| 11 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/hrms/loan-deduction/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "month": "current YYYY-MM", "amount": "1000" } ] }
```
