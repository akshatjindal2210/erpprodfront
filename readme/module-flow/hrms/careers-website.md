# Careers website

Yeh feature candidate ko company website par job dikhata hai, apply karwata hai, aur baad mein woh application ERP mein laata hai.

Teen jagah kaam hota hai:

| Jagah | Kaun | Kya karta hai |
|---|---|---|
| Website `/careers` | Candidate | Job dekhta hai, apply karta hai |
| Admin Console → **Website** | `app_configuration` Edit (super admin always) | Hostinger DB, mail, captcha save / Sync Website |
| HRMS → Job Openings / Job Applications | HR | Job publish karta hai, applications ERP mein sync karta hai |

Website apply par ERP ko call nahi karti. Application pehle Hostinger database mein rukti hai. ERP baad mein **Sync Website** se usko uthata hai.

Tables ek file se banti hain: `backend/src/apps/website/schema.sql`

Test: [website-sync.md](../../test-cases/hrms/website-sync.md)

## Simple flow

1. Admin Console → Website mein Hostinger DB, mail, captcha save karo. **Save** ERP mein rakhta hai. Mail/captcha website DB mein copy hote hain.
2. HRMS → Job Openings mein job banao, Approve karo. Job No. `JO-XXXXXX` milta hai. Sirf approved published job website / Hostinger par jaati hai. Super admin edit ke baad job unapproved ho jaati hai aur Hostinger se hat jaati hai, jab tak dubara Approve na ho.
3. Candidate `/careers/JO-XXXXXX` kholta hai. Apply form steps mein bharta hai: Personal, Experience, Documents, phir Review. Upar step numbers dikhte hain, unke neeche us step ke fields. Next us step ke fields check karta hai. Last step par Submit Application. Resume lagata hai. Save ab bhi `POST /careers-apply` hai.
4. Website Application No. `JA-XXXXXX` deti hai. Candidate aur HR ko mail jaata hai. ERP list mein yeh naam abhi nahi dikhta.
5. HRMS → Job Applications → **Sync Website**. Application + resume ERP mein store hone ke baad hi Hostinger se application hatti hai. Koi bhi issue ho to website row rehti hai.
6. Job Close / Deactivate → job website se hat jaati hai.

ERP band ho tab bhi website job dikha sakti hai, kyunki jobs pehle se Hostinger par padi hoti hain.

## 3 Sync Website buttons

| Button kahan | Kya karta hai |
|---|---|
| Admin Console → Website → **Sync Website** | Missing tables banata hai, settings copy karta hai, published jobs bhejta hai |
| Job Openings → **Sync Website** | Published jobs + JD website par bhejta hai |
| Job Applications → **Sync Website** | Pehle jobs refresh, phir waiting applications ERP mein laata hai. Website row tab delete hoti hai jab ERP mein application aur resume store confirm ho. Issue ho to Hostinger data rehta hai |

Website tables drop ho jayein to Admin Console → Website → **Sync Website** dabao. Tables wapas ban jaati hain, settings aur jobs bhi aa jaate hain.

**Save** sirf settings copy karta hai aur missing tables banata hai. Jobs Save se nahi aati.

## Data kahan rehta hai

| Cheez | ERP | Hostinger | Public page |
|---|---|---|---|
| Hostinger DB password | Haan | Nahi | Nahi |
| Mail / captcha | Haan | `website_config` | Sirf captcha site key |
| Published job + JD | Haan | Haan, job open hone tak | `/careers` aur JD link |
| Apply ke baad application + resume | Abhi nahi | Haan | Nahi. Resume URL band hai |
| Sync ke baad application + resume | Haan, store confirm hone par | Delete sirf successful store ke baad | Nahi |
| Contact enquiry | Nahi | `enquiries` | Nahi |

## Website calls

Yeh PHP pages hain, ERP `/api` nahi.

| Call | Request | Response |
|---|---|---|
| `GET /careers` | — | Job list page |
| `GET /careers/JO-XXXXXX` | Job No | Job + apply form |
| `GET /careers-file/<file>` | JD file name | JD PDF |
| `POST /careers-apply` | form-data: slug, name, mobile, email, resume, answers | JSON |
| `POST /contact` | name, phone, email, enquiry | Thank you. Row `enquiries` mein |

Apply success:

```json
{ "success": true, "message": "Application submitted. Thank you!", "data": { "appno": "JA-56UMRX" } }
```

Apply fail: `{ "success": false, "message": "...", "field": "mobile" }`

- 400 galat field / captcha / file
- 404 job band
- 409 same mobile/email pehle apply
- 429 15 minute mein 10 se zyada apply

## ERP APIs

Login chahiye.

| API | Kab | Request | Success |
|---|---|---|---|
| `POST /api/app-config/list` | Website tab khule | `{ "app": "website" }` | Settings list |
| `PUT /api/app-config` | Save | `{ "config_key": "website_mail_from_name", "config_value": "JFL / HP Fasteners" }` | `Configuration saved` |
| `POST /api/app-config/sync-website` | Website → Sync Website | `{ "permission_module": "app_configuration", "permission_action": "edit" }` | `Website settings synced. 1 published job synced.` |
| `POST /api/hrms/job-openings/jobs/sync-website` | Job Openings → Sync Website | `{}` | `1 published job synced.` |
| `POST /api/hrms/job-applications/sync-website` | Job Applications → Sync Website | `{}` | `1 application synced.` |

## Files

| File | Kaam |
|---|---|
| `backend/src/apps/website/schema.sql` | Website tables |
| `backend/src/apps/website/websiteSync.service.js` | Tables banana, settings/jobs bhejna, applications lana |
| Admin Console Website form | Settings + Sync Website button |
| `fastener-website/careers.php` | Job list / job page |
| `fastener-website/careers-apply.php` | Apply save + mail |
| `fastener-website/include/config.php` | Sirf website DB login |

Local: website `localhost:8090`, ERP backend `8888`. Pehle staging, phir live. Hostinger `config.php` ko local wali se replace mat karna.
