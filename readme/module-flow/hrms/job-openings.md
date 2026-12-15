# Job Openings

Raise a job → approve (= publish on the careers page) → work its candidates from the job page.

|            |                                                                 |
|------------|-----------------------------------------------------------------|
| UI         | `/hrms/dashboard/job-openings` · job page `?job=<docno>`        |
| API        | `POST /api/hrms/job-openings/…`                                 |
| Permission | `hrms_job_opening`                                              |
| FE         | `recruitment/Page.js` (list) · `JobDetailPage.js` (job page) · `JobDrawer.js` (new / edit / approve / clone) |
| BE         | `recruitment/services/recruitment.service.js` · [README](../../../../backend/src/apps/hrms/modules/recruitment/README.md) |
| Tables     | `hrms_job`, `hrms_job_comment`, `documents`                     |

See also: [hrms.md](./hrms.md) (roles) · [job-applications.md](./job-applications.md) (candidates)

## Flow

```
New / Clone → pending → Approve → published → Close (or all filled) → closed
                      → Reject  → edit + save → pending          → Reopen (super admin)
```

## Permissions

| Action | Needs | Rule |
|---|---|---|
| List, job page, job chat | view | — |
| New job | add | Target date not in the past |
| Clone | add | Same as new job |
| Edit | edit | Before approval only (after: super admin) |
| Approve / Reject | authorize | Pending only; reject needs a remark |
| Close | edit | Published only |
| Reopen | — | Super admin only |
| Delete | delete | Before approval only |
| Delete chat message | — | Own message (super admin: any) |

## Job page

| Part | Shows |
|---|---|
| Top | Job switcher + buttons allowed by `job.rights` |
| Left | Candidates (needs Job Applications view), else the job list |
| Middle | Candidate tab or Job Details tab |
| Right | Candidate chat, or job chat |

## Clone

1. Clone opens the drawer filled from the source job. A past date becomes today.
2. Remove the attachments you don't need. Only the ones left are copied.
3. **Save** → new pending job (`jobs/create` + `clonefrom`, `keepfiles`). **Cancel** → nothing.
4. The source job is never changed.

## Data

| Data | API → service |
|---|---|
| Job list | `jobs/list` → `listJobs` |
| Job page | `jobs/get` → `getJobDetail` |
| Save new / clone | `jobs/create` → `createJob` |
| Job chat | `jobs/chat/add` → `addChat` |
| Dropdowns | `helper/masters` → `getMasters` |

## Test

1. Viewer: job opens, no candidates, no buttons.
2. Clone → Cancel: no job. Clone → remove a file → Save: only kept files copied.
3. Without authorize: no Approve button.
