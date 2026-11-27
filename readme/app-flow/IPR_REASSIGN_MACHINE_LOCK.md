# IPR Reassign — machine lock

**v5.2.9** · Backend only · Restart API · Related: [Issue Request lock](./ISSUE_REQUEST_MACHINE_LOCK_REASSIGN.md)

---

## Issue

Reassign save failed with: *“Machine BF-1 already has W0027 · JC-14262”* even though that coil had already been reassigned **→ JC-14290**.

**Cause:** The lock still read the **Store Out** machine. Store Out is not updated on reassign (by design).

**Fix:** `assertConsumeReassignRules` now uses the same helper as Issue Request — **effective** job card / machine from reassign hops.

| File | Change |
|------|--------|
| `inProcessRequest.controller.js` | `assertConsumeReassignRules` → `findMachineShopFloorDifferentWireConflicts` |

---

## Design note

```
Store Out     = source stamp (unchanged on reassign)
reassign_jc   = effective shop-floor job card / machine
Machine lock  = always use effective location
```

Do not add a separate lock path — reuse the same helper. If Pending still shows coils on that machine, the block is correct.

**Smoke test:** Reassign a coil off machine M1 → reassign a different wire onto a job card on M1 → save allowed. Coils still effectively on M1 → still blocked.
