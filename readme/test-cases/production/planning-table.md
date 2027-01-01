# Production Table

Page /production Table · Permission `production_table`

## Sample

| Field | Value |
|---|---|
| JC | `14381` |

## Page features

Table: JC · Machine · Status. Filters: Date · Machine. Search: JC. Table + Card. Page size 100.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows JC · Machine · Status. Search is visible | |
| 2 | Set Date From / To = today | Matching rows show | |
| 3 | Search `14381` | Matching row shows | |
| 4 | Search `zzzz-no-match` | Empty list | |
| 5 | Open one row | Saved details show | |
| 6 | Card view | Same records as table | |
| 7 | Export | File downloads for the current filter | |
| 8 | User without this module | Page blocked | |

## API

List `POST /api/production/plan/table`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "jc": "14381" } ] }
```
