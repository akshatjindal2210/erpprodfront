# System Module

Page Settings → Modules · Permission `modules`

## Sample

| Field | Value |
|---|---|
| Label | `Job Openings` |

## Page features

Table: Module · Label · App · Status. Filters: App. Search: Module name. Table + Card. Status toggle Active / Inactive.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Module list shows Label, App, Status | |
| 2 | Filter App = HRMS | Only HRMS modules | |
| 3 | Search `Job Openings` | Job Openings row shows | |
| 4 | Search `zzzz-no-match` | Empty list | |
| 5 | Card view | Same modules as table | |
| 6 | User without this module | Page blocked | |

## API

List `POST /api/core/auth/modules/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "label": "Job Openings" } ] }
```
