# Recruitment — internal API (login required)

ERP screens **Job Openings** and **Job Applications** use these APIs. Public careers pages and website sync: [careers-website.md](./careers-website.md).

- Base URL: `http://localhost:8888/api/hrms` (live: `https://<erp-domain>/api/hrms`)
- Every call is **POST**. Body is **raw JSON**, except the calls marked **form-data** (they carry files).
- Success: `{ "success": true, ... }`. Error: `{ "success": false, "message": "...", "field"?: "..." }`; `field` = the form field with the problem.
- `docno` = internal id (number). `slug` = Job No. (`JO-XXXXXX`), `appno` = Application No. (`JA-XXXXXX`).

## 1. Login in Postman

`POST http://localhost:8888/api/core/auth/login`

```json
{ "username": "your.username", "password": "your-password" }
```

The response sets the cookie **`auth_token`**. Postman keeps it and sends it with the next calls to the same host, so nothing else is needed. You can also copy the cookie value and send the header `Authorization: Bearer <auth_token>`.

| Status | Body |
|---|---|
| 401 | `{"success":false,"message":"Unauthorized — no token"}` / `"Token expired"` / `"Invalid token"` |
| 403 | `{"success":false,"message":"You have no access."}` (no permission for that action) |

## 2. Permissions

| Module | view | add | edit | authorize | delete |
|---|---|---|---|---|---|
| `hrms_job_opening` | list, job page, chat | create / clone job | edit before approval, deactivate / activate | approve / reject | delete before approval |
| `hrms_job_application` | list, detail, own interview feedback | add candidate | edit, stage, schedule interview | — | delete |

Super admin can do everything (and can edit a job after approval).

## 3. Job Openings — `/job-openings`

| Endpoint | Permission | Body | Does |
|---|---|---|---|
| `/jobs/list` | view | JSON | All jobs |
| `/jobs/get` | view | JSON | One job + files, chat, applications, history |
| `/jobs/create` | add | **form-data** | New job → `pending` |
| `/jobs/update` | edit | **form-data** | Edit job |
| `/jobs/approve` | authorize | JSON | Approve (publish) / reject |
| `/jobs/close` | edit | JSON | **Deactivate** (published → inactive) |
| `/jobs/reopen` | edit | JSON | **Activate** (inactive → published) |
| `/jobs/delete` | delete | JSON | Delete before approval |
| `/jobs/chat/add` | view | **form-data** | Message in job / application chat |
| `/jobs/chat/app` | view | JSON | One application's chat + history |
| `/jobs/chat/delete` | view | JSON | Delete own message |
| `/helper/jobs` | page permission | JSON | Job list for the Job Applications page |
| `/helper/masters` | page permission | JSON | Departments, users, dropdown options, limits |

### 3.1 List jobs — `POST /job-openings/jobs/list`

```json
{ "filters": { "tab": "register" } }
```

Register: `tab: "register"`. Empty From / To → app list span (IST), or the user's `can_view_days` if that is shorter. The response `filters` are the dates the backend used. The page fills From / To from that response and Search sends the chosen dates. Pending: `tab: "pending"` and no date filter. Other callers may still send `from_date` / `to_date` only.

```json
{ "filters": { "tab": "register", "from_date": "2026-12-01", "to_date": "2026-12-31" } }
```

Response:

