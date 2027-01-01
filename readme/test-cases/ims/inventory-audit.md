# Inventory Audit

Page /ims Inventory Audit · Permission `audit`

## Sample

| Field | Value |
|---|---|
| Scan | `known boxes` |

## Page features

Tabs: Location · Master. Table: Audit · Status · Variance. Filters: Date · Status. Search: Audit id. New audit, Start Audit, scan boxes.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Audit list shows | |
| 2 | New → create audit for Sample location | New audit row shows | |
| 3 | Start Audit → scan known boxes | Scan count updates | |
| 4 | Search the new Audit id | Matching row shows | |
| 5 | Search `zzzz-no-match` | Empty list | |
| 6 | Open the audit | Status and variance show | |
| 7 | View-only user | New / Start hidden | |

## API

List `POST /api/audit/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "scan": "known boxes" } ] }
```
