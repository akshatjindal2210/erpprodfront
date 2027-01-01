# Root Card — only one without a bin

Page Settings → App Configuration → Production · Permission `app_configuration`

Generate Root Card: Production → Material Handling → New → Generate Root Card · Permission `production_bin_manage`

Also opens from RM Store → In-Process Request → New → Generate Root Card.

Flow: [root-card-one-no-bin.md](../../module-flow/production/root-card-one-no-bin.md)

## Sample

| Field | Value |
|---|---|
| Setting | Root Card — only one without a bin |
| Job Card | a running job that already has one open Root Card with **No bin**, for example `JC-14403` |
| Machine | a machine of that job card, for example `H-1-M5` |
| RM Coil | a coil of that job card |
| Bin | leave blank, then a free bin |
| Message | `This job card already has a Root Card without a bin. Select a bin.` |

## Page features

Setting is Disabled / Enabled. Default **Disabled**. Disabled keeps the current Generate Root Card flow, and **Bin** stays **Bin (optional)**. Enabled allows only one open Root Card without a bin on a job card. Root Cards already without a bin stay. Relieved cards are not counted as No bin. When that job card already has an open Root Card without a bin, **Bin** is required on a new Root Card.

## Check

| # | Do this | Pass if | Pass |
|---|---|---|---|
| 1 | Open App Configuration → Production | **Root Card — only one without a bin** shows. Default is Disabled | Yes. Setting shows. Live value was not the seed default. |
| 2 | Set Enabled → Save → refresh | Value stays Enabled | Yes |
| 3 | Set Disabled → Save → refresh | Value stays Disabled | Yes |
| 4 | Setting Disabled. Open Generate Root Card. Fill Sample job. Leave Bin blank | Bin shows **Bin (optional)**. No one-bin message | Yes. JC-14403 / H-1-M5 |
| 5 | Same as 4 → Create & Print | Root Card is created. Existing No bin cards stay | Not run. Create would add a live Root Card. |
| 6 | Setting Enabled. Sample job has no open No bin Root Card. Leave Bin blank | Bin shows **Bin (optional)** | Yes. JC-14381 has only Relieved cards without a current bin. |
| 7 | Same as 6 → Create & Print | First No bin Root Card is created | Not run. Create would add a live Root Card. |
| 8 | Setting Enabled. Sample job already has a No bin Root Card. Open Generate Root Card. Leave Bin blank | Bin shows **Bin**, not optional. Message shows: This job card already has a Root Card without a bin. Select a bin. | Yes. JC-14403 |
| 9 | Same as 8 → Create & Print | Root Card is not created. Same message shows | Yes |
| 10 | Same as 8. Select a free bin → Create & Print | Root Card is created on that bin | Not run. Create would occupy a live bin. |
| 11 | Setting Enabled. Existing Root Cards list | Cards that were already No bin still show **No bin** | Yes. RC_26_14403_30_3 and RC_26_14403_29_2 |
| 12 | Setting Enabled. Assign a bin to the existing No bin Root Card. Open Generate Root Card again. Leave Bin blank | Bin shows **Bin (optional)**. New Root Card without a bin is created | Not run. Assign would change a live Root Card. |
| 13 | Setting Enabled. Job card A has a No bin Root Card. Open Generate Root Card on job card B. Leave Bin blank → Create & Print | Root Card is created on job card B | Partial. JC-14381 showed Bin optional while JC-14403 had No bin. Create not run. |
| 14 | Setting Enabled. Edit a Root Card that is already No bin. Leave Bin blank → Update | Root Card stays No bin | Yes. RC_26_14403_30_3 |
| 15 | Setting Enabled. Edit a Relieved Root Card of a job that already has No bin. Leave Bin blank → Update | Root Card stays Relieved | Yes. RC_26_14381_BF-2_4_1 stayed Relieve. JC-14381 had Relieved cards, not an open No bin. |
| 16 | Setting Enabled. In-Process Request → Generate Root Card. Sample job already has No bin. Leave Bin blank | Bin shows **Bin**. Same message. Root Card is not created | Yes. JC-14403 |

## Bugs fixed — must not come back

Run these after any Generate Root Card or Root Card edit change.

| # | Bug that was fixed | Check again | Pass if |
|---|---|---|---|
| R1 | Message showed, but Bin stayed **Bin (optional)** | Setting Enabled. JC-14403. Open Generate Root Card. Bin blank | Label is **Bin**, not **Bin (optional)**. Message shows |
| R2 | Relieved card edit could save `bindocno` as null and turn the card into No bin | Setting Enabled. Edit a Relieved card. Bin blank → Update. Open it again | Card still shows **Relieved**. It is not **No bin** |
| R3 | Existing No bin cards could have been rewritten when the setting was turned on | Setting Enabled. Open JC-14403 existing list | Old No bin cards stay **No bin** |
| R4 | Relieved card counted as No bin, so Bin became required on a job that only had Relieved cards | Setting Enabled. JC-14381 | **Bin (optional)**. No one-bin message |

## Known display difference, not fixed

Pending Material Handling list can label a Relieved card as **No bin**. Generate Root Card existing list labels the same card **Relieved**. The one-No-bin rule uses Relieved correctly. This is not a solved bug.

## API

Context `POST /api/production/entry/route-card/context`

```json
{ "machine": 29, "jc": "JC-14403" }
```

```json
{ "success": true, "one_no_bin": true, "no_bin_card": "RC_26_14403_30_3" }
```

Create `POST /api/production/entry/route-card/create`

```json
{ "machine": 29, "jc": "JC-14403", "coil_uid": 1, "bin_id": null }
```

When the setting is Enabled and that job card already has a No bin Root Card:

```json
{ "success": false, "message": "This job card already has a Root Card without a bin. Select a bin." }
```