```json
{
  "success": true,
  "total": 1,
  "filters": { "from_date": "2026-12-24", "to_date": "2026-12-30" },
  "data": [
    {
      "docno": 10,
      "slug": "JO-W25PCB",
      "title": "Graduate Engineer Trainee — Mechanical",
      "description": "<p>One-year trainee programme…</p>",
      "department": "Production",
      "location": "Sector-24, Faridabad",
      "jobtype": "full_time",
      "opening": "new",
      "positions": 3,
      "filled": 0,
      "qualification": "B.Tech / B.E. Mechanical",
      "expmin": 0,
      "expmax": 0,
      "salmin": 240000,
      "salmax": 300000,
      "salper": "year",
      "skills": "Engineering drawing, Basic manufacturing processes, MS Excel",
      "reason": "Annual trainee batch.",
      "priority": "medium",
      "targetdt": "2027-02-17",
      "daysleft": 57,
      "status": "published",
      "approved": true,
      "form": [
        { "key": "percent", "type": "text", "label": "B.Tech percentage / CGPA", "width": "half", "required": true },
        { "key": "passout", "type": "select", "label": "Year of passing", "width": "half", "required": true, "options": ["2027", "2026", "…", "2010"] }
      ],
      "fields": {
        "name": "required", "mobile": "required", "email": "required", "dob": "required", "gender": "required",
        "address": "optional", "city": "optional", "qualification": "required", "exp": "optional",
        "company": "hidden", "notice": "hidden", "cursal": "hidden", "expsal": "hidden",
        "skills": "optional", "letter": "optional", "resume": "required"
      },
      "userc": "HR", "datec": "2026-12-22T10:45:37.303Z",
      "usere": "HR", "datee": "2026-12-22T12:29:23.038Z",
      "usera": "HR", "datea": "2026-12-22T10:45:37.303Z",
      "remark": null,
      "applied": 0,
      "stagecount": {},
      "statusdisplay": "Published",
      "prioritydisplay": "Medium",
      "jobtypedisplay": "Full-time",
      "openingdisplay": "New",
      "experiencedisplay": "Fresher",
      "salarydisplay": "₹2,40,000 – ₹3,00,000 / year",
      "duestate": "on_track",
      "duedisplay": "57d left",
      "rights": { "edit": false, "approve": false, "close": true, "reopen": false, "delete": false, "clone": true, "addCandidate": true, "manage": true }
    }
  ]
}
```

- `status`: `pending` · `published` · `rejected` · `closed` (shown **Inactive**).
- `stagecount` = applications per stage, e.g. `{ "applied": 4, "interview": 1 }`.
- `rights` = what the logged-in user may do on this job (buttons use it). `close` = can Deactivate, `reopen` = can Activate.
- `duestate`: `overdue` / `on_track` / `""` (inactive or rejected).

### 3.2 One job — `POST /job-openings/jobs/get`

```json
{ "docno": 10 }
```

```json
{
  "success": true,
  "data": {
    "job": { "docno": 10, "slug": "JO-W25PCB", "title": "…", "rights": { "…": "same as list" } },
    "files": [
      { "uuid": "3f2a…", "path": "uploads/hrms/job-openings/job/abc.pdf", "name": "JD.pdf", "by": "HR", "at": "2026-12-22T10:45:37.303Z" }
    ],
    "chat": [
      {
        "chat_id": 31,
        "message": "Please share 2 more profiles.",
        "sender_name": "HR",
        "created_at": "2026-12-22T11:00:00.000Z",
        "is_own": true,
        "can_delete": true,
        "reply": null,
        "attachments": [{ "file_name": "list.xlsx", "file_path": "uploads/…/list.xlsx" }]
      }
    ],
    "appsallowed": true,
    "applications": [ { "…": "same row as Job Applications list (4.1)" } ],
    "history": [
      { "docno": 19, "jobdocno": 10, "appdocno": null, "type": "log", "message": "Job created: … — sent for approval", "userc": "HR", "datec": "2026-12-22T10:45:37.303Z" },
      { "docno": 20, "jobdocno": 10, "appdocno": null, "type": "log", "message": "Approved and published (Job No. JO-W25PCB)", "userc": "HR", "datec": "2026-12-22T10:45:37.304Z" }
    ]
  }
}
```

`applications` is filled only when `appsallowed` = true (user has Job Applications view).

### 3.3 Create job — `POST /job-openings/jobs/create` (form-data)

