# Version notes

Cross-app **internal helper API** catalog (paths, allowlists, caller pages): [../internal-helper-apis.md](../internal-helper-apis.md).

| Note | Topic |
|------|--------|
| [v6.0.0.md](./v6.0.0.md) | **CRM** new app · Customer Master · Customer Item Code · Schedule Planning · same data as IMS · separate CRM permissions · 1 Jan 2027 sticker year `27` · January schedule month filter |
| [v5.2.18.md](./v5.2.18.md) | **Production Entry** RM coil selection, Root Card print and Root Card tolerance · **Generate Root Card** · **Material Handling** Transfer, Root Card complete and Process Report · **Sequence / Manpower** Process filter and machine move · **IMS QC Area** location-wise / packing-wise · **IMS QC Hold** one hold per packing · **Maintain Job Card** already exists warning, Pending Job Card Stage 1 Machine, jobwork M/C dash, Accept needs Prime Process · **Purchase RM Shortage** · **Purchase BOP Shortage** empty Type cascade · **HRMS Job Openings** Register / Pending tabs · careers apply form in steps |
| [v5.2.17.md](./v5.2.17.md) | **Latest item codes** across the application, exports, and edits · **IMS Shortage** reports allow actions on single-entry rows · **HRMS Live Attendance** follows company Day Start · **Production Root Card** and **Material Handling** |
| [v5.2.16.md](./v5.2.16.md) | **Shortage** — `statuscode` (no `approved`) · **IMS Shortage page** simplified (Register · Reports: Action Pending / Report / Primary Report) · carry forward + **Old Month** · new **Purchase → BOP Shortage** · Maintain JC Status filter · DataTable scroll fix · **Task** filters kept on the task detail page (like Reports) · **Job Openings** Close / Reopen + newest-first match list, `jobs/clone` + careers seed script removed |
| [v5.2.15.md](./v5.2.15.md) | **Production Job Card split** — `prod_jc` (accept / Tooling) + `mjcnew` (job card) · auto migration · module-wise Fetch / Add / Edit / Delete map |
| [v5.2.14.md](./v5.2.14.md) | HRMS **Job Openings** · **Employee Master** · Route Card **Qty = PE OK** · PE **Coil/Bin dropdown speed** · RM IPR · Attendance |
| [v5.2.13.md](./v5.2.13.md) | Coil Finder ledger / Journey · IMS QC Hold Material TX log |
| [v5.2.12.md](./v5.2.12.md) | Production Entry — completed JC rules · coil **lot / qty / consume → IPR** |
| [v5.2.11.md](./v5.2.11.md) | IMS Stock Adjustment Approve + ERP buttons · **Shortage Cancel** (Pending/Approved/Rejected) · **Item RM CRUD + approval** · **Engineering Add/Prime delete rules** · Issue Request Issued after balance return · list sort keeps filters · `E7` location display · QC report PDF / Reject Reason · **ERP & Hikvision writes blocked outside production** |
| [v5.2.10.md](./v5.2.10.md) | Eng Clone preview · Plan clash msgs · Task edit SA-only · Board/Calendar load `.1h` + real process names · **IMS Box Finder RM report** (JC → MRN/Heat/Vendor/Print) |
| [v5.2.9.md](./v5.2.9.md) | **Entry↔Bin** OK qty · Bin Manage · Location QR · Shortage audit · CL Attribute · **Board** free DnD / lean Plan Table / **RM Wire `item_code`** |
| [v5.2.8.md](./v5.2.8.md) | **Engineering** stage `1–4` · Prime/FG End · **Production Bin Management** · Manage Tray JC/qty · **RM SA** bulk · Store Out / Tray faster · Packing · README |
| [v5.2.7.md](./v5.2.7.md) | **IMS** Manage Tray drop `tray_code` · Box Finder tray scan · trays helper from boxes · Task dashboard-final docs |
| [v5.2.6.md](./v5.2.6.md) | Excel export · IPR Issued reassign · User attribute Apply · CL Sunday/holiday · Planning attribute machines · **12 Nov:** Entry qty lock · Load Wise · shift-end cron · per-machine logged_hours |
| [v5.2.5.md](./v5.2.5.md) | Engineering Clone · Admin Attribute · Training · HRMS Live Attendance · **live permission socket** · Production Entry · Manage Tray · JC Calendar + list filters · CL holiday |
| [v5.2.4.md](./v5.2.4.md) | **Production Planning** Board top-row FIFO · date reorder · Calendar only after manpower · `prod_entry` · stage unlock · + Tray/RM/Invoice items |
| [v5.2.3.md](./v5.2.3.md) | **Module notification templates** — Clone · Conditions value API (DISTINCT) · Training + Module Templates UI |
| [v5.2.2.md](./v5.2.2.md) | **Production Planning** Board FIFO / process–M/C DnD · Planning Table · Est. time file map · Complete hide |
| [v5.2.1.md](./v5.2.1.md) | **Production** `prod_jc` / `prod_plan` · JC + Plan API · **IMS Tray** `tray_code`+`id` QR · Box/Inward timer cleanup |
| [v5.2.0.md](./v5.2.0.md) | **IMS Tray QR** · Documents soft-deactivate · Process Plan RM/Time · Tooling on JC · Board View · Web Push 403 |
| [v5.1.0.md](./v5.1.0.md) | **IMS FN** · **Inventory Audit** · **RM Store SA** · **Production** Prime Item · **Maintain Job Card** · **Job Card Board** · **Engineering** RM wire rule |
| [v5.0.0.md](./v5.0.0.md) | **Engineering** Process / Machine / Prime · **Documents** IDs · UUID uploads · **Part D (14 Oct)** Machine QR · Eng shortcuts/icon · IMS Store In vs QC Area · RM Coil QC Pending · RM Rejection supplier |
| [v4.4.8.md](./v4.4.8.md) | **IMS** OEM Tray · **HRMS** OT Approval empty dates + Pending default · Status All/A–Z · no future date |
| [v4.4.7.md](./v4.4.7.md) | **HRMS** Leave · Loan · Deduction · Attendance/OT · `/calc` + Adjust · OT 0/1/2 · remarks · SOP · Gate Pass QR · **RM** IPR `reassign_jc` JSONB · Coil Finder History FG |
| [v4.4.6.md](./v4.4.6.md) | PWA icon badge · office-network gate · IMS shortage · RM dropdown color · IPR reassign picker |
| [v4.4.5.md](./v4.4.5.md) | **RM IPR** · canonical types · Return qty → Store In · Coil reassign JC chain · Finder History · Register UX · Inventory Report unchanged |
| [v4.4.4.md](./v4.4.4.md) | **RM IPR** Reassign JC picker · Issue Request list qty · IMS Store In QC Hold |
| [v4.4.3.md](./v4.4.3.md) | IMS FN over-dispatch % · live bill dates · RM Issue Left=0 · RM Product Master · PWA push |
| [v4.4.2.md](./v4.4.2.md) | **Public sticker QR · Laser · Scan snackbar** · **Coil JC/Machine · IPR Pending** · **IMS FN Store Out scan** · HRMS Attendance · RM SOP & upload · RM location display · SA MRN receipt cap |
| [v4.4.1.md](./v4.4.1.md) | Coil Finder · list footer · Schedule UI · DataTable · IPR shop-floor · Invoice Receiving · scan/QR/Store In-Out · FN print QR · **Module notifications** |
| [v4.4.0.md](./v4.4.0.md) | User attributes · Store In receive · IPR reassign · Coil Finder FG · RM masters |
| [v4.3.10.md](./v4.3.10.md) | List footer · IPR Job Card · Invoice Receiving · QR / Gate Entry · RM Inventory speed · RM search · Logs · HRMS Attendance photos |
| [v4.3.9.md](./v4.3.9.md) | RM Issue Request FIFO · print · IPR pending · MRN coil count from lot · Inventory location · Store Out UX |
| [v4.3.8.md](./v4.3.8.md) | Auto Deviation · RM MRN/SA workflow · QC · Store Out fix · Tab order · HRMS Attendance Log |
| [v4.3.7.md](./v4.3.7.md) | RM Store Stock Adjustment · MRN Portal · Phone print |
| [v4.3.6.md](./v4.3.6.md) | Manage Tray · Out Entry recheck · ERP Stock Adjust · Deviation qty |
| [v4.2.6.md](./v4.2.6.md) | Dashboard Builder · Quick Launch · Purchase / Production |
| [v4.1.5.md](./v4.1.5.md) | Login Username autofocus · ERP Stock Report **fast query** (no per-box LATERAL) |
| [v4.1.4.md](./v4.1.4.md) | IMS **Shortage** master month-wise + FY · QC Hold Pending Show · Transaction Log · ERP Stock dedupe |
| [v4.1.3.md](./v4.1.3.md) | IMS Box Journey · List Ctrl+F · Sticker PRINT ALL · HRMS · Dashboard drawer / session filters |
| [v4.1.2.md](./v4.1.2.md) | HRMS refactor · Dashboard · FN edit/approve FIFO hydrate |
| [v4.1.1.md](./v4.1.1.md) | DB backup — 15-minute interval · Task chat auto-notify · FN bills + print after approve |
| [v4.1.0.md](./v4.1.0.md) | **HRMS (new)** · Attendance · IMS Audit · **QC Hold History** drawer / activity-log POST |
| [v3.4.39.md](./v3.4.39.md) | Forwarding Note · Gate Entry · QC Hold · Dispatch Plan · Stock Adjustment · CL Task Report (due-only rows; no create-time spawn) |
| [v3.4.38.md](./v3.4.38.md) | CL Task Report · Verification · Include Sunday · Holiday import · Tasks stat order · Not Viewed · IMS Box SA-id dispatch |
| [v3.4.38.box-dispatch-sa-id.md](./v3.4.38.box-dispatch-sa-id.md) | IMS Boxes — SA-add box with colliding `out_uid`/`sa_id` shown as 13C |
| [v3.4.37.md](./v3.4.37.md) | Shortage month filter · Schedule Planning Default IMS · Today Dispatch Recommended |
| [v3.4.36.md](./v3.4.36.md) | Gate Entry edit · Shortage PPC bulk import · Month TZ · Permission cache |
| [v3.4.35.md](./v3.4.35.md) | Dashboard filters · CL Edit multi-person · Task rating/Actions · CL Report score & dates |
| [v3.4.34.md](./v3.4.34.md) | Shared Location Master + Location/Capacity App Config (IMS + rmstore) |
| [v3.4.34.forwarding-stock-adjustment-ux.md](./v3.4.34.forwarding-stock-adjustment-ux.md) | Forwarding Note & Stock Adjustment UX |
| [v3.4.34.dashboard-builder-url-data-source.md](./v3.4.34.dashboard-builder-url-data-source.md) | Dashboard Builder URL Data Source |
| [v3.4.33.md](./v3.4.33.md) | IMS Stock Adjustment — Update (box qty) |
| [v3.4.32.md](./v3.4.32.md) | First RM Store flow + FE/BE |
| [v2.4.31.forwarding-reserve.md](./v2.4.31.forwarding-reserve.md) | Forwarding Note reservation |
| [v2.3.29.md](./v2.3.29.md) | Dashboard hybrid query |
| [v2.3.28.task.md](./v2.3.28.task.md) | Task |
| [v2.3.28.schedule.md](./v2.3.28.schedule.md) | Schedule |

Line overviews: [version/README.md](../version/README.md)
