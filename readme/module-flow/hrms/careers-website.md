# Careers website — jobs from ERP, applications back to ERP

Internal (login) APIs of Job Openings / Job Applications: [recruitment-api.md](./recruitment-api.md).

The company website (`fastener-website`) shows the jobs that HR publishes in **HRMS → Job Openings**. A candidate applies on the website; the application, resume and other files are saved in the ERP, where HR handles them like any other application.

## Flow

```mermaid
flowchart LR
  HR["HR (ERP)<br/>HRMS → Job Openings"] -->|create + approve| DB[(hrms_job)]
  DB -->|GET /api/hrms/careers| Site["Website<br/>careers.php"]
  Cand["Candidate (browser)"] -->|form + files| Proxy["Website<br/>careers-apply.php"]
  Proxy -->|POST /api/hrms/careers/:slug/apply| API["ERP backend<br/>checks + save"]
  API --> App[(hrms_job_application)]
  API --> Docs[(documents +<br/>uploads/hrms/job-openings/application/)]
  App --> HRView["ERP: application in stage Applied"]
```

1. **HR creates the job** — title, department, salary, experience, description. In the job's apply form HR sets every standard field to Required / Optional / Hidden and adds the job's own questions (text, long text, number, date, dropdown, file upload). Saved jobs are `pending`.
2. **Approve** — a user with authorize permission approves. The job becomes `published` and gets its Job No. (`JO-XXXXXX`), which is also its website link: `/careers/JO-XXXXXX`.
3. **Website lists the job** — `careers.php` reads published jobs that still have open positions. Search (keyword, department, experience) runs in the browser; the search is kept in the URL (`?q=&dept=&exp=`) so it can be shared.
4. **Candidate applies** — the job page builds the form from the job's settings (`fields`), questions (`form`) and limits (`limits`). The browser checks every field; the form goes to the website's own `careers-apply.php`, which forwards it to the ERP. The browser never calls the ERP directly.
5. **ERP checks everything again** — field rules, age vs experience, salary range, each question's type, real file type (file bytes, no scripts in PDFs), one application per mobile / email per job, 10 applies per IP per 15 minutes.
6. **Saved** — the application goes to `hrms_job_application` (stage **Applied**, source **Careers page**); files are stored on disk with a row in `documents` (`mod_type = 'hrms_job_application'`). The candidate sees the Application No. (`JA-XXXXXX`).

## Deactivate / Activate a job

| Action | Who | What happens |
|---|---|---|
| **Deactivate** | edit permission, job is Published | Status → **Inactive**. Removed from the careers page; its link shows "not open for applications". Existing applications and chat stay. |
| **Activate** | edit permission, job is Inactive | Status → **Published**. Back on the careers page with the **same link**. |

- Works both ways, any number of times (Deactivate → Activate → Deactivate …). Each one asks for an optional remark and is written to the job history.
- Buttons: job list toolbar (one button that shows **Activate** for an inactive job, otherwise **Deactivate**) and the job page header.
- When all positions are filled the job deactivates by itself. Activate then says all positions are filled — super admin edits the job to add positions first.
- Database value stays `closed` for Inactive (no migration).

## Website setup

| File | What |
|---|---|
| `include/config.php` | `$careers_api` = ERP public API (e.g. `https://erp.example.com/api/hrms/careers`), `$careers_files` = ERP base URL for job attachments. Local: `http://localhost:8888/...` |
| `careers.php` | `/careers` (list + search) and `/careers/<JobNo>` (job page + apply form) |
| `careers-apply.php` | Receives the form from the browser and forwards it to the ERP (cURL) |
| `include/careers-api.php` | ERP calls (list, one job, apply) |
| `assets/careers.js` | Search, apply form builder, validation, submit |
| `.htaccess` / `router.php` | `/careers/<JobNo>` → `careers.php` (live / local PHP server) |

Local run: `c:\xampp\php\php.exe -S localhost:8090 router.php` in the website folder (ERP backend on port 8888).

## API (public, no login) — Postman

Base: `http://localhost:8888/api/hrms/careers`

### 1. List open jobs — `GET /`

```json
{
  "success": true,
  "data": [
    {
      "slug": "JO-W25PCB",
      "title": "Graduate Engineer Trainee — Mechanical",
      "department": "Production",
      "location": "Sector-24, Faridabad",
      "jobtype": "full_time",
      "qualification": "B.Tech / B.E. Mechanical",
      "skills": "Engineering drawing, Basic manufacturing processes, MS Excel, Willingness to learn",
      "expmin": 0,
      "expmax": 0,
      "openings": 3,
      "jobtypedisplay": "Full-time",
      "experiencedisplay": "Fresher",
      "salarydisplay": "₹2,40,000 – ₹3,00,000 / year"
    }
  ]
}
```