| Key | Type | Required | Example / rule |
|---|---|---|---|
| `title` | Text | yes | Graduate Engineer Trainee — Mechanical (max 200) |
| `department` | Text | yes | Production (must exist in Departments) |
| `jobtype` | Text | yes | `full_time` · `part_time` · `contract` · `internship` |
| `opening` | Text | yes | `new` · `replacement` · `additional` · `temporary` |
| `positions` | Text | yes | 3 (1–500) |
| `expmin` | Text | yes | 0 (**months**) |
| `expmax` | Text | | 24 (months, ≥ expmin) |
| `targetdt` | Text | yes | 2027-02-17 (not in the past) |
| `priority` | Text | | `low` · `medium` (default) · `high` · `urgent` |
| `salper` | Text | | `month` (default) · `year` |
| `salmin`, `salmax` | Text | | 240000 / 300000 (₹; per year 50,000 – 1,00,00,000, monthly × 12) |
| `location`, `qualification`, `skills`, `reason` | Text | | |
| `description` | Text | | HTML from the editor |
| `form` | Text | | JSON: questions (see below) |
| `fields` | Text | | JSON: field modes, e.g. `{"company":"hidden","exp":"optional"}` |
| `attachments` | File | | Up to 5 (PDF, DOC, DOCX, JPG, PNG) |
| `clonefrom` | Text | | Docno of a job to fill from |
| `keepfiles` | Text | | JSON list of that job's file `uuid`s to copy |

`form` example (max 30 questions, max 10 of type `file`):

```json
[
  { "key": "percent", "label": "B.Tech percentage / CGPA", "type": "text", "required": true, "width": "half" },
  { "key": "passout", "label": "Year of passing", "type": "select", "required": true, "options": ["2026", "2025", "2024"] },
  { "key": "marksheet", "label": "Final marksheet", "type": "file", "required": false }
]
```

`type`: `text` · `textarea` · `number` · `date` · `select` · `file`. `width`: `half` · `full`. `key` optional (made from the label).
`fields` modes: `required` · `optional` · `hidden` for `dob, gender, address, city, qualification, exp, company, notice, cursal, expsal, skills, letter, resume` (`name`, `mobile`, `email` are always required).

```json
{ "success": true, "message": "Job saved and sent for approval.", "data": { "docno": 12 } }
```

### 3.4 Update job — `POST /job-openings/jobs/update` (form-data)

Same keys as create, plus:

| Key | Example | Note |
|---|---|---|
| `docno` | 12 | required |
| `removefiles` | `["3f2a…"]` | JSON list of file `uuid`s to remove |

Before approval: edit permission (a rejected job goes back to `pending`). After approval: super admin only. Save unapproves the job (`approved = false`, `status = pending`), keeps the Job No, and takes it off Hostinger until Approve again. `positions` cannot go below `filled`.

```json
{ "success": true, "message": "Job updated and sent for approval again." }
```

### 3.5 Approve / reject — `POST /job-openings/jobs/approve`

```json
{ "docno": 12, "action": "approve", "remark": "" }
```

```json
{ "docno": 12, "action": "reject", "remark": "Budget not approved" }
```

Remark is required for reject. Approve gives the Job No. and puts the job on the careers page.

```json
{ "success": true, "message": "Job approved and published." }
```

```json
{ "success": true, "message": "Job rejected." }
```

### 3.6 Deactivate — `POST /job-openings/jobs/close`

```json
{ "docno": 10, "remark": "Hiring on hold" }
```

```json
{ "success": true, "message": "Job deactivated." }
```

### 3.7 Activate — `POST /job-openings/jobs/reopen`

```json
{ "docno": 10, "remark": "Hiring again" }
```

```json
{ "success": true, "message": "Job activated." }
```

`remark` optional for both. Can be done again and again (Deactivate → Activate → Deactivate …).

| Status | When | Message |
|---|---|---|
| 403 | Deactivate a job that is not published | Only an active (published) job can be deactivated. |
| 403 | Activate a job that is not inactive | Only an inactive job can be activated. |
| 400 | Activate when all positions are filled | All 3 positions are filled — edit the job to add positions first. |
| 409 | Someone changed it at the same time | Job status changed. Please refresh. |

