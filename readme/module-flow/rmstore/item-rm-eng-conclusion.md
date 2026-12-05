# Item RM → Engineering — short conclusion

**RM Store flows are OK.**  
Source is now `eng_item_process` (`item_dcode` + `rm_items` + `is_approved`).  
`production_id` is not used for lookup or save.

Related detail: [item-rm-from-eng-impact.md](./item-rm-from-eng-impact.md)

---

## Verdict

| Area | Status |
|------|--------|
| Issue Request (create / edit / open old) | **No issue** — uses `item_dcode`; job cards already store item + RM |
| Item RM Master (RM Store) | **No issue** — view-only list from eng |
| In-Process Request / reassign | **No issue** — same eng read |
| Coil FG enrich | **No issue** — same eng read |
| DB schema drop this release | **Not done** — `rmstore_master_production` still exists; safe |

With current data (eng has the same RM set as the old master, approved), **RM Store pe kahin break nahi hona chahiye.**

---

## Scan fixes (cleanup pass)

| Fix | Why |
|-----|-----|
| Model always attaches FG `item_code` / `item_desc` | List/get without search was returning blank codes |
| Removed `production_id` from Issue Request BE + FE | Leftover null noise |
| Service / endpoints = list + get only | create/update/delete routes already gone |
| Deleted unused `ProductionModal.js` | Dead CRUD UI |
| Dropped unused imports in ERP helpers | Clean |

---

## What changed (one line)

Pehle RM Store table + kabhi `production_id` → ab Engineering table + sirf `item_dcode`.

---

## Only if eng is wrong

| If… | Then… |
|-----|--------|
| Eng mein RM empty | Mapping nahi milegi |
| Eng unapproved | “not approved” error |
| Legacy body without `job_cards` | Rejected (expected) |

Yeh data / process issues hain, code bug nahi — jab eng sahi hai tab IR / IPR / list theek.

---

## Outside RM Store (not this switch)

- Production Shortage abhi bhi old master padh sakta hai → alag follow-up.
- Purani table drop baad mein, jab Shortage + fallback bhi eng pe aa jayein.

---

## Bottom line

**RM Store ke andar (Issue Request, Item RM list, IPR, Coil FG): koi critical issue nahi — `production_id` ki zarurat nahi, eng se `item_dcode` kaafi hai.**
