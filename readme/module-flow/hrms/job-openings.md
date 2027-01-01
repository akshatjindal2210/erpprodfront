# Job Openings

Raise a job → approve (= publish on the careers page) → work its candidates from the job page.

|            |                                                                 |
|------------|-----------------------------------------------------------------|
| UI         | `/hrms/dashboard/job-openings` · job page `?job=<docno>`        |
| API        | `POST /api/hrms/job-openings/…`                                 |
| Permission | `hrms_job_opening`                                              |
| FE         | `recruitment/Page.js` (list) · `JobDetailPage.js` (job page) · `JobDrawer.js` (new / edit / approve) |
| BE         | `recruitment/services/recruitment.service.js` · [README](../../../../backend/src/apps/hrms/modules/recruitment/README.md) |
| Tables     | `hrms_job`, `hrms_job_comment`, `documents`                     |

See also: [hrms.md](./hrms.md) (roles) · [job-applications.md](./job-applications.md) (candidates)

## Flow

```
New job → pending → Approve → published ⇄ closed (Close / Reopen, or auto-close when all filled)
                  → Reject  → edit + save → pending
Super admin edit of published / closed → pending, unapproved, off Hostinger → Approve again → published
```

## Permissions

| Action | Needs | Rule |
|---|---|---|
| List, job page, job chat | view | — |
| New job | add | Target date not in the past. Type a title; pick a matching job to fill the form |
| Edit | edit | Before approval only (after: super admin). Save of an approved job unapproves it; Approve again to publish |
| Approve / Reject | authorize | Pending only; reject needs a remark |
| Deactivate | edit | Published only; off the careers page, no new applications |
| Activate | edit | Inactive only; back on the same careers link. Needs an open position (all filled → super admin adds positions first) |
| Delete | delete | Before approval only |
| Sync Website | edit | Push published jobs + JD to Hostinger. Careers flow: [careers-website.md](./careers-website.md) |
| Delete chat message | — | Own message (super admin: any) |

## Job page

| Part | Shows |
|---|---|
| Top | Job switcher + buttons allowed by `job.rights` |
| Left | Candidates (needs Job Applications view), else the job list |
| Middle | Candidate tab or Job Details tab |
| Right | Candidate chat, or job chat |

## New job from a match

1. **New Job** → type the title. Matching jobs show in the dropdown (`#docno · department · location · status`).
2. Pick one → the form fills from that job. A past target date becomes today.
3. Change what you need. Remove attachments you don't want; only the ones left are copied.
4. **Save** → new pending job (`jobs/create` + `clonefrom`, `keepfiles`). **Cancel** → nothing.
5. The source job is never changed.

## Data

| Data | API → service |
|---|---|
| Job list | `jobs/list` → `listJobs`. Register `tab: "register"`: backend fills empty From / To (app list span, or view-days). Search submits the dates. Pending `tab: "pending"`: no date filter |
| Job page | `jobs/get` → `getJobDetail` |
| Save new (optional fill from a match) | `jobs/create` → `createJob` |
| Job chat | `jobs/chat/add` → `addChat` |
| Dropdowns | `helper/masters` → `getMasters` |

## Test

1. Viewer: job opens, no candidates, no buttons.
2. New Job → type a matching title → pick → Cancel: no job. Pick → remove a file → Save: only kept files copied.
3. Without authorize: no Approve button.
