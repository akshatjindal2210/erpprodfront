# Shortage

Shortage lines raised by IMS, approved by IMS, then accepted by Production (Maintain Job Card) or Purchase (BOP Shortage).

|               |                                                                                   |
|---------------|-----------------------------------------------------------------------------------|
| UI            | `/ims/dashboard/shortage`                                                         |
| Permission    | `shortage`                                                                        |
| FE            | `frontend/src/apps/ims/modules/shortage/` (`Page.js`, `shortageColumns.js`, `shortageStatus.js`) |
| BE            | `backend/src/apps/ims/modules/shortage/`                                          |
| API           | `POST /api/shortage/` (`list · master-list · prime-list · get · create · update · reject · complete · delete`) |
| Table         | `ims_shortage`                                                                    |
| Version note  | [v5.2.16.md](../../version-notes/v5.2.16.md)                                      |

## Status

| `statuscode` | `status`   | Meaning                                   | Set by                    |
|:------------:|------------|-------------------------------------------|---------------------------|
| 0            | `pending`  | Created                                   | IMS                       |
| 1            | `approved` | Approved, waiting for Production / Purchase | IMS                     |
| 2            | `accepted` | Accepted (`docno` → `prod_jc` / `pur_bop_shortage`) | Maintain JC / BOP |
| 3            | `reject`   | Rejected (shown as Cancelled on JC / BOP) | Maintain JC / BOP         |
| 4            | `cancel`   | Cancelled                                 | IMS                       |
| 5            | `complete` | Job card / schedule completed, or closed in IMS | Production / Purchase · IMS |

- Accepted and Complete lines are **locked** in IMS (no edit / delete).
- Rejected and Cancelled lines can be approved again.

## Screen

| Tab          | View             | One row =                       | Actions                         |
|--------------|------------------|---------------------------------|---------------------------------|
| **Reports**  | Action Pending   | entry in Pending or Rejected    | Edit · Approve · Delete · Cancel |
|              | Report           | one row per item (all months)   | view only                       |
|              | Primary Report   | prime item total                | view only                       |
| **Register** | —                | every entry (checkboxes)        | Edit · Approve · Delete · Cancel · **Complete** |

| Filter | Reports                                  | Register                                                    |
|--------|------------------------------------------|-------------------------------------------------------------|
| View   | Action Pending · Report · Primary Report | —                                                           |
| Status | —                                        | checkboxes, default all                                     |
| Type   | All · PPC · WIP · Deviation · Additional | same                                                        |
| Group  | All · Production · BOP                   | same                                                        |
| Dates  | none (every open entry)                  | From / To on created date, default = list span (e.g. 7 days) |

- **Action Pending** opens by default; when it is empty the page opens **Report**.
- **Report / Primary Report** exclude Deviation lines (`no_deviation: true`).
- Report columns: Shortage No · Days (since last approval, red > 30) · Last Approved · Last Remark.
- Item code (Report) / Prime Item (Primary Report) click → Register filtered to that row's `shortage_ids`.
- **Old Month** rows (server flag `old_month`) are violet and listed first (`OLD_MONTH_POSITION`).

## Flow

```
IMS New (0) → IMS Approve (1) → Production / Purchase Accept (2) → Job card / schedule Complete (5)
                      │                   │
                      │                   └→ Reject (3) → IMS Approve again (1)
                      └→ IMS Cancel (4) → IMS Approve again (1)
```

## Audit fields

`ims_shortage`: `created_by/at` · `updated_by/at` · `approved_by/at` · `deleted_by/at` · `remarks` (history `{ remark, status, by, at }`).

| Step                    | By            | `ims_shortage` writes                                           | Other table                                   |
|-------------------------|---------------|-----------------------------------------------------------------|-----------------------------------------------|
| Create                  | IMS           | `created_by/at` · status 0 · remark                             | —                                             |
| Approve                 | IMS           | `approved_by/at` · status 1 · remark                            | —                                             |
| Edit after approval     | IMS           | `updated_by/at` · `approved_by/at` cleared · status 0           | —                                             |
| Accept                  | Maintain JC   | `updated_by/at` · `docno` · status 2 · remark (`approved_*` kept) | `prod_jc`: `userc/datec`, `isapp`, `usera/datea` |
| Reject                  | Maintain JC   | `updated_by/at` · `approved_by/at` + `docno` cleared · status 3 | `prod_jc`: `isdel`, `userd/dated`             |
| Complete                | Production    | status 5 only                                                   | `mjcnew`: `usere/datee`                       |
| Cancel                  | IMS           | status 4 + remark only                                          | —                                             |
| Complete (IMS)          | IMS           | `updated_by/at` · status 5 · remark (Approved / Accepted only)  | —                                             |
| Job card delete         | Maintain JC   | status 1 · `docno` cleared                                      | `prod_jc` / `mjcnew` hard delete              |
| Delete entry            | IMS           | `deleted_by/at` · `is_deleted`                                  | —                                             |

BOP follows the same pattern with `pur_bop_shortage` (`userc/datec`, `usera/datea`, `usere/datee`, `isdel/userd/dated`).

**Known gap:** Cancel, Complete, Job card delete and BOP Complete / Delete do not set `ims_shortage.updated_by/at` (who / when is in the remark history or the other table).

## CRUD

|              |                                                                     |
|--------------|---------------------------------------------------------------------|
| Create       | `create` (bulk import: super admin only)                            |
| Read         | `list` (entries) · `master-list` (Report) · `prime-list` (Primary Report) |
| Update       | `update` (edit / approve) · `reject` (Cancel) · `complete` (ids, Approved / Accepted → Complete) |
| Delete       | **SOFT** (`is_deleted`); blocked for Accepted / Complete            |
