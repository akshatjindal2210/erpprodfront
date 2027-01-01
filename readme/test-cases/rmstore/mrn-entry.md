# MRN Entry

Page /rmstore MRN Entry · Permission `rm_mrn_portal`

## Sample

| Field | Value |
|---|---|
| Coil qty | `500 kg` |

## Page features

Table: MRN · Item · Coils. Filters: Date. Search: MRN. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows MRN · Item · Coils. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (500 kg) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Date | Only matching rows | |
| 7 | Search the new MRN from the row | Matching MRN shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | TC PDF → Upload TC → Save | File opens. TC stored | |
| 11 | Delete the test row | Row gone | |
| 12 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/rmstore/mrn/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "coil_qty": "500 kg" } ] }
```
