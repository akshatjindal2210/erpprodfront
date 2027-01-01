# CL Task

Page /task CL Task · Permission `cl_task`

## Sample

| Field | Value |
|---|---|
| Fill | `3 checklist lines` |

## Page features

Table: Instance · Due · Status. Filters: Date · Status. Search: Title. Table + Card. Page size 100. Open a row to fill and Submit.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Due CL Tasks show | |
| 2 | Open today's task → fill 3 lines → Submit | Status Submitted | |
| 3 | Leave a line empty → Submit | Required error | |
| 4 | Search the title | Matching row shows | |
| 5 | View-only user | Submit hidden | |

## API

List `POST /api/task/cl-tasks/my`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "fill": "3 checklist lines" } ] }
```
