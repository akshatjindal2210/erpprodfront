# Job Applications

Candidates of a job: apply → shortlist → interview rounds + feedback → select or reject.

|            |                                                                 |
|------------|-----------------------------------------------------------------|
| UI         | `/hrms/dashboard/job-applications` · job page `?job=<docno>&app=<docno>` · ERP preview `/careers/<Job No>` |
| API        | `POST /api/hrms/job-applications/…` · chat `job-openings/jobs/chat/…` |
| Permission | `hrms_job_application` (chat also needs `hrms_job_opening` view) |
| FE         | `recruitment/ApplicationsPage.js` (list) · `ApplicationDrawer.js` (candidate, interviews, feedback) · `JobDetailPage.js` (candidate panel + chat) |
| Tables     | `hrms_job_application`, `hrms_job_interview`, `hrms_job_comment`, `documents` |

See also: [hrms.md](./hrms.md) (roles) · [job-openings.md](./job-openings.md) (jobs)

## Flow

| Stage | Next |
|---|---|
| Applied | Accept or Reject |
| Shortlisted | Schedule round 1 or Reject |
| Interview | Feedback first → Pass: next round / Select / Reject · Fail: Reject |
| Selected / Rejected | Final |

Job closed → only Reject. All positions filled → the job closes.

## Permissions

| Action | Needs |
|---|---|
| List, open candidate | view |
| Add candidate | add |
| Edit, Accept / Select / Reject, Schedule | edit |
| Give feedback | The round's interviewer **or** edit |
| Change saved feedback | edit (last round only) |
| Delete (with reason) | delete |
| Sync Website | edit | Pull waiting website applications into the ERP, then delete them from Hostinger. Flow: [careers-website.md](./careers-website.md) |
| Candidate chat | Job Openings view + Job Applications view |

## Feedback

| Who | Form shows in |
|---|---|
| HR (edit) | Middle panel → Interviews |
| Interviewer (no edit) | Candidate chat ("Your feedback · Round N"). Once only. |

After a save, or after chat **Refresh**, the candidate, the chat and the job page reload together.

## Candidate chat

- Messages + history in one timeline.
- Your actions: bubble on the right. Others: on the left. Careers-page application: centered line.
- Delete: own message only (super admin: any). History lines cannot be deleted.
- Resume: top right of the candidate card.

## Data

| Data | API → service |
|---|---|
| List | `list` → `listApplications` |
| Candidate | `get` → `getApplicationDetail` (`next`, `rights.manage`, `me`) |
| Chat + history | `jobs/chat/app` → `getAppThread` |
| Feedback | `interviews/feedback` → `submitFeedback` |
| Careers apply | `careers/:slug/apply` → `applyPublic` |

## Limits

- An interviewer sees all candidates, not only their own.
- The interviewer dropdown lists every active user. Give interviewers both view permissions.

## Test

1. Interviewer: card in chat → save → card goes, bubble on the right.
2. Interviewer on someone else's round: no form. No Accept / Reject / Schedule.
3. HR: form in the middle panel; can edit the last round.
4. Resume shows once, top right.
