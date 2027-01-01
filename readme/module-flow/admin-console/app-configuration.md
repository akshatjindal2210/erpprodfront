# Application Configuration

Per-app settings (Admin / IMS / RM Store / Task / shortcuts / Website). Super admin always has access. A user with Admin Console access and **Application Configuration** permission can also open and use the page.

|               |                                                                      |
|---------------|----------------------------------------------------------------------|
| UI            | `/settings/app-configuration`                                        |
| Permission    | `app_configuration`                                                  |
| FE            | `settings/configuration/`                                            |
| BE            | IMS `manage/app-config/` + core `configuration/` model               |
| API           | `POST /api/app-config/list`, `PUT /api/app-config`, Website `POST /api/app-config/sync-website` |
| Table         | `ims_app_config` (Task also has `task_app_config` for notifications) |

## Who can open it

1. Super admin can open Application Configuration and save every tab.
2. In User Management, turn **Admin Console** on and give **Application Configuration**.
3. **View** opens the page and shows the current values. Fields stay read-only.
4. **Edit** is required to change a value, save, publish shortcuts, or run **Sync Website**.
5. A user without View does not see Application Configuration in the sidebar. Opening `/settings/app-configuration` is blocked.
6. Other apps can still read config values for shortcuts and runtime settings. Saving stays on this permission.

Grant this from User Management → the user → Admin Console → Application Configuration. The module is `app_configuration`. Startup seed adds the module if it is missing. Super admin keeps full access.

## Save flow

1. Open **Admin Console → Application Configuration**.
2. Pick the tab (Admin Console, IMS, RM Store, HRMS, Engineering, Production, Task, Shortcuts, Website).
3. Change a value. **Save changes** writes that key in `ims_app_config`.
4. Website tab: **Save** keeps settings in ERP. **Sync Website** creates missing website tables, copies settings to the site, and sends published jobs to Careers.
5. View-only users see the same tabs and values. Save, Reset, Sync Website, and shortcut edit stay hidden.

**Files**

|               |                                                                                                                  |
|---------------|------------------------------------------------------------------------------------------------------------------|
| FE            | `frontend/src/apps/settings/configuration/components/` (`AppConfigurationPage.js`, per-app forms)                |
| BE            | `backend/src/apps/ims/manage/app-config/`, model `backend/src/apps/core/configuration/models/appConfig.model.js` |
| Permission    | `frontend/src/config/portalModules.data.js`, `backend/src/config/portal/portalModules.js`, nav `settingsNavRegistry.js` |

**CRUD**

|               |                                               |
|---------------|-----------------------------------------------|
| Create        | UPSERT on first save                          |
| Read          | list (+ seed defaults). Page needs `app_configuration` View |
| Update        | hard overwrite `config_value` by `config_key`. Needs `app_configuration` Edit |
| Delete        | no delete endpoint                            |

**Linking**

User Management permission row `app_configuration`. Runtime flags via cache invalidation.

**Test**

Use [app-configuration.md](../../test-cases/admin-console/app-configuration.md). After a later User Management or Application Configuration change, also run **Bugs fixed — must not come back** in that file.

**Table impact**

| Action        | Writes                                     |
|---------------|--------------------------------------------|
| List          | SELECT `ims_app_config`                    |
| Update        | INSERT ON CONFLICT UPDATE `ims_app_config`. `website_*` keys also copy settings to Hostinger `website_config` and recreate missing website tables |
| Website Sync  | Recreate missing website tables, copy settings, push published jobs |
