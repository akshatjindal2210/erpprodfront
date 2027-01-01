# Invoice Receiving

Page /ims Invoice Receiving · Permission `invoice_receiving`

## Sample

| Field | Value |
|---|---|
| Invoice | `INV-TEST-01` |

## Page features

Table: Invoice · Vendor · Files. Filters: Date. Search: Invoice no. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Invoice · Vendor · Files. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (INV-TEST-01) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Date | Only matching rows | |
| 7 | Search `INV-TEST-01` | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | `invoice.pdf` → Attach → Save | File opens later. Document stored | |
| 11 | Delete the test row | Row gone | |
| 12 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/invoice-receiving/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "invoice": "INV-TEST-01" } ] }
```