### 3.8 Delete

`POST /job-openings/jobs/delete` → `{ "docno": 13 }` (only `pending` / `rejected`)

```json
{ "success": true, "message": "Job deleted." }
```

### 3.9 Chat

**Add** — `POST /job-openings/jobs/chat/add` (form-data)

| Key | Type | Note |
|---|---|---|
| `jobdocno` | Text | required |
| `appdocno` | Text | set = that application's chat; empty = job chat |
| `message` | Text | max 4000 (message or file required) |
| `replyto` | Text | `chat_id` of a message in the same chat |
| `files` | File | up to 5 |

Response: the whole chat after saving (`data` = list, same shape as `chat` in 3.2).

**Application chat + history** — `POST /job-openings/jobs/chat/app`

```json
{ "jobdocno": 10, "appdocno": 41 }
```

```json
{ "success": true, "data": { "chat": [], "history": [ { "docno": 52, "type": "log", "message": "Accepted (shortlisted) — Applied → Shortlisted", "userc": "HR", "datec": "…" } ] } }
```

**Delete** — `POST /job-openings/jobs/chat/delete` → `{ "docno": 31 }` (own message; super admin any). Response: chat list after delete.

### 3.10 Helpers

Body needs the calling page's permission:

```json
{ "permission_module": "hrms_job_application", "permission_action": "view" }
```

`/helper/jobs` (allowed: `hrms_job_application` view / add / edit):

```json
{
  "success": true,
  "total": 1,
  "data": [
    {
      "docno": 10, "title": "Graduate Engineer Trainee — Mechanical", "department": "Production",
      "status": "published", "statusdisplay": "Published", "positions": 3, "filled": 0,
      "experiencedisplay": "Fresher", "salarydisplay": "₹2,40,000 – ₹3,00,000 / year",
      "form": [], "fields": {}, "canapply": true
    }
  ]
}
```

`/helper/masters` (allowed: `hrms_job_opening` view / add / edit / authorize, `hrms_job_application` view / add / edit):

```json
{
  "success": true,
  "data": {
    "departments": [{ "value": "Production", "label": "Production" }],
    "users": [{ "username": "ajaynpd", "name": "Ajay", "department": "Design", "designation": "Manager" }],
    "limits": { "minAge": 18, "maxAge": 65, "maxExp": 45, "workStartAge": 15, "minSalary": 50000, "maxSalary": 10000000, "minMonthSalary": 4167, "maxMonthSalary": 833333, "maxNotice": 180, "maxPositions": 500, "resumeMaxMb": 5 },
    "candidatefields": [{ "key": "name", "label": "Full name", "locked": true }, { "key": "dob", "label": "Date of birth", "mode": "required" }],
    "suggest": { "titles": ["…"], "locations": ["Sector-24, Faridabad"], "qualifications": ["B.Tech / B.E. Mechanical", "ITI"] },
    "options": {
      "status": [{ "value": "pending", "label": "Pending" }, { "value": "published", "label": "Published" }, { "value": "rejected", "label": "Rejected" }, { "value": "closed", "label": "Inactive" }],
      "priority": [], "jobtype": [], "opening": [], "fieldmode": [], "salper": [], "fieldtype": [], "fieldwidth": [],
      "experience": [{ "value": 0, "label": "Fresher" }, { "value": 3, "label": "3 months" }],
      "due": [{ "value": "overdue", "label": "Overdue" }, { "value": "on_track", "label": "On track" }]
    }
  }
}
```

`users` = active users (interviewer list). Other `options` lists hold the same values as the tables above.

## 4. Job Applications — `/job-applications`

