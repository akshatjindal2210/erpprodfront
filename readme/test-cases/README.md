# Test cases

One folder per app. One file per module. Each file is a short check list.

| App | Folder |
|---|---|
| Admin Console | [admin-console/](./admin-console/README.md) |
| IMS | [ims/](./ims/README.md) |
| RM Store | [rmstore/](./rmstore/README.md) |
| Task | [task/](./task/README.md) |
| HRMS | [hrms/](./hrms/README.md) |
| Purchase | [purchase/](./purchase/README.md) |
| Production | [production/](./production/README.md) |
| Engineering | [engineering/](./engineering/README.md) |

## How to use a module file

1. Login with a user who has that module permission.
2. Use the **Sample** values.
3. Run each **Check**. Tick Pass when the screen and table match.
4. If the file has **Bugs fixed — must not come back**, run those checks again after a later change on the same module.
5. **API** at the bottom is the list payload and response for the same sample.

Hiring: [Job Openings](./hrms/job-openings.md) → [Website sync](./hrms/website-sync.md) → [Job Applications](./hrms/job-applications.md).

## Every module file

Sample values, the page checks, then a short list API. Log and report pages check filter, search, and view. Entry pages also check create, edit, and delete.
