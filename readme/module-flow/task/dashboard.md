# Dashboard

Task home — Dashboard Builder (`appKey=task`), same idea as IMS / RM Store.  
Open to all Task roles when `HIDE_DASHBOARD_FROM_USERS = false` in `appConfig.js`.

**Builder SQL pack:** [dashboard-queries.md](./dashboard-queries.md)

|               |                                                                    |
|---------------|--------------------------------------------------------------------|
| UI            | `/task/dashboard`                                                  |
| Permission    | none (app gate; `HIDE_DASHBOARD_FROM_USERS` in `appConfig.js`)     |
| FE            | `app/task/dashboard/page.js` → shared `DashboardBuilder`           |
| BE            | `backend/src/apps/dashboard/`                                      |
| API           | `POST /api/dashboard/`                                             |
| Table         | `mst_dashboard_configs`                                            |

**Files**

|               |                                                                     |
|---------------|---------------------------------------------------------------------|
| FE            | `frontend/src/app/task/dashboard/page.js` + shared dashboard-builder |
| BE            | `backend/src/apps/dashboard/`                                       |
| Access toggle | `frontend/src/apps/task/lib/config/appConfig.js`                    |

**CRUD**

|               |                                 |
|---------------|---------------------------------|
| Create        | none (builder is Admin Console) |
| Read          | published widgets               |
| Update        | none                            |
| Delete        | none                            |

**Linking**

No task writes from this page.

**Table impact**

| Action        | Writes        |
|---------------|---------------|
| Read          | SELECT config |
