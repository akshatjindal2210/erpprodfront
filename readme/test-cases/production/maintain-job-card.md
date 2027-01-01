# Maintain Job Card

Page /production Maintain Job Card · Permission `production_job_card`

## Sample

| Field | Value |
|---|---|
| JC | `14381` |

## Page features

Tabs: Pending shortage · Register. Table: JC · Item · Status · Qty. Filters: Status. Search: JC / item. Create JC from a pending shortage.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Pending shortage list shows | |
| 2 | Select a pending shortage → Create JC | JC appears on Register | |
| 3 | Open Register → Search `14381` | Matching JC shows | |
| 4 | Search `zzzz-no-match` | Empty list | |
| 5 | Filter Status | Only matching rows | |
| 6 | Open the JC | Item, qty, status show | |
| 7 | View-only user | Create hidden | |
| 8 | Pending Job Card, item already has running JC | Row is indigo | |
| 9 | Pending Job Card Stage 1 Machine | Column shows after RM Description | |
| 10 | View-only double-click accepted row with no JC | New drawer does not open | |
| 11 | View-only double-click numbered JC | Drawer opens in View | |
| 12 | Card view, item already has running JC | Card is indigo | |
| 13 | New JC, Inhouse process | M/C select shows | |
| 14 | New JC, Jobwork process HEAT TREATMENT | M/C shows —. No Select machine | |

## API

List `POST /api/production/jc/register`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "jc": "14381" } ] }
```