`expmin` / `expmax` are months; `openings` = positions − filled.

### 2. One job with its apply form — `GET /:slug`

```json
{
  "success": true,
  "data": {
    "company": "H.P. FASTENERS PVT. LTD.",
    "slug": "JO-W25PCB",
    "title": "Graduate Engineer Trainee — Mechanical",
    "description": "<p>One-year trainee programme…</p>",
    "salmin": 240000,
    "salmax": 300000,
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
    "limits": { "minAge": 18, "maxAge": 65, "maxExp": 45, "workStartAge": 15, "minMonthSalary": 4167, "maxMonthSalary": 833333, "maxNotice": 180, "resumeMaxMb": 5 },
    "files": [],
    "jobtypedisplay": "Full-time",
    "experiencedisplay": "Fresher",
    "salarydisplay": "₹2,40,000 – ₹3,00,000 / year"
  }
}
```

(`limits` also has `minSalary`, `maxSalary`, `maxPositions`.)

- `fields` — mode of each standard field.
- `form` — the job's own questions; `key` is used in `answers` / `file_<key>`.
- `limits` — validation limits (the website shows the same rules).

### 3. Apply — `POST /:slug/apply`

Body: **form-data** (not raw JSON). Files as type **File**.

| Key | Type | Example | Note |
|---|---|---|---|
| `name` | Text | Ravi Kumar | Letters, spaces, dots |
| `mobile` | Text | 9876543210 | 10 digits, starts 6–9 |
| `email` | Text | ravi@example.com | |
| `dob` | Text | 2002-07-15 | Age 18–65 |
| `gender` | Text | male | `male` / `female` / `other` |
| `qualification` | Text | B.Tech Mechanical | |
| `exp` | Text | 0 | Total **months** (2 y 6 m = 30, fresher = 0) |
| `address`, `city`, `company`, `skills`, `letter` | Text | | Send only if the field is not hidden |
| `notice` | Text | 30 | Days, 0–180 |
| `cursal`, `expsal` | Text | 25000 | Monthly CTC ₹, digits only |
| `answers` | Text | `{"percent":"72%","passout":"2023"}` | JSON of question answers (by `key`) |
| `resume` | File | cv.pdf | Real PDF / DOC / DOCX, max 5 MB |
| `file_<key>` | File | marksheet.pdf | One per "File upload" question (PDF, DOC, DOCX, JPG, PNG) |

Hidden fields are ignored. Do **not** send `website` (spam trap: when filled, the reply is "success" but nothing is saved).

**Success — 200**

```json
{ "success": true, "message": "Application submitted. Thank you!", "data": { "appno": "JA-56UMRX" } }
```

**Errors** — `field` names the form field with the problem (the website shows the message under it).

| Status | When | Example body |
|---|---|---|
| 400 | Wrong / missing value | `{"success":false,"message":"Enter a valid 10 digit mobile number (starts with 6, 7, 8 or 9).","field":"mobile"}` |
| 400 | Required question empty | `{"success":false,"message":"Year of passing is required.","field":"q_passout"}` |
| 400 | File is not a real PDF / DOC | `{"success":false,"message":"Resume must be a PDF, DOC or DOCX file.","field":"resume"}` |
| 409 | Same mobile / email already applied for this job | `{"success":false,"message":"This mobile number has already applied for this job.","field":"mobile"}` |
| 404 | Job inactive, filled or wrong Job No. | `{"success":false,"message":"This job is not open for applications."}` |
| 415 | Body is not form-data | `{"success":false,"message":"Invalid form submission."}` |
| 413 | Files too large | `{"success":false,"message":"Files are too large. Each file must be 5 MB or less."}` |
| 429 | More than 10 applies from one IP in 15 minutes | `{"success":false,"message":"Too many applications. Please try again later."}` |

`field` values: standard field name (`mobile`, `dob`, `exp`, …), `q_<key>` for a question, `file_<key>` for a file question, `resume`.

### Website endpoint

`POST http://localhost:8090/careers-apply.php` — same form-data plus `slug` = `JO-W25PCB`. Returns `success`, `message` and `data.appno` or `field` (same as above).

### Testing notes

- Use a new mobile + email for each test (one application per mobile / email per job → 409).
- Over 10 applies in 15 minutes from one IP → 429 (counter is in memory; restarting the backend resets it).
- Test applications are real: delete them from **Job Applications** afterwards.