| Endpoint | Permission | Body | Does |
|---|---|---|---|
| `/list` | view | JSON | All applications |
| `/get` | view | JSON | One application + interviews, history, next step |
| `/create` | add | **form-data** | Add candidate (HR / reference) |
| `/update` | edit | JSON | Edit candidate details |
| `/stage` | edit | JSON | Shortlist / select / reject |
| `/delete` | delete | JSON | Delete with reason |
| `/interviews/schedule` | edit | JSON | Schedule next round |
| `/interviews/feedback` | view | JSON | Interview feedback |

### 4.1 List — `POST /job-applications/list`

```json
{ "filters": { "from_date": "2026-12-01", "to_date": "2026-12-31" } }
```

```json
{
  "success": true,
  "total": 1,
  "data": [
    {
      "docno": 41,
      "appno": "JA-56UMRX",
      "jobdocno": 10,
      "jobtitle": "Graduate Engineer Trainee — Mechanical",
      "jobstatus": "published",
      "name": "Ravi Kumar",
      "mobile": "9876543210",
      "email": "ravi@example.com",
      "dob": "2002-07-15",
      "age": 24,
      "gender": "male",
      "address": null,
      "city": "Faridabad",
      "qualification": "B.Tech Mechanical",
      "exp": 0,
      "expdisplay": "Fresher",
      "company": null,
      "cursal": null,
      "expsal": null,
      "notice": null,
      "skills": "AutoCAD",
      "letter": null,
      "resume": "8c1d…",
      "source": "public",
      "stage": "applied",
      "answers": [
        { "key": "percent", "label": "B.Tech percentage / CGPA", "type": "text", "value": "72%" },
        { "key": "passout", "label": "Year of passing", "type": "select", "value": "2024" }
      ],
      "rejreason": null,
      "rounds": 0,
      "userc": null, "datec": "2026-12-22T11:30:00.000Z", "usere": null, "datee": null,
      "rights": { "edit": true, "delete": true }
    }
  ]
}
```

- `stage`: `applied` · `shortlisted` · `interview` · `selected` · `rejected`.
- `source`: `public` (careers page) · `website` · `hr` · `reference`.
- `exp` in months; `cursal` / `expsal` monthly ₹; `resume` = file uuid; `rounds` = interviews scheduled.

### 4.2 One application — `POST /job-applications/get`

```json
{ "docno": 41 }
```

```json
{
  "success": true,
  "data": {
    "application": {
      "…": "same fields as the list row",
      "jobform": [],
      "resumefile": { "uuid": "8c1d…", "path": "uploads/hrms/job-openings/application/cv.pdf", "name": "Resume: cv.pdf", "by": null, "at": "…" },
      "answers": [
        { "key": "marksheet", "label": "Final marksheet", "type": "file", "value": "9e7b…", "file": { "uuid": "9e7b…", "path": "uploads/…", "name": "Final marksheet: m.pdf", "by": null, "at": "…" } }
      ]
    },
    "interviews": [
      {
        "docno": 7, "appdocno": 41, "round": 1, "intdt": "2026-12-24T05:30:00.000Z", "mode": "offline",
        "interviewer": "ajaynpd", "interviewername": "Ajay", "rating": null, "feedback": null, "result": null,
        "userc": "HR", "datec": "…", "usere": null, "datee": null
      }
    ],
    "history": [ { "docno": 50, "type": "log", "message": "Application JA-56UMRX received from Ravi Kumar (Careers page)", "userc": null, "datec": "…" } ],
    "rights": { "manage": true },
    "next": { "accept": false, "schedule": false, "select": false, "reject": true, "hint": "Round 1 feedback pending — the interviewer or HR gives feedback first." },
    "me": "hr.user"
  }
}
```

`next` = which buttons are allowed now, `hint` = what to do next. `me` = logged-in username (to know if you are the interviewer).

### 4.3 Add candidate — `POST /job-applications/create` (form-data)

Same keys as the public apply ([careers-website.md](./careers-website.md), section "Apply"), plus:

