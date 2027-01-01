# Store In

Page /rmstore Store In · Permission `rm_inventory_inwards`

## Sample

| Field | Value |
|---|---|
| Location | `RM-R1` |

## Page features

Table: Coil · Location. Filters: Date. Search: Coil UID. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Coil · Location. Search is visible | |
| 2 | Scan with no location → Save | Error. No new row | |
| 3 | Scan a coil → Location `RM-R1` → Save | Row shows the coil and RM-R1 | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Date | Only matching rows | |
| 7 | Search the Coil UID from the new row | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | Delete the test row | Row gone | |
| 11 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/rmstore/inventory-inwards/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "location": "RM-R1" } ] }
```
