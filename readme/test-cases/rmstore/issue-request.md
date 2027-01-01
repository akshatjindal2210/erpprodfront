# Issue Request

Page /rmstore Issue Request · Permission `rm_issue_request`

## Sample

| Field | Value |
|---|---|
| JC | `running JC` |

## Page features

Table: JC · Coil · Status. Filters: Date · Status. Search: JC / coil. Table + Card. Page size 100. Select a row to Edit / View / Delete.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows JC · Coil · Status. Search is visible | |
| 2 | New → leave required empty → Save | Error. No new row | |
| 3 | New → fill Sample (running JC) → Save | New row shows Sample values | |
| 4 | Open the new row | Saved values show | |
| 5 | Edit one Sample field → Save | Table shows the new value | |
| 6 | Filter Date | Only matching rows | |
| 7 | Search the JC from the new row | Matching row shows | |
| 8 | Search `zzzz-no-match` | Empty list | |
| 9 | Card view | Same records as table | |
| 10 | QC Pass coil + JC → Issue | Status Issued. Free stock down | |
| 11 | Delete the test row | Row gone | |
| 12 | View-only user | No New / Edit / Delete | |

## API

List `POST /api/rmstore/issue-requests/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "jc": "running JC" } ] }
```
