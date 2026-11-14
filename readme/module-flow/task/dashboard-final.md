# Task Dashboard — final queries

Paste-ready widgets. Tokens: `{{userId}}` · `{{type}}` · `{{designationId}}` · `{{departmentId}}` · `{{fromDate}}` · `{{toDate}}`

| Role | Dekhega |
|------|---------|
| SA / Admin / EA | sab (jahan role filter hai) |
| Manager | apna department |
| Normal user | sirf apna |

Graph: **X = `name`** · **Y = `value`** (ya `total`) · PIE / BAR  
Table / Number: X/Y mat set karo.

Full catalog: [dashboard-queries.md](./dashboard-queries.md)

---

# A. My Task Summary (NUMBER cards)

**Container heading:** `My Task Summary`  
Sab cards: `current_holder_id = {{userId}}` (SA bhi apna)

### New Today
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks
WHERE current_holder_id = {{userId}}
  AND created_at::date = CURRENT_DATE
```

### Open Tasks
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
  AND t.status <> 'completed'
```

### Pending
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
  AND t.status = 'pending'
```

### In Progress
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
  AND t.status = 'in_progress'
```

### Completed
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
  AND t.status = 'completed'
```

### Total Tasks
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
```

### Upcoming Due
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
  AND t.due_date::date BETWEEN CURRENT_DATE AND (CURRENT_DATE + INTERVAL '1 day')
  AND t.status <> 'completed'
```

### Pending Approval
```sql
SELECT COUNT(*)::int AS total
FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
  AND t.status = 'creator_pending'
```

---

# B. Task graphs

### User Wise Task Status

**Heading:** `User Wise Task Status` · GRAPH · **BAR** · X=`name` · Y=`value`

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

### My Tasks by Status

**Heading:** `My Tasks by Status` · X=`name` · Y=`value`

```sql
SELECT t.status AS name,
       COUNT(*)::int AS value
FROM task_tasks t
WHERE t.current_holder_id = {{userId}}
GROUP BY t.status
ORDER BY value DESC
```

### Department Wise Open Tasks

**Heading:** `Department Wise Open Tasks` · X=`name` · Y=`value`  
SA / Admin / EA = **sab** · Manager + normal user = **apna dept**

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
    OR h.department_id = {{departmentId}}
  )
GROUP BY d.name
ORDER BY value DESC
```

(Same query — company-wide base + role filter above.)

### Department Wise Completed Tasks

**Heading:** `Department Wise Completed Tasks` · X=`name` · Y=`value`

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

### Open Tasks by User

**Heading:** `Open Tasks by User` · X=`name` · Y=`value`  
SA / Admin / EA = **sab** · Manager + normal user = **apne dept ke users**

```sql
SELECT COALESCE(h.name, 'Unassigned') AS name,
       COUNT(*)::int AS value
FROM task_tasks t
LEFT JOIN mst_users h ON h.id = t.current_holder_id
WHERE t.status <> 'completed'
  AND (
    {{type}} IN ('super_admin', 'admin', 'executive_assistant')
    OR h.department_id = {{departmentId}}
  )
GROUP BY h.name
ORDER BY value DESC
```

---

# C. Tasks table

### Tasks (role-based)

**Heading:** `Tasks` · Type: **TABLE**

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
      NOT EXISTS (
        SELECT 1 FROM mst_designations dg
        WHERE dg.id = {{designationId}}
          AND LOWER(dg.name) = 'manager'
      )
      AND {{type}} NOT IN ('super_admin', 'admin', 'executive_assistant')
      AND t.current_holder_id = {{userId}}
    )
  )
ORDER BY t.created_at DESC
```

---

# D. CL Summary (NUMBER cards)

**Container heading:** `CL Summary`

### Total
```sql
SELECT COUNT(*)::int AS total
FROM task_cl_tasks c
LEFT JOIN mst_users p ON p.id = c.person_id
WHERE c.scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
  AND (
    {{type}} IN ('super_admin', 'admin', 'executive_assistant')
    OR (
      EXISTS (
        SELECT 1 FROM mst_designations dg
        WHERE dg.id = {{designationId}} AND LOWER(dg.name) = 'manager'
      )
      AND p.department_id = {{departmentId}}
    )
    OR c.person_id = {{userId}}
  )
```

### Pending
Same WHERE + `AND c.status = 'pending'`

### Completed
Same WHERE + `AND c.status = 'completed'`

### Awaiting Verification
Same WHERE + `AND c.status = 'awaiting_verification'`

### Verify Queue
```sql
SELECT COUNT(*)::int AS total
FROM task_cl_tasks c
WHERE c.verification_user_id = {{userId}}
  AND c.status = 'awaiting_verification'
  AND c.scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
```

---

# E. CL graphs

### CL Tasks by Status

**Heading:** `CL Tasks by Status` · X=`name` · Y=`value`

```sql
SELECT c.status AS name,
       COUNT(*)::int AS value
