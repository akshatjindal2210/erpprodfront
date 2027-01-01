# HRMS

|      |                                                  |
|------|--------------------------------------------------|
| UI   | `/hrms/dashboard/`                               |
| API  | `POST /api/hrms/` · website sync `/api/hrms/job-openings/jobs/sync-website` · `/api/hrms/job-applications/sync-website` · settings `/api/app-config/sync-website` |
| Gate | `app_hrms`                                       |
| FE   | `frontend/src/apps/hrms/` (menu: `lib/config/navRegistry.js`) |
| BE   | `backend/src/apps/hrms/` (routes: `routes/index.js`) |

## Screens

| Screen | URL (`/hrms/dashboard/…`) | Permission | Doc |
|---|---|---|---|
| Employee Master | `employees` | `hrms_employee` | — |
| Daily Attendance | `attendance` | `hrms_attendance` | [formula.md](../formula.md) §5 |
| OT Approval | `ot-approval` | `hrms_ot_approval` | — |
| Gate Pass | `gate-pass` | `hrms_gate_pass` | — |
| Job Openings | `job-openings` | `hrms_job_opening` | [job-openings.md](./job-openings.md) |
| Job Applications | `job-applications` | `hrms_job_application` | [job-applications.md](./job-applications.md) |
| Leave | `leave` | `hrms_leave` | — |
| Loan | `loan` | `hrms_loan` | — |
| Deduction | `loan-deduction` | `hrms_deduction` | — |
| Attendance Log | `attendance-log` | `hrms_attendance_log` | — |
| Live Attendance | `attendance-live` | super admin | — |
| Activity Logs | `logs` | `hrms_activity_logs` | — |
| Careers website | public `/careers` · ERP settings Website | public / `app_configuration` | [careers-website.md](./careers-website.md) |

## Permissions

- Set in **User → Permissions** (view / add / edit / authorize / delete). Attribute permissions count too. Super admin can do everything.
- The backend checks every call (route + service). The screen only hides buttons.

## Hiring roles

| Role | Job Openings | Job Applications | Can do |
|---|---|---|---|
| Viewer | view | — | See jobs + job chat, no candidates |
| Interviewer | view | view | See candidates; give own round's feedback **in the chat** (once) |
| HR | view, add, edit | view, add, edit | Jobs, close; candidates, stages, interviews; feedback in the **middle panel** |
| Approver | HR + authorize | HR | Approve / reject jobs |
| Super admin | all | all | Also: edit approved job (save unapproves it), delete any chat message |

## Settings

| Key | Where | What |
|---|---|---|
| `hrms_overtime_buffer_minutes` | Settings → App Configuration → HRMS | OT grace, 10–120 min (default 30) |
| `HRMS_LOAN_AMOUNT` | `backend/.../hrms/lib/config/app.config.js` | Loan ₹1 – ₹1 crore |
| Labels, limits, `JOBNO_PREFIX` / `APPNO_PREFIX` | `backend/.../hrms/lib/config/recruitment.config.js` | Hiring values |

Version notes: [v5.2.14](../../version-notes/v5.2.14.md)
