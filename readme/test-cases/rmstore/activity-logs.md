# Activity Logs

Page /rmstore Activity Logs · Permission `rm_activity_logs`

## Sample

| Field | Value |
|---|---|
| Action | `MRN create` |

## Page features

Table: Time · User · Action. Filters: Date · Module. Search: User. Table + Card. Page size 100.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Time · User · Action. Search is visible | |
| 2 | Do the Sample action, then open this page | New log row shows the action | |
| 3 | Search the user who did the Sample action | Matching log row shows | |
| 4 | Search `zzzz-no-match` | Empty list | |
| 5 | Open one row | Saved details show | |
| 6 | Card view | Same records as table | |
| 7 | Export | File downloads for the current filter | |
| 8 | User without this module | Page blocked | |

## API

List `POST /api/rmstore/logs/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "action": "MRN create" } ] }
```