FROM task_cl_tasks c
LEFT JOIN mst_users p ON p.id = c.person_id
WHERE c.scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
  AND (
    {{type}} IN ('super_admin', 'admin', 'executive_assistant')
    OR (
      EXISTS (
        SELECT 1 FROM mst_designations dg
        WHERE dg.id = {{designationId}}
          AND LOWER(dg.name) = 'manager'
      )
      AND p.department_id = {{departmentId}}
    )
    OR (
      NOT EXISTS (
        SELECT 1 FROM mst_designations dg
        WHERE dg.id = {{designationId}}
          AND LOWER(dg.name) = 'manager'
      )
      AND {{type}} NOT IN ('super_admin', 'admin', 'executive_assistant')
      AND c.person_id = {{userId}}
    )
  )
GROUP BY c.status
ORDER BY value DESC
```

### CL Awaiting Verification by Verifier

**Heading:** `CL Awaiting Verification by Verifier` · X=`name` · Y=`value`

```sql
SELECT COALESCE(v.name, 'No Verifier') AS name,
       COUNT(*)::int AS value
FROM task_cl_tasks c
LEFT JOIN mst_users v ON v.id = c.verification_user_id
LEFT JOIN mst_users p ON p.id = c.person_id
WHERE c.status = 'awaiting_verification'
  AND c.scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
  AND (
    {{type}} IN ('super_admin', 'admin', 'executive_assistant')
    OR (
      EXISTS (
        SELECT 1 FROM mst_designations dg
        WHERE dg.id = {{designationId}} AND LOWER(dg.name) = 'manager'
      )
      AND p.department_id = {{departmentId}}
    )
    OR c.person_id = {{userId}}
    OR c.verification_user_id = {{userId}}
  )
GROUP BY v.name
ORDER BY value DESC
```

### CL Tasks by Assignee

**Heading:** `CL Tasks by Assignee` · X=`name` · Y=`total`  
(Har assignee pe CL instances ki total count)

```sql
SELECT COALESCE(a.name, 'Unassigned') AS name,
       COUNT(*)::int AS total
FROM task_cl_tasks c
LEFT JOIN mst_users a ON a.id = c.person_id
WHERE c.scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
  AND (
    {{type}} IN ('super_admin', 'admin', 'executive_assistant')
    OR (
      EXISTS (
        SELECT 1 FROM mst_designations dg
        WHERE dg.id = {{designationId}} AND LOWER(dg.name) = 'manager'
      )
      AND a.department_id = {{departmentId}}
    )
    OR c.person_id = {{userId}}
  )
GROUP BY a.name
ORDER BY total DESC
```

---

# F. CL Report (TABLE)

**Heading:** `CL Report` · Type: **TABLE** (GRAPH mat lagao · X/Y mat set karo)

```sql
SELECT
  i.instance_id,
  i.cl_task_id,
  COALESCE(m.title, i.title) AS title,
  m.task_type,
  i.status,
  TO_CHAR(i.scheduled_date, 'DD Mon YYYY') AS scheduled_date,
  i.due_time,
  i.score,
  i.weightage,
  i.reject_count,
  TO_CHAR(i.submitted_at, 'DD Mon YYYY HH24:MI') AS submitted_at,
  TO_CHAR(i.completed_at, 'DD Mon YYYY HH24:MI') AS completed_at,
  a.name AS assignee,
  v.name AS verifier,
  m.created_by_name AS created_by
FROM task_cl_tasks i
LEFT JOIN task_cl_tasks_master m ON m.cl_task_id = i.cl_task_id
LEFT JOIN mst_users a ON a.id = i.person_id
LEFT JOIN mst_users v ON v.id = i.verification_user_id
WHERE i.scheduled_date BETWEEN {{fromDate}} AND {{toDate}}
  AND (
    {{type}} IN ('super_admin', 'admin', 'executive_assistant')
    OR (
      EXISTS (
        SELECT 1 FROM mst_designations dg
        WHERE dg.id = {{designationId}}
          AND LOWER(dg.name) = 'manager'
      )
      AND a.department_id = {{departmentId}}
    )
    OR (
      NOT EXISTS (
        SELECT 1 FROM mst_designations dg
        WHERE dg.id = {{designationId}}
          AND LOWER(dg.name) = 'manager'
      )
      AND {{type}} NOT IN ('super_admin', 'admin', 'executive_assistant')
      AND (
        i.person_id = {{userId}}
        OR i.verification_user_id = {{userId}}
      )
    )
  )
ORDER BY i.scheduled_date DESC, i.instance_id DESC
```

---

# Layout tip

1. `My Task Summary` + `CL Summary` → NUMBER cards  
2. Graphs → always `name` + `value`/`total`  
3. `Tasks` + `CL Report` → TABLE only  
