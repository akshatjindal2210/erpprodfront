# Maintain Job Card — New Shortage Accept / Merge / Reject / Qty

Changing qty on **Accept / Merge / Create / Edit** updates job-card **`planqty` only**. Linked shortage qty (`ims_shortage.qty`) is **not** modified.

---

## 1. Decision drawer (New Shortage → Approve)

Total Qty is **editable as soon as the drawer opens**.

| Decision | Edited Total Qty | What is saved |
|----------|------------------|---------------|
| **Accept** | Used | New draft JC `planqty` = edited value |
| **Merge** | Used as **adding** qty | Existing JC `planqty` = before + edited |
| **Reject** | Ignored | Original shortage qty only; remark **required** |

Decision buttons: **selected** = solid fill + ring; **idle** = white / muted.

### Example

- Shortage total `1000`, user types `1200`
- **Accept** → draft JC plan qty `1200`
- **Merge** into JC that already has `5000` → JC plan qty `6200`
- **Reject** (even if field shows `1200`) → schedule / reject uses original `1000`

---

## 2. Accept / Merge cases (same prime item)

### Case 1 — JC exists, Running, Stage 1 not complete

1. First shortage → **Accept** → JC created / assigned  
2. JC is **Running**, Stage 1 **not** complete  
3. Next shortage for same prime → **Merge** (qty adds; RM / time recalc if numbered)

### Case 2 — Accept, no JC number yet

1. Shortage → **Accept**  
2. **Pending draft JC** only (`docno`, no `JC-…` number yet)

### Case 3 — Again shortage, still no JC number

1. Same prime, draft JC still **Pending** (no plan / Stage 1 open)  
2. UI offers **Merge** (not a 2nd plain Accept for normal users)  
3. Confirm → **qty adds on the same draft JC**  
4. RM / duration sync later when JC number + plan are saved

### Merge rules (`MERGE_RULES`)

| Mode | When | Effect |
|------|------|--------|
| **simple** | Pending / Planning **and** (no plan **or** Stage 1 open) | Qty adds |
| **running** | Running **and** Stage 1 open | Qty adds + `saveJobCardPlan` (RM / minutes) |
| **No merge** | Stage 1 complete, Hold, Complete, or no open JC | Plain Accept / Create Separate (permission) / Reject |

---

## 3. Qty → RM / shifts / duration

```
planqty change
  → prod_jc.planqty
  → saveJobCardPlan (only if pjobcardno set)
       → prod_plan.rmqty
       → prod_plan.setupmin / runmin  → shifts / duration follow
```

| Situation | Plan qty | RM + duration |
|-----------|----------|----------------|
| Accept → new draft JC | Edited qty | After JC no + plan save |
| Merge → numbered JC | before + edited add | Sync on merge |
| Merge → Pending draft JC | before + edited add | Later on plan save |
| Reject | No JC qty change | — |

`ims_shortage.qty` never changes on these decisions.

---

## 4. Cancelled → back to Pending (Delete)

Decision filter **Cancelled** → select row(s) → toolbar **Delete** → confirm **Move to Pending**.

- No remark required (undo mistaken Reject)  
- API: `POST /production/shortage/prime-items/reset` (`unapprove`)  
- Item returns to **Pending** → Accept / Reject / Merge again  
- Activity log: **Unapprove** / “Shortage moved back to pending”

---

## 5. Activity log

| Source | Action | Title |
|--------|--------|--------|
| Shortage | APPROVE | Shortage accepted |
| Shortage | MERGE | Shortage merged into this job card |
| Shortage | REJECT | Shortage rejected |
| Shortage | UNAPPROVE | Shortage moved back to pending |
| Job card | CREATE / UPDATE / DELETE | Job card created / updated / deleted |

First JC update after Accept often has no CREATE row — UI shows values **without** empty `→` arrows. Real old → new only when a previous snapshot exists.

---

## 6. APIs

| Endpoint | Body highlights |
|----------|-----------------|
| `POST .../prime-items/approve` | `prime_items[]`; optional `planqty`; optional `merge_docno` + `planqty` (adding qty); optional `force_new` |
| `POST .../prime-items/reject` | `prime_items[]` + `remark` **required** |
| `POST .../prime-items/reset` | `prime_items[]` (cancelled → pending); remark optional / unused in Maintain JC UI |
| `POST .../prime-items/merge-target` | Preview for Merge drawer |
| `POST .../jc/activity` | `{ docno }` → JC + shortage decision history |

---

## 7. Code map

| Purpose | Path |
|---------|------|
| Decide / bulk / reset UI | `frontend/.../jc/Page.js` |
| Qty field | `frontend/.../shortage/primeItem.js` |
| Merge preview / apply | `backend/.../jc/services/shortageMerge.service.js` |
| Accept / reject / reset | `backend/.../shortage/controllers/primeItem.controller.js` |
| Draft JC / link | `backend/.../jc/models/jobCard.model.js` |
| Plan RM / minutes sync | `backend/.../plan/models/plan.model.js` — `saveJobCardPlan` |
| Activity titles | `backend/.../jc/services/jobCardActivity.service.js` |
| Move-to-Pending modal tone | `frontend/.../ui/common/modals/DeleteModal.js` — `tone: "pending"` |

---

## 8. Checklist

### Accept (no merge target)

- [ ] Total Qty editable on open; Accept uses edited qty  
- [ ] Reject ignores edited qty; remark required  
- [ ] Draft JC `planqty` matches Accept qty; `ims_shortage.qty` unchanged  

### Merge

- [ ] Running + Stage 1 open → Merge offered  
- [ ] Pending draft JC + 2nd shortage → Merge; qty adds on same draft JC  
- [ ] Edited add qty reflected in before → after and saved `planqty`  
- [ ] Numbered JC: `rmqty` / setup / run minutes refreshed  
- [ ] Confirm cancel does not save  

### Cancelled reset

- [ ] Cancelled row → Delete → Move to Pending (Undo icon, no remark)  
- [ ] Appears under Decision **Pending**; Accept / Reject again  

### Activity

- [ ] Accept / Reject / Merge / Unapprove titles correct  
- [ ] JC field chips: no empty `→` on first fill  

---

## Related docs

- Version notes: `frontend/readme/version-notes/v5.2.10.md`  
- Job Card Board: `frontend/readme/module-flow/production/job-card-board.md`  
- Node env / ERP sync: `frontend/readme/module-flow/production/node-env-and-erp-sync.md`  
