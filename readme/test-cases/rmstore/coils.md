# Coils

Page /rmstore Coils · Permission `rm_coils`

## Sample

| Field | Value |
|---|---|
| QC | `Pending` |

## Page features

Table: Coil UID · Qty · QC · Location. Filters: QC · Location. Search: Coil UID, MRN. Table + Card. Page size 100. Coils come from MRN. Check filter, search, and view.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Coil UID · Qty · QC · Location. Search is visible | |
| 2 | Filter QC = Pending | Only Pending coils | |
| 3 | Search a Coil UID from the list | Matching coil shows | |
| 4 | Search `zzzz-no-match` | Empty list | |
| 5 | Open one coil | Qty, QC, Location show | |
| 6 | Card view | Same records as table | |
| 7 | View-only user | No Edit / Delete | |

## API

List `POST /api/rmstore/coils/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "qc": "Pending" } ] }
```
