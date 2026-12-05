# NODE_ENV

---

## Env (`backend/.env`) — only `NODE_ENV`

### Development
```env
NODE_ENV="development"
```

→ App DB works. ERP **not** called.

### Production

```env
NODE_ENV="production"
```

→ App DB works. ERP = **console only** (payload print). Live ERP **off**.

To hit **live ERP** later: open the feature **Gate** file → uncomment LIVE block + `syncToErp` import → restart.

---

## Features

### 1. Maintain Job Card

- ERP name: `mjcnew`
- Add / Edit / Delete → ERP gate · View → DB only
- Gate file: `backend/src/apps/production/modules/jc/jobCardErp.js`
- Controller: `backend/src/apps/production/modules/jc/controllers/jobCard.controller.js`

### 2. __

---

## Common files

- Env: `backend/.env`
- Config: `backend/src/config/app/config.js`
- ERP call helper: `backend/src/apps/core/lib/services/erpSync.js`
