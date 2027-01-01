# Website sync

Candidate website par apply karta hai. Application pehle Hostinger par rukti hai. ERP **Sync Website** se usko uthata hai. Timer nahi hai.

Pehle [job-openings.md](./job-openings.md) se job publish karo, JD `cnc-jd.pdf`.

Poori samajh: [careers-website.md](../../module-flow/hrms/careers-website.md). Tables: `backend/src/apps/website/schema.sql`.

## Sample apply

| Field | Value |
|---|---|
| URL | `/careers/<Job No>` |
| Name | `Neha Singh` |
| Mobile | `9988776655` |
| Email | `neha.singh.test@example.com` |
| DOB | `1999-03-20` |
| Gender | `Female` |
| Qualification | `ITI` |
| Experience | `18` months |
| Resume | `neha-resume.pdf` |
| ITI certificate | `neha-iti.pdf` |

Use a new mobile and email each run.

## What moves

1. Approve job → Hostinger `job` + JD file.
2. Candidate apply → Hostinger `job_application` + resume in `assets/careers`. ERP list does not show Neha yet.
3. Job Applications → Sync Website → ERP saves Neha + resume → Hostinger application row deleted only after ERP store is confirmed. Any issue: Hostinger row stays.
4. Job Close → Hostinger job + JD deleted. ERP job files stay.
5. Settings → Website → Sync Website → missing tables created, settings copied, published jobs pushed.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Job still Pending. Open careers | Job not listed. Hostinger has no JD | |
| 2 | Approve job. Open careers job page | Job listed. JD `cnc-jd.pdf` opens | |
| 3 | Apply with Sample + resume | Form opens on Personal. Next needs that step. Experience, Documents, then Review. Submit Application. Application No. `JA-…`. Mail sent | |
| 3a | Apply → Next with empty name | Stays on Personal. Name error. Later steps stay closed | |
| 3b | Review → Edit on Personal | Personal step opens with the same values | |
| 3c | Open apply form | Step numbers sit above Personal details. Step boxes and the Personal heading do not overlap. Next stays at the bottom of the form | |
| 4 | Open ERP Job Applications | Neha **not** in ERP yet | |
| 5 | Hostinger files | `job_application` has Neha. `assets/careers` has the resume. Opening `/assets/careers/...` is blocked | |
| 6 | Apply again with same mobile | Already applied | |
| 7 | Documents step, no resume, Next | Resume required. Review does not open | |
| 8 | Job Applications → Sync Website | Toast `1 application synced.` ERP shows Neha, Application No `JA-…`, Job `JO-…`, Source Website, resume opens | |
| 9 | Hostinger after sync | Application row gone. File rows gone. Job + JD still there | |
| 9a | Sync has any issue: save fail, missing resume, duplicate, job closed | Hostinger application row stays. Delete only after ERP application and resume are stored | |
| 9b | Same mobile/email already Applied in ERP. Sync Website | ERP application updates. Hostinger row deleted | |
| 9c | Same mobile/email already past Applied, or mobile and email match two ERP rows | Toast names the ERP application. Hostinger row stays | |
| 10 | New apply with a fresh mobile. Job Openings → Sync Website | Jobs refresh. That waiting application still on Hostinger | |
| 11 | Close job | Careers job gone. Hostinger `job` / `job_file` gone | |
| 11a | Super admin edits a published job and Save | Job Pending, unapproved. Careers job gone. Hostinger `job` / `job_file` gone until Approve again | |
| 12 | Sync with wrong Hostinger password | Error. Waiting application stays on Hostinger | |
| 13 | Settings → Website → Sync Website | Toast says settings synced. Mail from name is in Hostinger `website_config` | |
| 14 | Drop all 6 website tables. Settings → Website → Save one field | Tables exist again. `website_config` has the settings | |
| 15 | Drop all 6 website tables. Settings → Website → Sync Website | Tables exist. Settings copied. Published jobs listed on careers | |
| 16 | Open careers on the site URL saved in Website settings | Same jobs as ERP published list | |

## API

Apply `POST /careers-apply` (form-data)

```json
{ "slug": "JO-AB12CD", "name": "Neha Singh", "mobile": "9988776655", "email": "neha.singh.test@example.com", "dob": "1999-03-20", "gender": "female", "qualification": "ITI", "exp": "18" }
```

```json
{ "success": true, "message": "Application submitted. Thank you!", "data": { "appno": "JA-56UMRX" } }
```

Job sync `POST /api/hrms/job-openings/jobs/sync-website` body `{}`

```json
{ "success": true, "message": "1 published job synced.", "data": { "count": 1, "hostinger": true } }
```

Application sync `POST /api/hrms/job-applications/sync-website` body `{}`

```json
{ "success": true, "message": "1 application synced.", "data": { "saved": 1, "skipped": [], "hostinger": true } }
```

Website settings sync `POST /api/app-config/sync-website` body `{ "permission_module": "app_configuration", "permission_action": "edit" }`

```json
{ "success": true, "message": "Website settings synced. 1 published job synced.", "data": { "count": 1, "hostinger": true } }
```
