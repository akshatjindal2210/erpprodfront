# Production Sequence

Page /production Sequence · Permission `production_sequence`

## Sample

| Field | Value |
|---|---|
| JC | `14381` |
| Process | `active process` |

## Page features

Board: Machine · JC · Process. Filters: Process · Load only. Search: JC / machine. Start / Hold / Complete on a card.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Machine columns and JC cards show | |
| 2 | Filter Process = active process | Only machines for that process | |
| 3 | Search `14381` | Matching JC card shows | |
| 4 | Search `zzzz-no-match` | Empty board | |
| 5 | Open JC `14381` | Card details show | |
| 6 | View-only user | Start / Hold / Complete hidden | |

## API

List `POST /api/production/plan/table`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "jc": "14381" } ] }
```