| Key | Example | Note |
|---|---|---|
| `jobdocno` | 10 | Published job with an open position |
| `source` | `hr` | `hr` or `reference` |

```json
{ "success": true, "message": "Candidate added.", "data": { "docno": 42 } }
```

### 4.4 Edit — `POST /job-applications/update`

```json
{
  "docno": 41,
  "name": "Ravi Kumar",
  "mobile": "9876543210",
  "email": "ravi@example.com",
  "dob": "2002-07-15",
  "gender": "male",
  "qualification": "B.Tech Mechanical",
  "exp": 6,
  "city": "Faridabad",
  "skills": "AutoCAD, SolidWorks",
  "source": "reference",
  "answers": "{\"percent\":\"74%\",\"passout\":\"2024\"}"
}
```

Same checks as a new application. Files and file answers stay as they are. `source` can change only for HR / reference entries. `answers` can be a JSON string or an object.

```json
{ "success": true, "message": "Application updated." }
```

`400 Nothing changed.` when no value changed.

### 4.5 Stage — `POST /job-applications/stage`

```json
{ "docno": 41, "stage": "shortlisted" }
```

```json
{ "docno": 41, "stage": "rejected", "reason": "Not enough experience" }
```

```json
{ "docno": 41, "stage": "selected" }
```

| `stage` | Allowed when |
|---|---|
| `shortlisted` | Applied |
| `selected` | Last interview round = pass, job published, position open |
| `rejected` | Any open stage (`reason` required) |

`interview` is set by scheduling a round (4.6). When the last position is filled the job deactivates by itself.

```json
{ "success": true, "message": "Stage updated." }
```

Not allowed now → `400` with the `next.hint` text, e.g. `"New application — review the details, then Accept (shortlist) or Reject."`

### 4.6 Schedule interview — `POST /job-applications/interviews/schedule`

```json
{ "appdocno": 41, "intdt": "2026-12-24T11:00:00+05:30", "mode": "offline", "interviewer": "ajaynpd" }
```

- `mode`: `online` · `offline` · `phone`.
- `interviewer` = username of an active user (from `/helper/masters` → `users`).
- Round number is automatic. Allowed after shortlist, or after a passed round.

```json
{ "success": true, "message": "Interview scheduled." }
```

### 4.7 Feedback — `POST /job-applications/interviews/feedback`

```json
{ "docno": 7, "rating": 4, "result": "pass", "feedback": "Good basics, clear on forging process." }
```

- `docno` = interview docno (from `interviews` in 4.2).
- `rating` 1–5, `result` `pass` / `fail`, `feedback` required (max 2000).
- First feedback: the interviewer or a user with edit permission. Changing saved feedback: edit permission only, and only for the latest round.

```json
{ "success": true, "message": "Feedback saved." }
```

### 4.8 Delete — `POST /job-applications/delete`

```json
{ "docno": 41, "reason": "Duplicate entry" }
```

```json
{ "success": true, "message": "Application deleted." }
```

A selected candidate cannot be deleted (`400 A selected candidate cannot be deleted.`).

## 5. Common errors

| Status | Example |
|---|---|
| 400 | `{"success":false,"message":"Target date cannot be in the past."}` |
| 400 | `{"success":false,"message":"Enter a valid email.","field":"email"}` |
| 400 | `{"success":false,"message":"Invalid docno."}` |
| 401 | `{"success":false,"message":"Unauthorized — no token"}` |
| 403 | `{"success":false,"message":"You have no access."}` |
| 403 | `{"success":false,"message":"Job is published. Only super admin can edit it after approval."}` |
| 404 | `{"success":false,"message":"Job not found."}` / `"Application not found."` |
| 409 | `{"success":false,"message":"This mobile number has already applied for this job.","field":"mobile"}` |
| 409 | `{"success":false,"message":"Job status changed. Please refresh."}` |
| 500 | `{"success":false,"message":"Server error."}` |

Every write is saved in the job / application history (`history`) and the activity log.
