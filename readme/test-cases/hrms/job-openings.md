# Job Openings

Page `/hrms/dashboard/job-openings` · Permission `hrms_job_opening`

## Sample

| Field | Value |
|---|---|
| Title | `CNC Machine Operator` |
| Department | `Production` |
| Positions | `2` |
| Needed by | `2027-01-31` |
| Priority | `High` |
| Location | `Plant 2` |
| Qualification | `ITI` |
| Experience | `12 to 36 months` |
| Salary | `Monthly 18000 to 25000` |
| JD file | `cnc-jd.pdf` (max 5 MB) |

Second job for filter: `GET Mechanical`, Quality, Low, Plant 1.

## Page features

IMS-style tabs: **Pending** (opens first) and **Register**.

- Pending: Quick Search, then **View**. Default View **Action Pending** = jobs not approved (`pending` / `rejected`). If Action Pending has no job, View opens **Report**. **Report** = approved jobs that are not closed (`published`) — applications still come in. No date filter.
- Register: all jobs. From / To come from the backend. Empty From / To → app list span, or the user's view-days if that is shorter. Search submits the dates. Status, Department, Priority, Due filter the loaded rows.

Table + Card. Page size 100. Buttons: New Job, Sync Website, Edit, View, Approve, Delete, Close / Reopen. Table shows Job No `JO-…` after approve. Super admin edit of an approved job unpublishes it; Approve again to put it back on Hostinger.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Pending tab is open. Search box is visible. Register tab is also there. View is Action Pending if any job is not approved; otherwise View is Report | |
| 2 | New Job → leave Title empty → Save | Error on Title. No new row | |
| 3 | New Job → fill Sample + JD → Save | Pending → Action Pending shows CNC Machine Operator, Production, 0 / 2, High, Pending. JD opens | |
| 4 | Attach `.exe` or 6 MB file | File refused | |
| 5 | View the new job | Job page shows title, JD, history | |
| 6 | Edit pending job: Location Plant 2 → Plant 1 → Save | View shows Plant 1 | |
| 7 | Pending → View = Report | Only published (approved, not closed) jobs | |
| 8 | Register: Department = Production | Only Production rows in the date range | |
| 9 | Search `CNC` | CNC job only | |
| 10 | Search `zzzz-no-job` | Empty list | |
| 11 | Approve the pending job | Status Published. Job No `JO-…`. Job leaves Action Pending and shows in Report | |
| 12 | Edit published job as normal HR | Edit blocked | |
| 12a | Super admin edits a published job and Save | Status Pending. Off careers / Hostinger until Approve again. Same Job No after re-approve | |
| 13 | Close published job | Status Closed. Off careers. Hostinger `job` / `job_file` gone | |
| 14 | Reopen closed job | Status Published. Same Job No. | |
| 15 | New Job → fill second job `GET Mechanical` → Save, then Delete that pending job | Pending row gone | |
| 16 | Delete the published CNC job | Delete blocked | |
| 17 | Card view | Same jobs as table | |
| 18 | View-only user | No New / Edit / Approve / Delete | |
| 19 | Sync Website (published job) | Toast `published job synced`. Careers shows the job and JD. Unapproved jobs are not on Hostinger | |
| 20 | Register From / To | Dates come from the list API. Empty request → app list span, or the user's view-days if shorter. Search button is visible. Change dates, then Search | |

## API

List `POST /api/hrms/job-openings/jobs/list`

Register sends `tab: "register"`. Empty From / To → backend fills the app list span (or view-days) and returns the dates it used. Search sends the chosen dates. Pending sends `tab: "pending"` and no dates.

```json
{ "filters": { "tab": "register" } }
```

```json
{ "success": true, "total": 1, "filters": { "from_date": "2026-12-24", "to_date": "2026-12-30" }, "data": [{ "title": "CNC Machine Operator", "department": "Production", "status": "pending", "positions": 2, "filled": 0 }] }
```

Create `POST /api/hrms/job-openings/jobs/create` (form-data + `cnc-jd.pdf`)

```json
{ "title": "CNC Machine Operator", "department": "Production", "positions": "2", "targetdt": "2027-01-31", "priority": "high", "location": "Plant 2" }
```

```json
{ "success": true, "message": "Job saved and sent for approval.", "data": { "docno": 21 } }
```

Update after approval `POST /api/hrms/job-openings/jobs/update`

```json
{ "success": true, "message": "Job updated and sent for approval again." }
```

Approve `POST /api/hrms/job-openings/jobs/approve`

```json
{ "docno": 21, "action": "approve", "remark": "" }
```

```json
{ "success": true, "message": "Job approved and published." }
```
