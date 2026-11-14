# RM Store — Dashboard queries

Date tokens mat lagao (unless widget pe date bar laga ho). Source: Postgres.

| Section | Screen | Cards |
|---------|--------|-------|
| [Store In](#store-in--unassigned) | Store In → Unassigned | Pending · Impact Coils · Last Timestamp |
| [Store Out](#store-out--pending) | Store Out → Pending | Pending · Impact Coils · Last Timestamp |
| [Stock Adjustment](#stock-adjustment) | Stock Adjustment | Entry · Coils Impacted |
| [Location coils](#location-wise-coils) | chart | name · coils · value |

---

# Store In — Unassigned

Screen: **Store In → Unassigned** = **Pending**

| UI | Widget title | Kya count |
|----|--------------|-----------|
| **By MRN** | Pending | MRN groups (location null) |
| **By Coil** | Impact Coils | individual coils |
| — | Last Timestamp | last unassigned coil create |

Logic: `location_id IS NULL` + still in store (`out_uid IS NULL`) + `active`

## Pending

```sql
SELECT COUNT(*)::bigint AS total
FROM (
  SELECT c.mrn_uid
  FROM rmstore_coil_table c
  WHERE c.location_id IS NULL
    AND c.out_uid IS NULL
    AND COALESCE(c.status, 'active') = 'active'
  GROUP BY c.mrn_uid
) g
```

## Impact Coils

```sql
SELECT COUNT(*)::bigint AS total
FROM rmstore_coil_table c
WHERE c.location_id IS NULL
  AND c.out_uid IS NULL
  AND COALESCE(c.status, 'active') = 'active'
```

## Last Timestamp

```sql
SELECT TO_CHAR(MAX(c.created_at), 'DD Mon YYYY, HH12:MI AM') AS total
FROM rmstore_coil_table c
WHERE c.location_id IS NULL
  AND c.out_uid IS NULL
  AND COALESCE(c.status, 'active') = 'active'
```

---

# Store Out — Pending

Screen: **Store Out → Pending** (Job Card)  
URL: `/rmstore/dashboard/out-entry` → **PENDING**

| Widget title | Kya count |
|--------------|-----------|
| **Pending** | kitni ISSUE + JC rows abhi pending |
| **Impact Coils** | un rows pe `jc.coils` array length sum |
| **Last Timestamp** | last issue `approved_at` |

Logic (simple): approved issue JC jiska **approved** job-card store-out abhi nahi hua  
(`NOT EXISTS` on `rmstore_out_entry`)

Tables: `rmstore_issue_request` · `rmstore_issue_request_job_card` · `rmstore_out_entry`

## Pending

```sql
SELECT COUNT(*)::bigint AS total
FROM rmstore_issue_request r
JOIN rmstore_issue_request_job_card jc
  ON jc.issue_uid = r.issue_uid AND jc.is_deleted = false
WHERE r.is_deleted = false
  AND r.approved = true
  AND NOT EXISTS (
    SELECT 1
    FROM rmstore_out_entry o
    WHERE o.is_deleted = false
      AND o.approved = true
      AND LOWER(COALESCE(o.entry_type, 'store_out')) = 'job_card'
      AND o.issue_uid = r.issue_uid
      AND UPPER(TRIM(COALESCE(o.pjobcardno, ''))) = UPPER(TRIM(jc.pjobcardno))
  )
```

## Impact Coils

```sql
SELECT COALESCE(SUM(
  jsonb_array_length(
    CASE WHEN jsonb_typeof(jc.coils) = 'array' THEN jc.coils ELSE '[]'::jsonb END
  )
), 0)::bigint AS total
FROM rmstore_issue_request r
JOIN rmstore_issue_request_job_card jc
  ON jc.issue_uid = r.issue_uid AND jc.is_deleted = false
WHERE r.is_deleted = false
  AND r.approved = true
  AND NOT EXISTS (
    SELECT 1
    FROM rmstore_out_entry o
    WHERE o.is_deleted = false
      AND o.approved = true
      AND LOWER(COALESCE(o.entry_type, 'store_out')) = 'job_card'
      AND o.issue_uid = r.issue_uid
      AND UPPER(TRIM(COALESCE(o.pjobcardno, ''))) = UPPER(TRIM(jc.pjobcardno))
  )
```

## Last Timestamp

```sql
SELECT TO_CHAR(MAX(r.approved_at), 'DD Mon YYYY, HH12:MI AM') AS total
FROM rmstore_issue_request r
JOIN rmstore_issue_request_job_card jc
  ON jc.issue_uid = r.issue_uid AND jc.is_deleted = false
WHERE r.is_deleted = false
  AND r.approved = true
  AND NOT EXISTS (
    SELECT 1
    FROM rmstore_out_entry o
    WHERE o.is_deleted = false
      AND o.approved = true
      AND LOWER(COALESCE(o.entry_type, 'store_out')) = 'job_card'
      AND o.issue_uid = r.issue_uid
      AND UPPER(TRIM(COALESCE(o.pjobcardno, ''))) = UPPER(TRIM(jc.pjobcardno))
  )
```

---

# Stock Adjustment

```
Stock Adjustment
  [ Stock Adjustment Entry ]  [ Coils Impacted ]
```

| Widget title | Kya count |
|--------------|-----------|
| **Stock Adjustment Entry** | pending SA headers (`approved = false`) |
| **Coils Impacted** | un SA pe linked coils (`c.sa_id`) |

## Stock Adjustment Entry

```sql
SELECT COUNT(*)::bigint AS total
FROM rmstore_stock_adjustment s
WHERE s.is_deleted = false
  AND COALESCE(s.approved, false) = false
```

## Coils Impacted

```sql
SELECT COUNT(*)::bigint AS total
FROM rmstore_coil_table c
JOIN rmstore_stock_adjustment s ON s.adjustment_id = c.sa_id
WHERE s.is_deleted = false
  AND COALESCE(s.approved, false) = false
```

## Last Timestamp (Coils Impacted)

```sql
SELECT TO_CHAR(MAX(COALESCE(s.updated_at, s.created_at, c.created_at)), 'DD Mon YYYY, HH12:MI AM') AS total
FROM rmstore_coil_table c
JOIN rmstore_stock_adjustment s ON s.adjustment_id = c.sa_id
WHERE s.is_deleted = false
  AND COALESCE(s.approved, false) = false
```

---

# Location wise coils

IMS boxes chart jaisa.  
RM: location pe **coils** + qty. Null location = **Unassigned**.

```sql
SELECT
  COALESCE(lm.location_no, 'Unassigned') AS name,
  COUNT(*)::int AS coils,
  SUM(COALESCE(c.qty, 0))::numeric AS value
FROM rmstore_coil_table c
LEFT JOIN ims_location_master lm ON lm.location_id = c.location_id
WHERE c.out_uid IS NULL
  AND COALESCE(c.status, 'active') NOT IN ('out', 'consumed')
GROUP BY 1
ORDER BY coils DESC
```

| Column | Matlab |
|--------|--------|
| `name` | Location / Unassigned |
| `coils` | coil count (IMS `boxes`) |
| `value` | qty sum |
