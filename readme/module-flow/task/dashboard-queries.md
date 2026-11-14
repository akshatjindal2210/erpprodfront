# Task Dashboard — queries

`{{userId}}` · `{{fromDate}}` · `{{toDate}}`

**Final paste pack (this session):** [dashboard-final.md](./dashboard-final.md)

| Section | Use |
|---------|-----|
| [Unified role KPIs](#unified-role-based--ek-query-sabke-liye) | **SA / Admin / Manager / User — ek query** |
| [Task KPI](#task-kpi) | number cards (My only) |
| [Task Table](#task-table) | list widgets |
| [Manager / Sub](#manager--subordinates) | team-only pack |
| [CL KPI](#cl-kpi) | CL number cards |
| [CL Table](#cl-table) | CL list widgets |
| [Graph queries](#graph-queries-alag) | pie / bar / line (`name` · `value`) |

---

# Unified role-based — ek SELECT sabke liye

**Mat use karo** `JOIN mst_users me ON me.id = {{userId}}`  
SA pe `= {{userId}}` → `IS NOT NULL` ho jata hai → saare users × tasks = **galat bada count**.

Session tokens use karo (login user se, filter se nahi):

| Token | Matlab |
|-------|--------|
| `{{type}}` | super_admin / admin / user / … |
| `{{designationId}}` | designation id |
| `{{departmentId}}` | department id |
| `{{userId}}` | normal user apni filter (sirf `IN (...)` / compare pe) |

| Login | Dekhega |
|-------|---------|
| SA / Admin / EA | sab |
| Manager | department team |
| User | apni |

## Completed

```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE t.status = 'completed'
  AND (
    {{type}} IN ('super_admin', 'admin', 'executive_assistant')
    OR (
      EXISTS (
        SELECT 1 FROM mst_designations dg
        WHERE dg.id = {{designationId}}
          AND LOWER(dg.name) = 'manager'
      )
      AND EXISTS (
        SELECT 1 FROM mst_users u
        WHERE u.department_id = {{departmentId}}
          AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
      )
    )
    OR (
      {{type}} = 'user'
      AND NOT EXISTS (
        SELECT 1 FROM mst_designations dg
        WHERE dg.id = {{designationId}}
          AND LOWER(dg.name) = 'manager'
      )
      AND {{userId}} IN (t.current_holder_id, t.created_by, t.first_assigned_to, t.assigned_by)
    )
  )
```

## Total Tasks

```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE (
    {{type}} IN ('super_admin', 'admin', 'executive_assistant')
    OR (
      EXISTS (
        SELECT 1 FROM mst_designations dg
        WHERE dg.id = {{designationId}}
          AND LOWER(dg.name) = 'manager'
      )
      AND EXISTS (
        SELECT 1 FROM mst_users u
        WHERE u.department_id = {{departmentId}}
          AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
      )
    )
    OR (
      {{type}} = 'user'
      AND NOT EXISTS (
        SELECT 1 FROM mst_designations dg
        WHERE dg.id = {{designationId}}
          AND LOWER(dg.name) = 'manager'
      )
      AND {{userId}} IN (t.current_holder_id, t.created_by, t.first_assigned_to, t.assigned_by)
    )
  )
```

## Open Tasks

```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE t.status <> 'completed'
  AND (
    {{type}} IN ('super_admin', 'admin', 'executive_assistant')
    OR (
      EXISTS (
        SELECT 1 FROM mst_designations dg
        WHERE dg.id = {{designationId}}
          AND LOWER(dg.name) = 'manager'
      )
      AND EXISTS (
        SELECT 1 FROM mst_users u
        WHERE u.department_id = {{departmentId}}
          AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
      )
    )
    OR (
      {{type}} = 'user'
      AND NOT EXISTS (
        SELECT 1 FROM mst_designations dg
        WHERE dg.id = {{designationId}}
          AND LOWER(dg.name) = 'manager'
      )
      AND {{userId}} IN (t.current_holder_id, t.created_by, t.first_assigned_to, t.assigned_by)
    )
  )
```

## Pending

```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE t.status = 'pending'
  AND (
    {{type}} IN ('super_admin', 'admin', 'executive_assistant')
    OR (
      EXISTS (
        SELECT 1 FROM mst_designations dg
        WHERE dg.id = {{designationId}}
          AND LOWER(dg.name) = 'manager'
      )
      AND EXISTS (
        SELECT 1 FROM mst_users u
        WHERE u.department_id = {{departmentId}}
          AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
      )
    )
    OR (
      {{type}} = 'user'
      AND NOT EXISTS (
        SELECT 1 FROM mst_designations dg
        WHERE dg.id = {{designationId}}
          AND LOWER(dg.name) = 'manager'
      )
      AND {{userId}} IN (t.current_holder_id, t.created_by, t.first_assigned_to, t.assigned_by)
    )
  )
```

Baaki KPIs: same `AND ( {{type}} … )` block, sirf pehli status line badlo.

---

## Task KPI

**Today**
```sql
SELECT COUNT(*) AS total FROM task_tasks
WHERE current_holder_id = {{userId}}
  AND created_at BETWEEN {{fromDate}} AND {{toDate}}
```

**Pending**
```sql
SELECT COUNT(*) AS total FROM task_tasks
WHERE current_holder_id = {{userId}}
  AND status = 'pending'
  AND created_at BETWEEN {{fromDate}} AND {{toDate}}
```

**Completed**
```sql
SELECT COUNT(*) AS total FROM task_tasks
WHERE current_holder_id = {{userId}}
  AND status = 'completed'
  AND created_at BETWEEN {{fromDate}} AND {{toDate}}
```

**Total**
```sql
SELECT COUNT(*) AS total FROM task_tasks
WHERE current_holder_id = {{userId}}
  AND created_at BETWEEN {{fromDate}} AND {{toDate}}
```

## Task Table

Widget type = **TABLE**. Same 3 scopes as KPI.

| Scope | Filter | Matlab |
|-------|--------|--------|
| **A. My** | `current_holder_id = {{userId}}` | Assigned to Me |
| **A2. All My related** | created / first / holder / assigned_by | meri related saari |
| **B. Manager / Sub** | department team | team ki list |
| **C. All** | no user filter | SA / Reports |

**Columns:** Title · Priority · Status · Due · Category · Assigned By · Assigned To · Created

---

### A. My table (Assigned to Me)

```sql
SELECT
  t.title,
  t.priority,
  t.status,
  TO_CHAR(t.due_date, 'DD Mon YYYY') AS due_date,
  COALESCE(cat.name, '') AS category,
  ab.name AS assigned_by,
  h.name AS assigned_to,
  TO_CHAR(t.created_at, 'DD Mon YYYY') AS created_at
FROM task_tasks t
LEFT JOIN task_categories cat ON cat.id = t.category_id
LEFT JOIN mst_users ab ON ab.id = t.assigned_by
LEFT JOIN mst_users h ON h.id = t.current_holder_id
WHERE t.current_holder_id = {{userId}}
ORDER BY t.created_at DESC
```

### A2. All My related table

```sql
SELECT
  t.title,
  t.priority,
  t.status,
  TO_CHAR(t.due_date, 'DD Mon YYYY') AS due_date,
  COALESCE(cat.name, '') AS category,
  ab.name AS assigned_by,
  h.name AS assigned_to,
  TO_CHAR(t.created_at, 'DD Mon YYYY') AS created_at
FROM task_tasks t
LEFT JOIN task_categories cat ON cat.id = t.category_id
LEFT JOIN mst_users ab ON ab.id = t.assigned_by
LEFT JOIN mst_users h ON h.id = t.current_holder_id
WHERE (
  t.created_by = {{userId}}
  OR t.first_assigned_to = {{userId}}
  OR t.current_holder_id = {{userId}}
  OR t.assigned_by = {{userId}}
)
ORDER BY t.created_at DESC
```

### B. Manager / Sub table

```sql
SELECT
  t.title,
  t.priority,
  t.status,
  TO_CHAR(t.due_date, 'DD Mon YYYY') AS due_date,
  COALESCE(cat.name, '') AS category,
  ab.name AS assigned_by,
  h.name AS assigned_to,
  TO_CHAR(t.created_at, 'DD Mon YYYY') AS created_at
FROM task_tasks t
LEFT JOIN task_categories cat ON cat.id = t.category_id
LEFT JOIN mst_users ab ON ab.id = t.assigned_by
LEFT JOIN mst_users h ON h.id = t.current_holder_id
WHERE EXISTS (
  SELECT 1
  FROM mst_users me
  JOIN mst_users u ON u.department_id = me.department_id
  WHERE me.id = {{userId}}
    AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
)
ORDER BY t.created_at DESC
```

### C. All table (SA / Reports)

```sql
SELECT
  t.title,
  t.priority,
  t.status,
  TO_CHAR(t.due_date, 'DD Mon YYYY') AS due_date,
  COALESCE(cat.name, '') AS category,
  ab.name AS assigned_by,
  h.name AS assigned_to,
  TO_CHAR(t.created_at, 'DD Mon YYYY') AS created_at
FROM task_tasks t
LEFT JOIN task_categories cat ON cat.id = t.category_id
LEFT JOIN mst_users ab ON ab.id = t.assigned_by
LEFT JOIN mst_users h ON h.id = t.current_holder_id
ORDER BY t.created_at DESC
```

---

# Manager / Subordinates

Manager ko **apne department ki team** dikhe.  
Token: `{{userId}}` = logged-in manager

**Common filter (har query mein):** same department ke users jo task pe linked hain  
(`first_assigned_to` / `current_holder` / `assigned_by` / `created_by`)

---

## Sub — KPI cards

Har card = alag widget · column `total`

### Total Tasks
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE EXISTS (
  SELECT 1 FROM mst_users me
  JOIN mst_users u ON u.department_id = me.department_id
  WHERE me.id = {{userId}}
    AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
)
```

### Open Tasks
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE t.status <> 'completed'
  AND EXISTS (
    SELECT 1 FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
```

### Pending
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE t.status = 'pending'
  AND EXISTS (
    SELECT 1 FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
```

### In Progress
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE t.status = 'in_progress'
  AND EXISTS (
    SELECT 1 FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
```

### Completed
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE t.status = 'completed'
  AND EXISTS (
    SELECT 1 FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
```

### Overdue
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE t.due_date < CURRENT_DATE
  AND t.status <> 'completed'
  AND EXISTS (
    SELECT 1 FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
```

### New Today
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE t.created_at::date = CURRENT_DATE
  AND EXISTS (
    SELECT 1 FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
```

### Upcoming Due
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE t.due_date::date BETWEEN CURRENT_DATE AND (CURRENT_DATE + INTERVAL '1 day')
  AND t.status <> 'completed'
  AND EXISTS (
    SELECT 1 FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
```

### Pending Approval
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE t.status = 'creator_pending'
  AND EXISTS (
    SELECT 1 FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
```

### Action Required
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE t.status <> 'completed'
  AND (
    t.due_date < CURRENT_DATE
    OR t.due_date::date = CURRENT_DATE
    OR t.created_at::date = CURRENT_DATE
    OR t.updated_at::date = CURRENT_DATE
  )
  AND EXISTS (
    SELECT 1 FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
```

### Reminders
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
LEFT JOIN task_self_notes tsn ON tsn.task_id = t.task_id
WHERE t.status <> 'completed'
  AND COALESCE(tsn.reminder_at, t.reminder_date) >= CURRENT_DATE
  AND EXISTS (
    SELECT 1 FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
```

---

## Sub — Table

Team ki task list. Widget = **TABLE**

```sql
SELECT
  t.title,
  t.priority,
  t.status,
  TO_CHAR(t.due_date, 'DD Mon YYYY') AS due_date,
  COALESCE(cat.name, '') AS category,
  ab.name AS assigned_by,
  h.name AS assigned_to,
  TO_CHAR(t.created_at, 'DD Mon YYYY') AS created_at
FROM task_tasks t
LEFT JOIN task_categories cat ON cat.id = t.category_id
LEFT JOIN mst_users ab ON ab.id = t.assigned_by
LEFT JOIN mst_users h ON h.id = t.current_holder_id
WHERE EXISTS (
  SELECT 1
  FROM mst_users me
  JOIN mst_users u ON u.department_id = me.department_id
  WHERE me.id = {{userId}}
    AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
)
ORDER BY t.created_at DESC
```

---

## Sub — Graph: Tasks per User

Kis subordinate ke paas kitne open task.  
**X = name** · **Y = value** · PIE / BAR

**Widget heading:** `Team Open Tasks by User`

```sql
SELECT COALESCE(h.name, 'No Holder') AS name,
       COUNT(*)::int AS value
FROM task_tasks t
LEFT JOIN mst_users h ON h.id = t.current_holder_id
WHERE t.status <> 'completed'
  AND EXISTS (
    SELECT 1
    FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
GROUP BY h.name
ORDER BY value DESC
```

---

## Sub — Graph: Tasks per Department

Team scope mein department-wise open tasks.  
**X = name** · **Y = value** · PIE / BAR

**Widget heading:** `Team Department Wise Open Tasks`

```sql
SELECT COALESCE(d.name, 'No Department') AS name,
       COUNT(*)::int AS value
FROM task_tasks t
LEFT JOIN mst_users h
  ON h.id = COALESCE(t.current_holder_id, t.first_assigned_to)
LEFT JOIN mst_departments d ON d.id = h.department_id
WHERE t.status <> 'completed'
  AND EXISTS (
    SELECT 1
    FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
GROUP BY d.name
ORDER BY value DESC
```

---

## Sub — Graph: By Status

**Widget heading:** `Team Tasks by Status`

```sql
SELECT t.status AS name,
       COUNT(*)::int AS value
FROM task_tasks t
WHERE EXISTS (
  SELECT 1
  FROM mst_users me
  JOIN mst_users u ON u.department_id = me.department_id
  WHERE me.id = {{userId}}
    AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
)
GROUP BY t.status
ORDER BY value DESC
```

---

## CL KPI

**Today**
```sql
SELECT COUNT(*) AS total FROM task_cl_tasks
WHERE person_id = {{userId}}
  AND scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
```

**Pending**
```sql
SELECT COUNT(*) AS total FROM task_cl_tasks
WHERE person_id = {{userId}}
  AND status = 'pending'
  AND scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
```

**Completed**
```sql
SELECT COUNT(*) AS total FROM task_cl_tasks
WHERE person_id = {{userId}}
  AND status = 'completed'
  AND scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
```

**Total**
```sql
SELECT COUNT(*) AS total FROM task_cl_tasks
WHERE person_id = {{userId}}
  AND scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
```

**Awaiting verification** (assignee)
```sql
SELECT COUNT(*) AS total FROM task_cl_tasks
WHERE person_id = {{userId}}
  AND status = 'awaiting_verification'
  AND scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
```

**Verify queue** (main verifier)
```sql
SELECT COUNT(*) AS total FROM task_cl_tasks
WHERE verification_user_id = {{userId}}
  AND status = 'awaiting_verification'
  AND scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
```

## CL Table

### Difference

| Widget title | Query | Matlab |
|--------------|-------|--------|
| **My CL Tasks** | sirf `task_cl_tasks` | Chhoti list — basic columns |
| **CL Task Details** | master + users join | Full detail — type, assignee, verifier, score… |

| | My CL Tasks | CL Task Details |
|--|-------------|-----------------|
| Rows (filter) | same — `person_id` + date | same |
| Title | instance `title` | master `m.title` |
| Extra | nahi | type, weightage, reject, submit/complete, assignee, verifier, creator |

**My CL Tasks columns:** Instance ID · CL Task ID · Title · Status · Scheduled Date · Due Time · Score  

**CL Task Details columns:** Instance ID · CL Task ID · Title · Type · Status · Scheduled Date · Due Time · Score · Weightage · Rejects · Submitted At · Completed At · Assignee · Verifier · Created By

---

### My CL Tasks

```sql
SELECT
  instance_id,
  cl_task_id,
  title,
  status,
  TO_CHAR(scheduled_date, 'YYYY-MM-DD') AS scheduled_date,
  due_time,
  score
FROM task_cl_tasks
WHERE person_id = {{userId}}
  AND scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
ORDER BY scheduled_date DESC, instance_id DESC
```

### CL Task Details

```sql
SELECT
  i.instance_id,
  i.cl_task_id,
  m.title,
  m.task_type,
  i.status,
  i.scheduled_date,
  i.due_time,
  i.score,
  i.weightage,
  i.reject_count,
  i.submitted_at,
  i.completed_at,
  a.name AS assignee_name,
  v.name AS verifier_name,
  m.created_by_name
FROM task_cl_tasks i
LEFT JOIN task_cl_tasks_master m ON m.cl_task_id = i.cl_task_id
LEFT JOIN mst_users a ON a.id = i.person_id
LEFT JOIN mst_users v ON v.id = i.verification_user_id
WHERE i.person_id = {{userId}}
  AND i.scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
ORDER BY i.scheduled_date DESC
```

---

# Graph queries (alag)

Tasks list / KPI cards alag — yahan sirf **chart** data.  
Widget: **GRAPH** · X = `name` · Y = `value` · PIE / BAR / LINE

| Graph | Widget heading | Type | Matlab |
|-------|----------------|------|--------|
| **Tasks per User** | `Open Tasks by User` | pie / bar | kis user ke paas kitne open |
| **My status stack** | `User Wise Task Status` | pie / bar | **apna** total / completed / pending / open (sabko sirf khud ka) |
| **Tasks per Department** | `Department Wise Open Tasks` | pie / bar | dept pe open |
| **Completed by Dept** | `Department Wise Completed Tasks` | pie / bar | dept pe completed |
| By Status | `Tasks by Status` | pie / bar | status breakdown |
| By Priority | `Tasks by Priority` | pie / bar | priority breakdown |
| By Category | `Tasks by Category` | bar | category breakdown |
| Created trend | `Tasks Created Trend` | line / bar | din-wise |
| CL by Status | `CL Tasks by Status` | pie / bar | CL status (date filter) |
| CL Verify | `CL Awaiting Verification by Verifier` | pie / bar | verify queue |

---

## Tasks per User (kis ke paas kitne)

Jaise: Sagar → 10 · Ram → 20.  
Builder: **X = name**, **Y = value** · PIE ya BAR

### Open Tasks by User — All (SA / Reports)

**Widget heading:** `Open Tasks by User`

```sql
SELECT COALESCE(h.name, 'Unassigned') AS name,
       COUNT(*)::int AS value
FROM task_tasks t
LEFT JOIN mst_users h ON h.id = t.current_holder_id
WHERE t.status <> 'completed'
GROUP BY h.name
ORDER BY value DESC
```

### All Tasks by User (open + completed)

**Widget heading:** `All Tasks by User`

```sql
SELECT COALESCE(h.name, 'Unassigned') AS name,
       COUNT(*)::int AS value
FROM task_tasks t
LEFT JOIN mst_users h ON h.id = t.current_holder_id
GROUP BY h.name
ORDER BY value DESC
```

### Open Tasks by User — Manager / Sub

**Widget heading:** `Team Open Tasks by User`

```sql
SELECT COALESCE(h.name, 'Unassigned') AS name,
       COUNT(*)::int AS value
FROM task_tasks t
LEFT JOIN mst_users h ON h.id = t.current_holder_id
WHERE t.status <> 'completed'
  AND EXISTS (
    SELECT 1
    FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
GROUP BY h.name
ORDER BY value DESC
```

### Top 10 — Open Tasks by User

**Widget heading:** `Top 10 Open Tasks by User`

```sql
SELECT COALESCE(h.name, 'Unassigned') AS name,
       COUNT(*)::int AS value
FROM task_tasks t
LEFT JOIN mst_users h ON h.id = t.current_holder_id
WHERE t.status <> 'completed'
GROUP BY h.name
ORDER BY value DESC
LIMIT 10
```

### User Wise Task Status

**Har login ko sirf apna** (`current_holder_id = {{userId}}`) · date nahi.

#### A) BAR — full KPI stack (recommended)

**Widget:** GRAPH · **BAR** (pie mat) · X=`name` · Y=`value`  
**Heading:** `User Wise Task Status`  
0 bhi dikhega (bar pe OK) — har stack hamesha X pe rahega.

```sql
SELECT s.name, s.value
FROM (
  SELECT
    COUNT(*) FILTER (WHERE t.created_at::date = CURRENT_DATE)::int AS new_today,
    COUNT(*) FILTER (WHERE t.status <> 'completed')::int AS open_tasks,
    COUNT(*) FILTER (WHERE t.status = 'pending')::int AS pending,
    COUNT(*) FILTER (WHERE t.status = 'in_progress')::int AS in_progress,
    COUNT(*) FILTER (WHERE t.status = 'completed')::int AS completed,
    COUNT(*)::int AS total_tasks,
    COUNT(*) FILTER (
      WHERE t.due_date::date = CURRENT_DATE
        AND t.status <> 'completed'
    )::int AS due_today,
    COUNT(*) FILTER (
      WHERE t.due_date::date BETWEEN CURRENT_DATE AND (CURRENT_DATE + INTERVAL '1 day')
        AND t.status <> 'completed'
    )::int AS upcoming_due,
    COUNT(*) FILTER (
      WHERE t.due_date < CURRENT_DATE
        AND t.status <> 'completed'
    )::int AS overdue,
    COUNT(*) FILTER (WHERE t.status = 'creator_pending')::int AS pending_approval,
    COUNT(*) FILTER (
      WHERE t.status <> 'completed'
        AND (
          t.due_date < CURRENT_DATE
          OR t.due_date::date = CURRENT_DATE
          OR t.created_at::date = CURRENT_DATE
          OR t.updated_at::date = CURRENT_DATE
        )
    )::int AS action_required
  FROM task_tasks t
  WHERE t.current_holder_id = {{userId}}
) c
CROSS JOIN LATERAL (
  VALUES
    ('New Today', c.new_today),
    ('Open Tasks', c.open_tasks),
    ('Pending', c.pending),
    ('In Progress', c.in_progress),
    ('Completed', c.completed),
    ('Total Tasks', c.total_tasks),
    ('Due Today', c.due_today),
    ('Upcoming Due', c.upcoming_due),
    ('Overdue', c.overdue),
    ('Pending Approval', c.pending_approval),
    ('Action Required', c.action_required)
) AS s(name, value)
ORDER BY CASE s.name
  WHEN 'New Today' THEN 1
  WHEN 'Open Tasks' THEN 2
  WHEN 'Pending' THEN 3
  WHEN 'In Progress' THEN 4
  WHEN 'Completed' THEN 5
  WHEN 'Total Tasks' THEN 6
  WHEN 'Due Today' THEN 7
  WHEN 'Upcoming Due' THEN 8
  WHEN 'Overdue' THEN 9
  WHEN 'Pending Approval' THEN 10
  WHEN 'Action Required' THEN 11
END
```

#### B) PIE — sirf exclusive status (no Total / Open / New / Due)

Pie pe Total+Open mat dalo (overlap + chhote slices → labels congest).  
Sirf: Pending · In Progress · Completed · Pending Approval.

**Widget:** GRAPH · **PIE** · X=`name` · Y=`value`  
**Heading:** `My Tasks by Status`

```sql
SELECT s.name, s.value
FROM (
  SELECT
    COUNT(*) FILTER (WHERE t.status = 'pending')::int AS pending,
    COUNT(*) FILTER (WHERE t.status = 'in_progress')::int AS in_progress,
    COUNT(*) FILTER (WHERE t.status = 'completed')::int AS completed,
    COUNT(*) FILTER (WHERE t.status = 'creator_pending')::int AS pending_approval
  FROM task_tasks t
  WHERE t.current_holder_id = {{userId}}
) c
CROSS JOIN LATERAL (
  VALUES
    ('Pending', c.pending),
    ('In Progress', c.in_progress),
    ('Completed', c.completed),
    ('Pending Approval', c.pending_approval)
) AS s(name, value)
WHERE s.value > 0
ORDER BY s.value DESC
```

---

## Tasks per Department (kis department pe kitne)

Holder / first_assigned ke department se count.  
Builder: **X = name**, **Y = value** · PIE ya BAR

### Department Wise Open Tasks

**Widget heading:** `Department Wise Open Tasks`

Role scope (session tokens — filter se nahi):

| Login | Dekhega |
|-------|---------|
| SA / Admin / EA | **sab** departments |
| Manager | **apna** department (team tasks) |
| User / execute | **apna** department (sirf apni tasks) |

```sql
SELECT d.name AS name,
       COUNT(*)::int AS value
FROM task_tasks t
JOIN mst_users h
  ON h.id = COALESCE(t.current_holder_id, t.first_assigned_to)
JOIN mst_departments d ON d.id = h.department_id
WHERE t.status <> 'completed'
  AND (
    {{type}} IN ('super_admin', 'admin', 'executive_assistant')
    OR (
      h.department_id = {{departmentId}}
      AND (
        EXISTS (
          SELECT 1 FROM mst_designations dg
          WHERE dg.id = {{designationId}}
            AND LOWER(dg.name) = 'manager'
        )
        OR {{userId}} IN (
          t.current_holder_id, t.created_by, t.first_assigned_to, t.assigned_by
        )
      )
    )
  )
GROUP BY d.name
ORDER BY value DESC
```

### Department Wise Completed Tasks

**Widget heading:** `Department Wise Completed Tasks`

Reports jaisa: task us dept mein aata hai agar `first_assigned` / `holder` / `assigned_by` / `created_by` mein se koi us dept ka ho.  
(`COUNT(DISTINCT)` — same task 2 depts mein dikh sakta hai)  
Scope same: SA/Admin/EA = sab · Manager = apna dept · User = apna dept + apni tasks.

```sql
SELECT d.name AS name,
       COUNT(DISTINCT t.task_id)::int AS value
FROM task_tasks t
JOIN mst_users u
  ON u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
JOIN mst_departments d ON d.id = u.department_id
WHERE t.status = 'completed'
  AND (
    {{type}} IN ('super_admin', 'admin', 'executive_assistant')
    OR (
      u.department_id = {{departmentId}}
      AND (
        EXISTS (
          SELECT 1 FROM mst_designations dg
          WHERE dg.id = {{designationId}}
            AND LOWER(dg.name) = 'manager'
        )
        OR {{userId}} IN (
          t.current_holder_id, t.created_by, t.first_assigned_to, t.assigned_by
        )
      )
    )
  )
GROUP BY d.name
ORDER BY value DESC
```

### Department Wise All Tasks

**Widget heading:** `Department Wise All Tasks`

```sql
SELECT COALESCE(d.name, 'Unassigned') AS name,
       COUNT(*)::int AS value
FROM task_tasks t
LEFT JOIN mst_users h
  ON h.id = COALESCE(t.current_holder_id, t.first_assigned_to)
LEFT JOIN mst_departments d ON d.id = h.department_id
WHERE (
    {{type}} IN ('super_admin', 'admin', 'executive_assistant')
    OR (
      h.department_id = {{departmentId}}
      AND (
        EXISTS (
          SELECT 1 FROM mst_designations dg
          WHERE dg.id = {{designationId}}
            AND LOWER(dg.name) = 'manager'
        )
        OR {{userId}} IN (
          t.current_holder_id, t.created_by, t.first_assigned_to, t.assigned_by
        )
      )
    )
  )
GROUP BY d.name
ORDER BY value DESC
```

### Department Wise Open — Manager / Sub

**Widget heading:** `Team Department Wise Open Tasks`

```sql
SELECT COALESCE(d.name, 'Unassigned') AS name,
       COUNT(*)::int AS value
FROM task_tasks t
LEFT JOIN mst_users h
  ON h.id = COALESCE(t.current_holder_id, t.first_assigned_to)
LEFT JOIN mst_departments d ON d.id = h.department_id
WHERE t.status <> 'completed'
  AND EXISTS (
    SELECT 1
    FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
GROUP BY d.name
ORDER BY value DESC
```

---

## By Status

Sale pie jaisa: kai rows → kai slices.  
Builder: **X = `name`**, **Y = `value`**

### Tasks by Status — All

**Widget heading:** `Tasks by Status`

```sql
SELECT t.status AS name,
       COUNT(*)::int AS value
FROM task_tasks t
WHERE t.status <> 'closed'
GROUP BY t.status
ORDER BY value DESC
```

### Tasks by Status — Date filter

**Widget heading:** `Tasks by Status`

```sql
SELECT t.status AS name,
       COUNT(*)::int AS value
FROM task_tasks t
WHERE t.status <> 'closed'
  AND t.created_at BETWEEN {{fromDate}} AND {{toDate}}
GROUP BY t.status
ORDER BY value DESC
```

### Tasks by Status — My

**Widget heading:** `My Tasks by Status`

```sql
SELECT t.status AS name,
       COUNT(*)::int AS value
FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
  AND t.status <> 'closed'
  AND t.created_at BETWEEN {{fromDate}} AND {{toDate}}
GROUP BY t.status
ORDER BY value DESC
```

## By Priority

### Tasks by Priority

**Widget heading:** `Tasks by Priority`

```sql
SELECT INITCAP(COALESCE(NULLIF(TRIM(t.priority), ''), 'none')) AS name,
       COUNT(*)::int AS value
FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
  AND t.status <> 'closed'
  AND t.created_at BETWEEN {{fromDate}} AND {{toDate}}
GROUP BY 1
ORDER BY value DESC
```

## By Category

### Tasks by Category

**Widget heading:** `Tasks by Category`

```sql
SELECT COALESCE(cat.name, 'Uncategorized') AS name,
       COUNT(*)::int AS value
FROM task_tasks t
LEFT JOIN task_categories cat ON cat.id = t.category_id
WHERE t.current_holder_id = {{userId}}
  AND t.status <> 'closed'
  AND t.created_at BETWEEN {{fromDate}} AND {{toDate}}
GROUP BY 1
ORDER BY value DESC
```

## KPI cards (alag-alag)

Har card = alag widget · column `total`  
3 scopes:

| Scope | Kab use |
|-------|---------|
| **A. My** | normal user — sirf apni (Assigned to Me) |
| **B. Manager / Sub** | manager — apne department ki team |
| **C. All** | SA / Reports — saari company |

---

### A. My KPIs (`{{userId}}` — apni)

**Total Tasks**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
```

**Open Tasks**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
  AND t.status <> 'completed'
```

**Pending**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
  AND t.status = 'pending'
```

**In Progress**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
  AND t.status = 'in_progress'
```

**Completed**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
  AND t.status = 'completed'
```

**Overdue**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
  AND t.due_date < CURRENT_DATE
  AND t.status <> 'completed'
```

**New Today**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
  AND t.created_at::date = CURRENT_DATE
```

**Upcoming Due**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
  AND t.due_date::date BETWEEN CURRENT_DATE AND (CURRENT_DATE + INTERVAL '1 day')
  AND t.status <> 'completed'
```

**Pending Approval**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
  AND t.status = 'creator_pending'
```

**Action Required**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
  AND t.status <> 'completed'
  AND (
    t.due_date < CURRENT_DATE
    OR t.due_date::date = CURRENT_DATE
    OR t.created_at::date = CURRENT_DATE
    OR t.updated_at::date = CURRENT_DATE
  )
```

**Reminders**
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
LEFT JOIN task_self_notes tsn
  ON tsn.task_id = t.task_id AND tsn.user_id = {{userId}}
WHERE t.current_holder_id = {{userId}}
  AND t.status <> 'completed'
  AND COALESCE(tsn.reminder_at, t.reminder_date) >= CURRENT_DATE
```

---

### B. Manager / Sub KPIs (department team)

Har query mein ye common filter:

```sql
EXISTS (
  SELECT 1
  FROM mst_users me
  JOIN mst_users u ON u.department_id = me.department_id
  WHERE me.id = {{userId}}
    AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
)
```

**Total Tasks**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks t
WHERE EXISTS (
  SELECT 1 FROM mst_users me
  JOIN mst_users u ON u.department_id = me.department_id
  WHERE me.id = {{userId}}
    AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
)
```

**Open Tasks**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks t
WHERE t.status <> 'completed'
  AND EXISTS (
    SELECT 1 FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
```

**Pending**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks t
WHERE t.status = 'pending'
  AND EXISTS (
    SELECT 1 FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
```

**In Progress**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks t
WHERE t.status = 'in_progress'
  AND EXISTS (
    SELECT 1 FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
```

**Completed**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks t
WHERE t.status = 'completed'
  AND EXISTS (
    SELECT 1 FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
```

**Overdue**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks t
WHERE t.due_date < CURRENT_DATE
  AND t.status <> 'completed'
  AND EXISTS (
    SELECT 1 FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
```

**New Today**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks t
WHERE t.created_at::date = CURRENT_DATE
  AND EXISTS (
    SELECT 1 FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
```

**Upcoming Due**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks t
WHERE t.due_date::date BETWEEN CURRENT_DATE AND (CURRENT_DATE + INTERVAL '1 day')
  AND t.status <> 'completed'
  AND EXISTS (
    SELECT 1 FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
```

**Pending Approval**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks t
WHERE t.status = 'creator_pending'
  AND EXISTS (
    SELECT 1 FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
```

**Action Required**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks t
WHERE t.status <> 'completed'
  AND (
    t.due_date < CURRENT_DATE
    OR t.due_date::date = CURRENT_DATE
    OR t.created_at::date = CURRENT_DATE
    OR t.updated_at::date = CURRENT_DATE
  )
  AND EXISTS (
    SELECT 1 FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
```

**Reminders**
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
LEFT JOIN task_self_notes tsn ON tsn.task_id = t.task_id
WHERE t.status <> 'completed'
  AND COALESCE(tsn.reminder_at, t.reminder_date) >= CURRENT_DATE
  AND EXISTS (
    SELECT 1 FROM mst_users me
    JOIN mst_users u ON u.department_id = me.department_id
    WHERE me.id = {{userId}}
      AND u.id IN (t.first_assigned_to, t.current_holder_id, t.assigned_by, t.created_by)
  )
```

---

### C. All KPIs (SA / Reports — no user filter)

**Total Tasks**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks
```

**Open Tasks**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks WHERE status <> 'completed'
```

**Pending**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks WHERE status = 'pending'
```

**In Progress**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks WHERE status = 'in_progress'
```

**Completed**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks WHERE status = 'completed'
```

**Overdue**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks
WHERE due_date < CURRENT_DATE AND status <> 'completed'
```

**New Today**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks
WHERE created_at::date = CURRENT_DATE
```

**Upcoming Due**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks
WHERE due_date::date BETWEEN CURRENT_DATE AND (CURRENT_DATE + INTERVAL '1 day')
  AND status <> 'completed'
```

**Pending Approval**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks WHERE status = 'creator_pending'
```

**Action Required**
```sql
SELECT COUNT(*)::int AS total FROM task_tasks
WHERE status <> 'completed'
  AND (
    due_date < CURRENT_DATE
    OR due_date::date = CURRENT_DATE
    OR created_at::date = CURRENT_DATE
    OR updated_at::date = CURRENT_DATE
  )
```

**Reminders**
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
LEFT JOIN task_self_notes tsn ON tsn.task_id = t.task_id
WHERE t.status <> 'completed'
  AND COALESCE(tsn.reminder_at, t.reminder_date) >= CURRENT_DATE
```

## Created trend (by day)

### Tasks Created Trend

**Widget heading:** `Tasks Created Trend`

```sql
SELECT TO_CHAR(t.created_at::date, 'DD Mon') AS name,
       COUNT(*)::int AS value
FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
  AND t.status <> 'closed'
  AND t.created_at BETWEEN {{fromDate}} AND {{toDate}}
GROUP BY t.created_at::date
ORDER BY t.created_at::date
```

## CL Task — by Status (graph)

Statuses: `pending` · `awaiting_verification` · `completed`  
**X = name** · **Y = value** · PIE / BAR  
**Note:** bina date ke poori history count hoti hai (hazaron) — date filter use karo.

### CL Tasks by Status — All (date filter)

**Widget heading:** `CL Tasks by Status`

```sql
SELECT c.status AS name,
       COUNT(*)::int AS value
FROM task_cl_tasks c
WHERE c.scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
GROUP BY c.status
ORDER BY value DESC
```

### CL Tasks by Status — My

**Widget heading:** `My CL Tasks by Status`

```sql
SELECT c.status AS name,
       COUNT(*)::int AS value
FROM task_cl_tasks c
WHERE c.person_id = {{userId}}
  AND c.scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
GROUP BY c.status
ORDER BY value DESC
```

### CL Tasks by Status — Unified (SA / Manager / User)

**Widget heading:** `CL Tasks by Status`

```sql
SELECT c.status AS name,
       COUNT(*)::int AS value
FROM task_cl_tasks c
WHERE c.scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
  AND (
    {{type}} IN ('super_admin', 'admin', 'executive_assistant')
    OR (
      EXISTS (
        SELECT 1 FROM mst_designations dg
        WHERE dg.id = {{designationId}}
          AND LOWER(dg.name) = 'manager'
      )
      AND EXISTS (
        SELECT 1 FROM mst_users u
        WHERE u.department_id = {{departmentId}}
          AND u.id = c.person_id
      )
    )
    OR (
      {{type}} = 'user'
      AND NOT EXISTS (
        SELECT 1 FROM mst_designations dg
        WHERE dg.id = {{designationId}}
          AND LOWER(dg.name) = 'manager'
      )
      AND c.person_id = {{userId}}
    )
  )
GROUP BY c.status
ORDER BY value DESC
```

---

## CL Verification — graph

Jo CL **verify** hone wali hain (`awaiting_verification`).

### CL Awaiting Verification by Verifier

**Widget heading:** `CL Awaiting Verification by Verifier`

```sql
SELECT COALESCE(v.name, 'No Verifier') AS name,
       COUNT(*)::int AS value
FROM task_cl_tasks c
LEFT JOIN mst_users v ON v.id = c.verification_user_id
WHERE c.status = 'awaiting_verification'
  AND c.scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
GROUP BY v.name
ORDER BY value DESC
```

### My CL Verify Queue

**Widget heading:** `My CL Verify Queue`

```sql
SELECT c.status AS name,
       COUNT(*)::int AS value
FROM task_cl_tasks c
WHERE c.verification_user_id = {{userId}}
  AND c.status = 'awaiting_verification'
  AND c.scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
GROUP BY c.status
ORDER BY value DESC
```

### CL Verification Snapshot — My as verifier

**Widget heading:** `CL Verification Snapshot`

```sql
SELECT c.status AS name,
       COUNT(*)::int AS value
FROM task_cl_tasks c
WHERE c.verification_user_id = {{userId}}
  AND c.scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
GROUP BY c.status
ORDER BY value DESC
```

### CL Awaiting Verification by Verifier — Unified

**Widget heading:** `CL Awaiting Verification by Verifier`

```sql
SELECT COALESCE(v.name, 'No Verifier') AS name,
       COUNT(*)::int AS value
FROM task_cl_tasks c
LEFT JOIN mst_users v ON v.id = c.verification_user_id
WHERE c.status = 'awaiting_verification'
  AND c.scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
  AND (
    {{type}} IN ('super_admin', 'admin', 'executive_assistant')
    OR (
      EXISTS (
        SELECT 1 FROM mst_designations dg
        WHERE dg.id = {{designationId}}
          AND LOWER(dg.name) = 'manager'
      )
      AND EXISTS (
        SELECT 1 FROM mst_users u
        WHERE u.department_id = {{departmentId}}
          AND (u.id = c.person_id OR u.id = c.verification_user_id)
      )
    )
    OR (
      {{type}} = 'user'
      AND NOT EXISTS (
        SELECT 1 FROM mst_designations dg
        WHERE dg.id = {{designationId}}
          AND LOWER(dg.name) = 'manager'
      )
      AND c.verification_user_id = {{userId}}
    )
  )
GROUP BY v.name
ORDER BY value DESC
```
