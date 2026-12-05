# Prime Process RM

Plan RM on Prime Process Master (not inside process JSON).

**Full table / approve / JC / boot flow:** [eng-item-process.md](./eng-item-process.md)  
Older BE note: [engItemProcessRm.md](../../../../backend/src/migrations/v5.2.9/engItemProcessRm.md)

| | |
|--|--|
| UI | Engineering → Prime Process Master |
| Permission | `eng_prime_item_master` |
| Table | `eng_item_process` — `item_dcode` PK · `rm_items` · `prime_process` · `finish_process` |
| Form prefill | eng, else Item RM Master (when selecting prime item) |
| Maintain JC | eng `rm_items` only (`loadPrimeProcesses`) |

## Form flow

1. **Prime Item**  
2. **RM Items** (multi) — eng column, else Item RM Master if mapped  
3. Stages → processes → machines → Connecting  
4. **Save** → `rm_items` column + clean `process` JSON (no nested RM)

Finish Process: no RM picker; inherits prime RM on read.

## FE files

| File | Role |
|------|------|
| `modules/prime-item-master/PrimeItemModal.js` | Opens shared drawer (`kind=prime`) |
| `modules/process-mapping/ItemProcessModal.js` | Prime item + RM select + stages |
| `modules/process-mapping/ProcessStagesBlock.js` | `normalizeRmItems`, stamp UI RM, payload without process RM |
| `modules/process-mapping/itemProcessDrawerHelpers.js` | `persistItemProcessPlan` → body `{ process, rm_items }` |
| `modules/process-mapping/ProcessMappingView.js` | View: RM **description** chips |

FE RM picker: list + selected chip = `item_code`; sub-line = `itemdesc`.  
BE store: `rm_item_dcode` · `rm_item_code` (short) · `rm_item_desc`.

## Maintain JC

`loadPrimeProcesses` → eng only (no Item RM Master fallback).

## Smoke

1. New prime with Item RM Master mapping → RM prefilled → change → Save  
2. New prime without mapping → pick RM manually → Save  
3. SQL: column filled; `process` stages have no `rm_items`  
4. View / edit round-trip; JC RM-wire shows same list  
