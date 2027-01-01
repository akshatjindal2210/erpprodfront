# Root Card — only one without a bin

**Pages:** Settings → App Configuration → Production · Production → Material Handling → New → Generate Root Card · RM Store → In-Process Request → New → Generate Root Card  
**Permission:** `app_configuration` Edit for the setting · `production_bin_manage` for Material Handling Generate Root Card  
**Related:** [material-handling.md](../../test-cases/production/material-handling.md) · [root-card-one-no-bin.md](../../test-cases/production/root-card-one-no-bin.md) · [v5.2.18.md](../../version-notes/v5.2.18.md)

This document is the current plan and flow for the Production setting **Root Card — only one without a bin**.

---

## 1. What the setting does

| Setting | Generate Root Card |
|---|---|
| **Disabled** (default) | Current flow. **Bin** stays **Bin (optional)**. A job card can have more than one open Root Card with **No bin**. |
| **Enabled** | A job card can have only one open Root Card with **No bin**. Root Cards that are already **No bin** stay as they are. Relieved cards are not **No bin**. |

**No bin** means the Root Card is open, has no current bin, and was created without a bin (`bindocno` empty).  
**Relieved** means the Root Card had a bin and that bin was later freed. Relieved is not counted.

The rule is per job card. Job card A having a **No bin** card does not block job card B.

---

## 2. When Bin is optional or required

On Generate Root Card, after Machine and Job Card are set:

| Case | Bin field | Create / Update |
|---|---|---|
| Setting Disabled | **Bin (optional)** | Blank Bin is allowed |
| Setting Enabled, this job card has no open **No bin** card | **Bin (optional)** | First **No bin** card is allowed |
| Setting Enabled, this job card already has an open **No bin** card, new Root Card, Bin blank | **Bin** required | Message: **This job card already has a Root Card without a bin. Select a bin.** Card is not created |
| Same as above, a free bin selected | **Bin** required | Root Card is created on that bin |
| Setting Enabled, edit a Root Card that already has no current bin, same job card | **Bin (optional)** | **No bin** stays **No bin**. Relieved stays Relieved |
| Setting Enabled, the existing **No bin** card is assigned a bin | Next new card can again be **No bin** | First remaining **No bin** slot is free |

The same Generate Root Card drawer is used from Material Handling, Material Handling edit, and In-Process Request.

---

## 3. Screen flow

```text
App Configuration → Production
  └─ Root Card — only one without a bin   Disabled / Enabled
       stored in ims_app_config.production_root_card_one_no_bin

Generate Root Card
  ├─ start: RM coil, Previous Root Card, machine, or scan
  ├─ Machine + Job Card fill
  ├─ context POST /api/production/entry/route-card/context
  │    one_no_bin, no_bin_card
  ├─ Bin label
  │    optional  if setting off, or this job has no No bin card, or editing a card that already has no current bin
  │    required  if setting on and this job already has an open No bin card
  └─ Create & Print / Update
       backend createRootCard / updateRootCard
       assertOneNoBin → 409 with the same message when a new No bin is not allowed
```

---

## 4. What counts as No bin

A Root Card is counted only when all of these are true:

1. Same job card
2. Not closed
3. No current bin
4. `bindocno` is empty (`had_bin` false)

Completed cards and Relieved cards are not counted.

Existing **No bin** cards are not changed when the setting is turned on.

---

## 5. Key files

| File | Role |
|---|---|
| `backend/src/apps/production/lib/config/app.config.js` | Setting definition and default `false` |
| `frontend/src/apps/production/lib/config/app.config.js` | Production tab layout |
| `backend/src/apps/core/configuration/models/appConfig.model.js` | `getProductionRootCardOneNoBin()` |
| `backend/src/apps/production/modules/entry/services/routeCard.service.js` | Context, create, update, one-No-bin check |
| `frontend/src/apps/production/modules/production-entry/RootCardScanModal.js` | Bin label, message, save block |

---

## 6. Test

Use [root-card-one-no-bin.md](../../test-cases/production/root-card-one-no-bin.md). After a later Generate Root Card change, also run **Bugs fixed — must not come back** in that file.
