# Inventory Audit

Page /rmstore Inventory Audit · Permission `rm_inventory_audit`

## Sample

| Field | Value |
|---|---|
| Scan | `known coils` |

## Page features

Table: Audit · Variance. Filters: Date · Status. Search: Audit id. New audit, Start Audit, scan coils.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Audit list shows | |
| 2 | New → create audit | New audit row shows | |
| 3 | Start Audit → scan known coils | Scan count updates | |
| 4 | Search the new Audit id | Matching row shows | |
| 5 | Search `zzzz-no-match` | Empty list | |
| 6 | Open the audit | Variance shows | |
| 7 | View-only user | New / Start hidden | |

## API

List `POST /api/rmstore/inventory-audit/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "scan": "known coils" } ] }
```
