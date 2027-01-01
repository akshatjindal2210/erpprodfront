# CL Task Verification

Page /task CL Verification · Permission `cl_task_verification`

## Sample

| Field | Value |
|---|---|
| Action | `Approve` |

## Page features

Table: Instance · Person · Status. Filters: Date · Status. Search: Title. Table + Card. Page size 100. Open a row to Approve.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Pending instances show | |
| 2 | Open a pending CL Task | Filled checklist shows | |
| 3 | Approve | Status Approved | |
| 4 | Search the title | Matching row shows | |
| 5 | View-only user | Approve hidden | |

## API

List `POST /api/task/cl-tasks/verification`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "action": "Approve" } ] }
```
