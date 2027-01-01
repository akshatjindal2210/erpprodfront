# Job Applications

Page `/hrms/dashboard/job-applications` · Permission `hrms_job_application`

Need a Published job with open positions ([job-openings.md](./job-openings.md)).

## Sample

| Field | Value |
|---|---|
| Job | `CNC Machine Operator` |
| Name | `Ravi Kumar` |
| Mobile | `9876543210` |
| Email | `ravi.kumar.test@example.com` |
| DOB | `2000-07-15` |
| Gender | `Male` |
| Qualification | `ITI` |
| Experience | `24 months` |
| City | `Faridabad` |
| Expected salary | `22000` |
| Source | `HR` |
| Resume | `ravi-resume.pdf` (PDF / DOC / DOCX, max 5 MB) |

## Page features

Filters: Date, Status (Pending / In Process / Selected / Rejected), Job, Source. Search: name / mobile / job / JA / JO. Table + Card. Page size 100. Buttons: New Application, Sync Website, Edit, View, Delete. Resume opens from View. Table shows Application No `JA-…`, Job No `JO-…`, and Job title in separate columns.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open the page | Table shows Application No `JA-…`, Candidate, Mobile, Job No `JO-…`, Job title, Stage. Search visible | |
| 2 | New Application → no resume → Save | Resume required. No row | |
| 3 | New Application → fill Sample + resume → Save | Row: Application No `JA-…`, Ravi Kumar, 9876543210, Job No `JO-…`, Job title, Applied, Source HR. Resume opens | |
| 4 | Attach `resume.jpg` | Refused | |
| 5 | Same mobile again on same job | Already applied. Still one row | |
| 6 | Status = Pending | Only Applied | |
| 7 | Source = HR | Ravi listed | |
| 8 | Search `9876543210` | Ravi row | |
| 9 | View Ravi | Drawer shows details + resume + Accept / Reject | |
| 10 | Edit City Faridabad → Ballabhgarh | City updated | |
| 11 | Accept | Stage Shortlisted | |
| 12 | Schedule round 1, Offline, interviewer active user | Stage Interview | |
| 13 | Select with no feedback | Blocked | |
| 14 | Feedback Pass → Select | Stage Selected | |
| 15 | Add second candidate Amit Shah, mobile `9876500001`, resume PDF. Reject him, reason `Skill mismatch` | Stage Rejected. Reason on table | |
| 16 | Add third candidate `Delete Test`, mobile `9876500002`, resume PDF. Delete with reason empty | Reason required | |
| 17 | Delete `Delete Test`, reason `Duplicate entry` | Row gone | |
| 18 | Delete Selected Ravi row | Blocked | |
| 19 | View-only user | No New / Edit / Delete / Sync | |
| 20 | Sync Website after a careers apply | New Website row. Resume opens | |

## API

List `POST /api/hrms/job-applications/list`

```json
{ "filters": { "from_date": "2026-12-30", "to_date": "2026-12-30" } }
```

```json
{ "success": true, "total": 1, "data": [{ "name": "Ravi Kumar", "mobile": "9876543210", "stage": "applied", "source": "hr" }] }
```

Create `POST /api/hrms/job-applications/create` (form-data + resume)

```json
{ "jobdocno": 21, "source": "hr", "name": "Ravi Kumar", "mobile": "9876543210", "email": "ravi.kumar.test@example.com", "dob": "2000-07-15", "gender": "male", "qualification": "ITI", "exp": "24" }
```

```json
{ "success": true, "message": "Candidate added.", "data": { "docno": 55 } }
```

Stage `POST /api/hrms/job-applications/stage`

```json
{ "docno": 55, "stage": "shortlisted" }
```

```json
{ "success": true, "message": "Stage updated." }
```
