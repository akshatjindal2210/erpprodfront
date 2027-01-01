# Forwarding Note

Page /ims Forwarding Note · Permission `forwarding_note_master`

## Sample

| Field | Value |
|---|---|
| Customer | `TEST-CUST` |
| Box qty | `100` |

## Page features

Table: FN no · Customer · Status. Filters: Date · Status. Search: FN / customer. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows FN no · Customer · Status. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (TEST-CUST, 100) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Date | Only matching rows | |
| 7 | Search `TEST-CUST` | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | FN with reserved box → Approve | Approved. Print works. Status Approved | |
| 11 | Delete the test row | Row gone | |
| 12 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/forwarding-notes/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "customer": "TEST-CUST", "box_qty": "100" } ] }
```
